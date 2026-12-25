import type { Id, Media, NewAction, Nudge, RaceData, Referee, Runner, Settings, Team } from './types';
import { MemoryStore } from './store-memory';
import { RpcStore } from './store-rpc';

export { DEFAULT_SETTINGS } from './defaults';

export type SecretKind = 'admin' | 'referee';

/** Tout ce que l'application lit et écrit. Deux mises en œuvre : Supabase, et un fichier local pour développer. */
export interface Store {
  version(): Promise<number>;
  load(): Promise<RaceData>;
  /** Ajoute au journal. Une action déjà connue (même `id`) est ignorée. */
  append(actions: NewAction[], actor: 'admin' | 'referee'): Promise<{ version: number; stored: Id[] }>;
  saveSettings(patch: Partial<Settings>): Promise<void>;
  saveTeam(t: Team): Promise<void>;
  saveRunner(r: Runner): Promise<void>;
  saveMedia(m: Media): Promise<void>;
  /** Équipe ou coureur déjà cité dans le journal : archivé au lieu d'être supprimé. */
  saveReferee(r: Referee): Promise<void>;
  addNudge(n: Nudge): Promise<void>;
  /** Un arbitre déjà cité dans le journal est désactivé au lieu d'être supprimé. */
  remove(kind: 'team' | 'runner' | 'media' | 'referee', id: Id): Promise<void>;
  /** Code personnel d'un arbitre, déjà réduit en empreinte. Compteur d'essais séparé de celui du back-office. */
  checkRefereeCode(codeHash: string, ipHash: string): Promise<{ result: 'ok'; refereeId: Id } | { result: 'bad' | 'rate' }>;
  /** Photo justificative d'un relevé. Renvoyée deux fois, gardée une fois. */
  putProof(p: { actionId: Id; refereeId: Id | null; takenAt: number; dataUrl: string }): Promise<void>;
  getProof(actionId: Id): Promise<{ type: string; bytes: Uint8Array } | null>;
  putImage(dataUrl: string): Promise<Id>;
  getImage(id: Id): Promise<{ type: string; bytes: Uint8Array } | null>;
  checkSecret(kind: SecretKind, secret: string, ipHash: string): Promise<'ok' | 'bad' | 'rate'>;
  setSecret(kind: SecretKind, secret: string): Promise<void>;
  /** Efface le journal de course, les photos justificatives et les relances. Équipes, coureurs, arbitres et réglages restent. */
  wipeRace(): Promise<void>;
}

const g = globalThis as { __e8store?: Store };

export function getStore(): Store {
  if (g.__e8store) return g.__e8store;
  // Le magasin local ne sert qu'à développer. `E8TO8_LOCAL_BUILD=1` l'autorise aussi pour essayer
  // sur son poste la version compilée (`next build && next start`) ; à ne jamais définir en ligne.
  const memory = process.env.E8TO8_STORE === 'memory' && (process.env.NODE_ENV !== 'production' || process.env.E8TO8_LOCAL_BUILD === '1');
  g.__e8store = memory ? new MemoryStore('.data/dev.json') : new RpcStore();
  return g.__e8store;
}
