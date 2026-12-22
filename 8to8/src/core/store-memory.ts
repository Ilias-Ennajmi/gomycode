import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { withDefaults } from './defaults';
import { parseImage } from './images';
import type { SecretKind, Store } from './store';
import type { Action, Id, Media, NewAction, Nudge, ProofMeta, RaceData, Referee, Runner, Settings, Team } from './types';

type State = {
  version: number;
  settings: Partial<Settings>;
  teams: Team[];
  runners: Runner[];
  media: Media[];
  actions: Action[];
  images: Record<Id, { type: string; base64: string }>;
  referees: Referee[];
  nudges: Nudge[];
  proofs: Record<Id, ProofMeta & { type: string; base64: string }>;
  secrets: Record<SecretKind, string>;
};

const hash = (v: string) => createHash('sha256').update(v).digest('hex');
const RATE_MAX = 8;
const REF_RATE_MAX = 40;
const RATE_WINDOW_MS = 15 * 60_000;

/** Magasin local pour développer et tester. `file` nul : rien n'est écrit sur disque. */
export class MemoryStore implements Store {
  private s: State;
  private fails = new Map<string, number[]>();

  constructor(private file: string | null) {
    const empty: State = {
      version: 1, settings: {}, teams: [], runners: [], media: [], actions: [], images: {}, referees: [], nudges: [], proofs: {},
      secrets: { admin: hash('admin'), referee: hash('1234') },
    };
    if (file && existsSync(file)) {
      this.s = { ...empty, ...(JSON.parse(readFileSync(file, 'utf8')) as State) };
    } else {
      this.s = empty;
      if (file) console.log('[8to8] magasin local : mot de passe admin « admin », code arbitre « 1234 »');
    }
  }

  private commit(): void {
    this.s.version += 1;
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.s));
  }

  async version(): Promise<number> {
    return this.s.version;
  }

  async load(): Promise<RaceData> {
    const { version, teams, runners, media, actions, referees, nudges } = this.s;
    const proofs = Object.values(this.s.proofs).map(({ actionId, refereeId, takenAt, receivedAt }) => ({ actionId, refereeId, takenAt, receivedAt }));
    return structuredClone({ version, settings: withDefaults(this.s.settings), teams, runners, media, actions, referees, nudges, proofs });
  }

  async append(actions: NewAction[], actor: 'admin' | 'referee') {
    const known = new Set(this.s.actions.map((a) => a.id));
    const stored: Id[] = [];
    let seq = this.s.actions.reduce((n, a) => Math.max(n, a.seq), 0);
    for (const a of actions) {
      if (known.has(a.id)) continue;
      known.add(a.id);
      seq += 1;
      this.s.actions.push({ ...a, seq, receivedAt: Date.now(), actor } as Action);
      stored.push(a.id);
    }
    if (stored.length) this.commit();
    return { version: this.s.version, stored };
  }

  async saveSettings(patch: Partial<Settings>): Promise<void> {
    this.s.settings = { ...this.s.settings, ...patch };
    this.commit();
  }

  private upsert<T extends { id: Id }>(list: T[], item: T): void {
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0) list[i] = item;
    else list.push(item);
    this.commit();
  }

  async saveTeam(t: Team): Promise<void> {
    this.upsert(this.s.teams, t);
  }

  async saveRunner(r: Runner): Promise<void> {
    this.upsert(this.s.runners, r);
  }

  async saveMedia(m: Media): Promise<void> {
    this.upsert(this.s.media, m);
  }

  async saveReferee(r: Referee): Promise<void> {
    this.upsert(this.s.referees, r);
  }

  async addNudge(n: Nudge): Promise<void> {
    this.upsert(this.s.nudges, n);
  }

  async checkRefereeCode(codeHash: string, ipHash: string): Promise<{ result: 'ok'; refereeId: Id } | { result: 'bad' | 'rate' }> {
    const now = Date.now();
    const key = `ref:${ipHash}`;
    const recent = (this.fails.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
    if (recent.length >= REF_RATE_MAX) return { result: 'rate' };
    const found = this.s.referees.find((r) => r.active && r.codeHash === codeHash);
    if (found) return { result: 'ok', refereeId: found.id };
    this.fails.set(key, [...recent, now]);
    return { result: 'bad' };
  }

  async putProof(p: { actionId: Id; refereeId: Id | null; takenAt: number; dataUrl: string }): Promise<void> {
    if (this.s.proofs[p.actionId]) return;
    const { type, base64 } = parseImage(p.dataUrl);
    this.s.proofs[p.actionId] = { actionId: p.actionId, refereeId: p.refereeId, takenAt: p.takenAt, receivedAt: Date.now(), type, base64 };
    this.commit();
  }

  async getProof(actionId: Id) {
    const img = this.s.proofs[actionId];
    return img ? { type: img.type, bytes: new Uint8Array(Buffer.from(img.base64, 'base64')) } : null;
  }

  async remove(kind: 'team' | 'runner' | 'media' | 'referee', id: Id): Promise<void> {
    const a = this.s.actions;
    if (kind === 'media') {
      this.s.media = this.s.media.filter((m) => m.id !== id);
    } else if (kind === 'referee') {
      if (a.some((x) => x.refereeId === id)) this.s.referees = this.s.referees.map((r) => (r.id === id ? { ...r, active: false, deactivatedAt: Date.now() } : r));
      else this.s.referees = this.s.referees.filter((r) => r.id !== id);
    } else if (kind === 'runner') {
      const used = a.some((x) => (x.kind === 'reading' || x.kind === 'switch' || x.kind === 'edit') && x.runnerId === id);
      if (used) this.s.runners = this.s.runners.map((r) => (r.id === id ? { ...r, archived: true } : r));
      else this.s.runners = this.s.runners.filter((r) => r.id !== id);
    } else {
      const used = a.some((x) => (x.kind === 'reading' || x.kind === 'switch' || x.kind === 'adjust' || x.kind === 'pause' || x.kind === 'resume') && x.teamId === id);
      if (used) {
        this.s.teams = this.s.teams.map((t) => (t.id === id ? { ...t, archived: true } : t));
        this.s.runners = this.s.runners.map((r) => (r.teamId === id ? { ...r, archived: true } : r));
      } else {
        this.s.teams = this.s.teams.filter((t) => t.id !== id);
        this.s.runners = this.s.runners.filter((r) => r.teamId !== id);
      }
    }
    this.commit();
  }

  async putImage(dataUrl: string): Promise<Id> {
    const { type, base64 } = parseImage(dataUrl);
    const id = randomUUID();
    this.s.images[id] = { type, base64 };
    this.commit();
    return id;
  }

  async getImage(id: Id) {
    const img = this.s.images[id];
    return img ? { type: img.type, bytes: new Uint8Array(Buffer.from(img.base64, 'base64')) } : null;
  }

  async checkSecret(kind: SecretKind, secret: string, ipHash: string): Promise<'ok' | 'bad' | 'rate'> {
    const now = Date.now();
    const recent = (this.fails.get(ipHash) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
    if (recent.length >= RATE_MAX) return 'rate';
    if (hash(secret) === this.s.secrets[kind]) return 'ok';
    this.fails.set(ipHash, [...recent, now]);
    return 'bad';
  }

  async setSecret(kind: SecretKind, secret: string): Promise<void> {
    this.s.secrets[kind] = hash(secret);
    this.commit();
  }

  async wipeRace(): Promise<void> {
    this.s.actions = [];
    this.s.proofs = {};
    this.s.nudges = [];
    this.commit();
  }
}
