import 'server-only';
import { withDefaults } from './defaults';
import { parseImage } from './images';
import type { SecretKind, Store } from './store';
import type { Action, Id, Media, NewAction, Nudge, ProofMeta, RaceData, Referee, Runner, Settings, Team } from './types';

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variable d'environnement manquante : ${name}`);
  return v;
}

/** Appelle une fonction du schéma e8to8 via l'unique porte d'entrée SQL. */
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const anon = env('SUPABASE_ANON_KEY');
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/e8to8_api`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: env('E8TO8_APP_KEY'), p_fn: fn, p_args: args }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Base de données : ${fn} a répondu ${res.status}`);
  return (await res.json()) as T;
}

type Loaded = {
  version: number; settings: Partial<Settings>; teams: Team[]; runners: Runner[]; media: Media[]; actions: Action[];
  /** Absents tant que la migration 0002 n'est pas appliquée. */
  referees?: Referee[]; nudges?: Nudge[]; proofs?: ProofMeta[];
};

export class RpcStore implements Store {
  async version(): Promise<number> {
    return Number(await rpc<number>('version'));
  }

  async load(): Promise<RaceData> {
    const d = await rpc<Loaded>('load');
    return { ...d, referees: d.referees ?? [], nudges: d.nudges ?? [], proofs: d.proofs ?? [], version: Number(d.version), settings: withDefaults(d.settings) };
  }

  async append(actions: NewAction[], actor: 'admin' | 'referee') {
    const r = await rpc<{ version: number; stored: Id[] }>('append', { actions, actor });
    return { version: Number(r.version), stored: r.stored };
  }

  async saveSettings(patch: Partial<Settings>): Promise<void> {
    await rpc('save_settings', { patch });
  }

  async saveTeam(t: Team): Promise<void> {
    await rpc('save_doc', { kind: 'team', id: t.id, doc: t });
  }

  async saveRunner(r: Runner): Promise<void> {
    await rpc('save_doc', { kind: 'runner', id: r.id, doc: r });
  }

  async saveMedia(m: Media): Promise<void> {
    await rpc('save_doc', { kind: 'media', id: m.id, doc: m });
  }

  async saveReferee(r: Referee): Promise<void> {
    await rpc('save_doc', { kind: 'referee', id: r.id, doc: r });
  }

  async addNudge(n: Nudge): Promise<void> {
    await rpc('save_doc', { kind: 'nudge', id: n.id, doc: n });
  }

  async checkRefereeCode(codeHash: string, ipHash: string) {
    return rpc<{ result: 'ok'; refereeId: Id } | { result: 'bad' | 'rate' }>('check_referee', { code_hash: codeHash, ip_hash: ipHash });
  }

  async putProof(p: { actionId: Id; refereeId: Id | null; takenAt: number; dataUrl: string }): Promise<void> {
    const { type, base64 } = parseImage(p.dataUrl);
    await rpc('put_proof', { actionId: p.actionId, refereeId: p.refereeId, takenAt: p.takenAt, type, base64 });
  }

  async getProof(actionId: Id) {
    const img = await rpc<{ type: string; base64: string } | null>('get_proof', { actionId });
    return img ? { type: img.type, bytes: new Uint8Array(Buffer.from(img.base64, 'base64')) } : null;
  }

  async remove(kind: 'team' | 'runner' | 'media' | 'referee', id: Id): Promise<void> {
    await rpc('remove', { kind, id });
  }

  async putImage(dataUrl: string): Promise<Id> {
    const { type, base64 } = parseImage(dataUrl);
    return (await rpc<{ id: Id }>('put_image', { type, base64 })).id;
  }

  async getImage(id: Id) {
    const img = await rpc<{ type: string; base64: string } | null>('get_image', { id });
    return img ? { type: img.type, bytes: new Uint8Array(Buffer.from(img.base64, 'base64')) } : null;
  }

  async checkSecret(kind: SecretKind, secret: string, ipHash: string) {
    return (await rpc<{ result: 'ok' | 'bad' | 'rate' }>('check_secret', { kind, secret, ip_hash: ipHash })).result;
  }

  async setSecret(kind: SecretKind, secret: string): Promise<void> {
    await rpc('set_secret', { kind, secret });
  }

  async wipeRace(): Promise<void> {
    await rpc('wipe_race');
  }
}
