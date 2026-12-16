import type { TestRecord } from './testrace';

export type Id = string;

export type Team = {
  id: Id;
  name: string;
  color: string;
  logoId: Id | null;
  treadmill: number;
  captain: string;
  sort: number;
  archived: boolean;
};

export type Runner = {
  id: Id;
  teamId: Id;
  firstName: string;
  lastName: string;
  bib: string;
  photoId: Id | null;
  phone: string;
  size: string;
  sort: number;
  archived: boolean;
};

export type Referee = {
  id: Id;
  name: string;
  /** Le tapis de l'arbitre. */
  teamId: Id;
  /** Tapis qu'il couvre aussi, en secours (pause, absence de l'arbitre en titre). */
  extraTeamIds?: Id[] | null;
  /** Remplaçant : son téléphone reste en veille (ni sonnerie ni clavier) tant qu'il n'a pas pris le tapis. */
  reserve?: boolean | null;
  codeHash: string;
  /** Copie chiffrée du code, pour la page Jour J. Ne quitte jamais le serveur. */
  codeSeal?: string | null;
  active: boolean;
  sort: number;
  /** Augmente quand le code est régénéré : les sessions ouvertes avec l'ancien tombent. */
  gen: number;
  /** Tapis précédent et heure du changement : ses saisies d'avant restent recevables. */
  prevTeamId?: Id | null;
  movedAt?: number | null;
  deactivatedAt?: number | null;
};

/** Relance envoyée par l'organisateur aux téléphones d'un tapis. */
export type Nudge = { id: Id; teamId: Id; at: number; text: string };

export type ProofMeta = { actionId: Id; refereeId: Id | null; takenAt: number; receivedAt: number };

export type Media = { id: Id; kind: 'image' | 'video' | 'sponsor'; title: string; imageId: Id | null; url: string; sort: number };

export type WidgetKey = 'topRunners' | 'records' | 'combined' | 'hourly' | 'spotlight' | 'media' | 'qr' | 'hourRace';

export type ScreenState = {
  widgets: { key: WidgetKey; on: boolean; seconds: number }[];
  forced: { kind: 'widget'; key: WidgetKey } | { kind: 'media'; id: Id } | null;
  banner: { text: string; until: number } | null;
  podiumAt: number | null;
};

export type Settings = {
  name: string;
  /** Début et fin prévus, en millisecondes depuis 1970. La fin ne bouge jamais avec une pause. */
  startAt: number;
  endAt: number;
  minTeamSize: number;
  maxTeamSize: number;
  maxSpeedKmh: number;
  /** Distances en décamètres : 12,45 km = 1245. */
  maxJumpDam: number;
  milestoneDam: number;
  /**
   * Équilibre des équipes. `minRunMin` : temps minimum que chaque coureur doit courir, en minutes (0 : aucun),
   * plafonné à la part égale quand l'équipe est trop nombreuse pour le tenir. `warnBeforeMin` : rappel, ces
   * minutes avant la fin, pour chaque coureur encore sous son minimum (0 : pas de rappel). `notRunAfterMin` :
   * signaler, après ces minutes de course, qui n'est pas encore monté sur le tapis. `minStintMin` : temps minimum
   * sur le tapis à chaque passage, avant de céder sa place (0 : aucun). Un relais plus court compte quand même.
   */
  balance: { minRunMin: number; warnBeforeMin: number; notRunAfterMin: number; minStintMin: number };
  /** Durée d'un tour de contrôle, en minutes. */
  roundMin: number;
  /** Délai avant publication automatique d'un tour, en minutes. 0 : jamais. */
  autoPublishMin: number;
  proof: 'off' | 'asked' | 'required';
  brand: { asicsId: Id | null; planetId: Id | null };
  rehearsal: boolean;
  /** Copie chiffrée du mot de passe de l'organisateur, pour la page Jour J. Ne quitte jamais le serveur. */
  vault?: { admin?: string | null };
  /** Pendant une répétition : les vrais horaires de la course, à remettre quand on la vide. */
  realTimes?: { startAt: number; endAt: number; roundMin?: number; autoPublishMin?: number } | null;
  /** Test en cours lancé depuis la page Test : ce qu'il a créé et caché, pour tout remettre en place à l'arrêt. */
  test?: TestRecord | null;
  /** Appel lancé à la main par l'organisateur : tous les tapis saisissent leur chiffre à cette heure, en plus des tours. */
  call?: { at: number; text: string } | null;
  /** Génération de la course : change quand on la vide, pour refuser les saisies d'une tablette restée sur l'ancienne. */
  epoch?: number;
  screen: ScreenState;
};

export type ActionKind = 'start' | 'reading' | 'switch' | 'pause' | 'resume' | 'adjust' | 'edit' | 'void' | 'lock' | 'unlock' | 'publish' | 'duty';

/**
 * Dans un relevé, `runnerId` est le coureur sur le tapis APRÈS le relevé. La distance parcourue
 * depuis le relevé précédent de l'équipe revient au coureur qui était dessus avant.
 */
export type ActionPayload =
  | { kind: 'start' }
  | { kind: 'reading'; teamId: Id; runnerId: Id; dam: number; reset?: boolean; damBeforeReset?: number }
  /** Changement de coureur sans relevé : le nom seulement. La distance se partage au relevé suivant, au prorata du temps couru. */
  | { kind: 'switch'; teamId: Id; runnerId: Id }
  | { kind: 'pause' | 'resume'; teamId?: Id }
  | { kind: 'adjust'; teamId: Id; dam: number; reason: string }
  | { kind: 'edit'; target: Id; dam?: number; runnerId?: Id; newAt?: number }
  | { kind: 'void'; target: Id }
  | { kind: 'lock' | 'unlock' }
  /** Rend publics, par équipe, les chiffres jusqu'au numéro d'ordre indiqué (celui que l'organisateur avait sous les yeux). */
  | { kind: 'publish'; upTo: Record<Id, number> }
  /** Qui tient le tapis à partir de maintenant : lui seul est sonné et reçoit le clavier des appels. */
  | { kind: 'duty'; teamId: Id; holderId: Id };

export type NewAction = ActionPayload & { id: Id; at: number; device: string; refereeId?: Id | null; flag?: 'reassigned' };
export type Action = NewAction & { seq: number; receivedAt: number; actor: 'admin' | 'referee' };

export type RaceData = {
  version: number;
  settings: Settings;
  teams: Team[];
  runners: Runner[];
  media: Media[];
  actions: Action[];
  referees: Referee[];
  nudges: Nudge[];
  proofs: ProofMeta[];
};
