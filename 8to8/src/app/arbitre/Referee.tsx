'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clock, isCachedResponse } from '@/client/clock';
import { fetchT } from '@/client/net';
import { shrinkImage } from '@/client/image';
import { armSound, ring, soundReady, tick } from '@/client/sound';
import { proofs } from '@/client/proofs';
import { createQueue, type Queue, type SendResult } from '@/client/queue';
import { useNow } from '@/client/usePoll';
import { fr } from '@/core/fr';
import { checkReading } from '@/core/guards';
import { formatDuration, formatKm, formatMinSec, formatMinutes, parseKm } from '@/core/km';
import { computeRace, type EffectiveAction, type TeamRace } from '@/core/race';
import { CALL_WINDOW_MS, callPhase, type CallPhase } from '@/core/rounds';
import { minStintMsAt, pickHints, type PickHint } from '@/core/stats';
import { phoneLinks } from '@/core/phone';
import { onDuty } from '@/core/referees';
import { formatClock, withClockTime } from '@/core/time';
import type { Action, ActionPayload, Id, NewAction, RaceData, Runner, Team } from '@/core/types';
import { Avatar, inkOn } from '../Avatar';
import { Keypad } from './Keypad';
import './referee.css';

const T = fr.referee;
const DATA_KEY = 'e8_data';
const DEVICE_KEY = 'e8_device';
const POLL_MS = 2000;
const UNDO_MS = 30_000;
const NEXT_KEY = 'e8_next';
const DISMISS_KEY = 'e8_dismissed';
const PROOF_KEY = 'e8_proof_for';
/** Le rappel d'un tour ou d'une relance sonne à nouveau toutes les 45 secondes tant que rien n'est saisi. */
const RING_EVERY_MS = 45_000;

/** Ce que renvoie /api/referee : la course, limitée au tapis de l'arbitre, et qui il est (`null` pour l'organisateur). */
type RefData = RaceData & { me: { id: Id; name: string; teamId: Id; teamIds?: Id[] } | null };

/** Un appel en cours pour un des tapis de l'arbitre. */
type TeamCall = CallPhase & { teamId: Id };

/** Marge, après la fenêtre, pour finir une saisie commencée (confirmation d'un chiffre douteux). */
const STAMP_GRACE_MS = 5_000;

/** Le coureur qui était sur le tapis à cet instant. */
function runnerAt(R: TeamRace, at: number): Id | null {
  return [...R.stints].reverse().find((x) => x.startAt <= at)?.runnerId ?? R.currentRunnerId;
}

type Purpose = 'switch' | 'first' | 'update' | 'final' | 'reset' | 'call';
type Sheet =
  | null
  | { step: 'runner'; teamId: Id; purpose: 'switch' | 'first' }
  /** `stamp` : chiffre demandé par un appel, daté de l'heure du bip s'il arrive dans les trente secondes. */
  | { step: 'keypad'; teamId: Id; runnerId: Id; purpose: Purpose; stamp?: number }
  | { step: 'confirm'; teamId: Id; runnerId: Id; purpose: Purpose; dam: number; check: 'lower' | 'speed' | 'jump'; stamp?: number }
  | { step: 'before'; teamId: Id; runnerId: Id; dam: number }
  | { step: 'history'; teamId: Id }
  | { step: 'editDam'; teamId: Id; target: Id; current: number }
  | { step: 'editRunner'; teamId: Id; target: Id }
  | { step: 'editTime'; teamId: Id; target: Id; current: number }
  | { step: 'plan'; teamId: Id }
  /** Passer le relais : on touche le nom de l'arbitre qui prend le tapis. */
  | { step: 'handover'; teamId: Id }
  | { step: 'ask'; title: string; text: string; yes: string; danger?: boolean; onYes: () => void };

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}`;

function readJson<V>(key: string): V | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as V) : null;
  } catch {
    return null;
  }
}

/** Charge la course, garde une copie sur la tablette et envoie les saisies dès que possible. */
function useRefereeData() {
  const [data, setData] = useState<RefData | null>(null);
  const [pending, setPending] = useState<NewAction[]>([]);
  const [sent, setSent] = useState<NewAction[]>([]);
  const [link, setLink] = useState<'online' | 'offline' | 'auth' | 'rejected' | 'locked'>('online');
  const [badId, setBadId] = useState<Id | null>(null);
  const [wiped, setWiped] = useState(0);
  const [proofsLeft, setProofsLeft] = useState(0);
  const queue = useRef<Queue | null>(null);
  const device = useRef('tablette');
  const version = useRef<number | null>(null);
  const epoch = useRef<number | null>(null);
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    const q = (queue.current = createQueue(localStorage));
    let d = localStorage.getItem(DEVICE_KEY);
    if (!d) {
      d = `tab-${uid().slice(0, 6)}`;
      localStorage.setItem(DEVICE_KEY, d);
    }
    device.current = d;
    const cached = readJson<RefData>(DATA_KEY);
    if (cached) {
      setData(cached);
      epoch.current = cached.settings.epoch ?? 0;
    }
    const refresh = () => {
      setPending(q.pending());
      setSent(q.sent());
    };
    refresh();

    let alive = true;
    let timer: ReturnType<typeof setTimeout>;

    const send = async (batch: NewAction[]): Promise<SendResult> => {
      const res = await fetchT('/api/referee', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ epoch: epoch.current ?? 0, actions: batch }),
      });
      if (res.ok) return { state: 'ok' };
      if (res.status === 401) return { state: 'auth' };
      if (res.status === 403) return { state: 'locked' };
      if (res.status === 409) return { state: 'epoch' };
      if (res.status === 400) {
        const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
        return { state: 'rejected', badId: typeof body?.id === 'string' ? body.id : undefined };
      }
      return { state: 'offline' };
    };

    const loadAll = async (): Promise<boolean> => {
      const sentAt = Date.now();
      const res = await fetchT('/api/referee', { cache: 'no-store' });
      if (res.status === 401) {
        setLink('auth');
        return false;
      }
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as RefData & { serverNow: number };
      clock.sync(body.serverNow, sentAt, Date.now());
      if (!alive) return false;
      // La course a été vidée depuis la dernière fois : ce que la tablette gardait appartient à l'ancienne.
      const now = body.settings.epoch ?? 0;
      if (epoch.current !== null && epoch.current !== now) {
        const lost = q.pending().length;
        q.clear();
        void proofs.clear().catch(() => {});
        if (lost > 0) setWiped(lost);
        setBadId(null);
      }
      epoch.current = now;
      q.settle(new Set(body.actions.map((a) => a.id)));
      refresh();
      version.current = body.version;
      setData(body);
      try {
        localStorage.setItem(DATA_KEY, JSON.stringify(body));
      } catch {
        // Stockage plein : la course reste en mémoire, seule la copie hors ligne manque.
      }
      return true;
    };

    const tick = async () => {
      clearTimeout(timer);
      try {
        let state: SendResult['state'] = 'ok';
        if (q.pending().length > 0) {
          const res = await q.flush(send);
          if (!alive) return;
          refresh();
          state = res.state;
          setBadId(res.state === 'rejected' ? (res.badId ?? null) : null);
          if (state === 'ok' || state === 'epoch') version.current = null;
        }
        // Les photos partent après les relevés, sans jamais les retarder ni les bloquer.
        if (state === 'ok') {
          void proofs
            .flush(async (p) => {
              const res = await fetchT('/api/referee/proof', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }, 30_000);
              if (res.ok || res.status === 400 || res.status === 403 || res.status === 413) return 'ok';
              // Le serveur ne connaît pas ce relevé et il n'attend plus dans la file : il a été refusé ou la course vidée.
              if (res.status === 409 && !q.pending().some((a) => a.id === p.actionId)) return 'drop';
              return 'later';
            })
            .then((n) => alive && setProofsLeft(n))
            .catch(() => {});
        }
        if (state === 'offline') {
          setLink('offline');
        } else {
          const sentAt = Date.now();
          const res = await fetchT(version.current === null ? '/api/state?v=0' : `/api/state?v=${version.current}`, { cache: 'no-store' });
          if (!res.ok) throw new Error(String(res.status));
          const body = (await res.json()) as { v: number; serverNow: number };
          if (!isCachedResponse(res.headers)) clock.sync(body.serverNow, sentAt, Date.now());
          let ok = true;
          if (body.v !== version.current) ok = await loadAll();
          if (alive && ok) setLink(state === 'ok' || state === 'epoch' ? 'online' : state);
        }
      } catch {
        if (alive) setLink('offline');
      }
      if (alive) timer = setTimeout(tick, POLL_MS);
    };
    wake.current = () => void tick();
    void tick();
    const onOnline = () => void tick();
    window.addEventListener('online', onOnline);
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const act = useCallback((p: ActionPayload, at?: number): Id => {
    const a = { ...p, id: uid(), at: at ?? clock.now(), device: device.current } as NewAction;
    queue.current?.enqueue(a);
    setPending(queue.current?.pending() ?? []);
    wake.current();
    return a.id;
  }, []);

  /** Écarte la saisie que le serveur refuse (ou toutes, s'il ne l'a pas nommée) et relance l'envoi des autres. */
  const dropRefused = useCallback(() => {
    const q = queue.current;
    if (!q) return;
    const list = q.pending();
    for (const a of list) if (badId === null || !list.some((x) => x.id === badId) || a.id === badId) q.drop(a.id);
    setBadId(null);
    setPending(q.pending());
    wake.current();
  }, [badId]);

  const addProof = useCallback(async (actionId: Id, file: File) => {
    const dataUrl = await shrinkImage(file, 'proof');
    await proofs.add({ actionId, takenAt: clock.now(), dataUrl });
    setProofsLeft((n) => n + 1);
    wake.current();
  }, []);

  return { data, pending, sent, link, badId, wiped, clearWiped: () => setWiped(0), act, dropRefused, addProof, proofsLeft };
}

export function Referee({ logout }: { logout: () => Promise<void> }) {
  const { data, pending, sent, link, badId, wiped, clearWiped, act, dropRefused, addProof, proofsLeft } = useRefereeData();
  const now = useNow(250);
  const [selected, setSelected] = useState<Id | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [undo, setUndo] = useState<{ id: Id; until: number; text?: string } | null>(null);
  // Relevé qui attend sa photo justificative, et relevés déjà photographiés depuis ce téléphone.
  const [proofFor, setProofForState] = useState<Id | null>(null);
  // La photo demandée survit à un rechargement de la page : elle est gardée sur le téléphone jusqu'à son envoi.
  const setProofFor = useCallback((next: Id | null | ((cur: Id | null) => Id | null)) => {
    setProofForState((cur) => {
      const v = typeof next === 'function' ? next(cur) : next;
      try {
        if (v) localStorage.setItem(PROOF_KEY, v);
        else localStorage.removeItem(PROOF_KEY);
      } catch {
        // Stockage indisponible : la demande reste en mémoire.
      }
      return v;
    });
  }, []);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(PROOF_KEY);
      if (saved) setProofForState(saved);
    } catch {
      // Rien à reprendre.
    }
  }, []);
  const [proofState, setProofState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');
  // Deux sonneries indépendantes (appel en retard, relance de l'organisateur) : chacune garde sa propre mémoire,
  // sinon elles s'effacent l'une l'autre et le téléphone sonne sans arrêt.
  // Bandeaux écartés par l'arbitre (« Ignorer ») : ils ne sonnent plus et ne reviennent qu'avec un nouvel appel ou une nouvelle relance.
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  useEffect(() => setDismissed(new Set(readJson<string[]>(DISMISS_KEY) ?? [])), []);
  const dismiss = (key: string) =>
    setDismissed((cur) => {
      const next = new Set([...cur, key].slice(-50));
      try {
        localStorage.setItem(DISMISS_KEY, JSON.stringify([...next]));
      } catch {
        // Sans stockage, le bandeau reste écarté jusqu'au rechargement.
      }
      return next;
    });
  const rungLate = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const rungNudge = useRef<{ key: string; at: number }>({ key: '', at: 0 });

  useEffect(() => armSound(), []);
  const [soundOk, setSoundOk] = useState(false);

  // L'écran reste allumé tant que la page est visible : un téléphone en veille ne sonne pas.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const ask = () => {
      if (document.visibilityState === 'visible') nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {});
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      document.removeEventListener('visibilitychange', ask);
      void lock?.release().catch(() => {});
    };
  }, []);
  // Prochain coureur annoncé par chaque équipe : préparé à l'avance, il ne reste qu'à saisir le chiffre au relais.
  const [next, setNext] = useState<Record<Id, Id>>({});
  useEffect(() => setNext(readJson<Record<Id, Id>>(NEXT_KEY) ?? {}), []);
  const plan = (teamId: Id, runnerId: Id | null) =>
    setNext((cur) => {
      const copy = { ...cur };
      if (runnerId) copy[teamId] = runnerId;
      else delete copy[teamId];
      try {
        localStorage.setItem(NEXT_KEY, JSON.stringify(copy));
      } catch {
        // Sans stockage, le choix reste valable jusqu'au rechargement.
      }
      return copy;
    });

  const teams = useMemo(() => (data ? data.teams.filter((t) => !t.archived).sort((a, b) => a.sort - b.sort) : []), [data]);
  const race = useMemo(() => {
    if (!data) return null;
    const known = new Set(data.actions.map((a) => a.id));
    // Saisies de la tablette que la course rechargée ne contient pas encore : envoyées, puis en attente.
    const local = [...sent, ...pending]
      .filter((a) => !known.has(a.id))
      .map((a, i) => ({ ...a, seq: 1e12 + i, receivedAt: a.at, actor: 'referee', refereeId: data.me?.id ?? null }) as Action);
    return computeRace(data.settings, data.teams, [...data.actions, ...local], now);
  }, [data, pending, sent, now]);
  // Temps couru par chacun et coureur suggéré, pour choisir le prochain sans déséquilibrer l'équipe.
  const hints = (teamId: Id): Map<Id, PickHint> | null => (data && race ? pickHints(data.settings, race, data.runners, teamId, now) : null);

  // Qui tient chaque tapis : seul l'arbitre au tapis est sonné et reçoit le clavier. Les autres restent en veille.
  const myTeams = useMemo(() => (data?.me ? (data.me.teamIds?.length ? data.me.teamIds : [data.me.teamId]) : []), [data]);
  const holderOf = useCallback((teamId: Id) => (data && race ? onDuty(data.referees, race.effective, teamId) : null), [data, race]);
  const dutyTeams = useMemo(() => (data?.me ? myTeams.filter((t) => holderOf(t) === data.me?.id) : []), [data, myTeams, holderOf]);

  // Ce qui réclame une saisie en dehors des appels : une relance de l'organisateur.
  const calls = useMemo(() => {
    if (!data || !race || race.startedAt === null || race.locked) return [];
    const out: { teamId: Id; kind: 'round' | 'nudge'; at: number; text: string }[] = [];
    for (const t of data.teams) {
      if (t.archived || (data.me && !dutyTeams.includes(t.id))) continue;
      const last = race.teams[t.id]?.lastReadingAt ?? 0;
      if (race.teams[t.id]?.lastDam == null) continue;
      const nudge = data.nudges.filter((n) => n.teamId === t.id && n.at > last).sort((a, b) => b.at - a.at)[0];
      // Les tours passent désormais par l'appel synchronisé (compte à rebours, bip, clavier) : ici, les relances seulement.
      if (nudge) out.push({ teamId: t.id, kind: 'nudge', at: nudge.at, text: nudge.text });
    }
    return out.filter((c) => !dismissed.has(`nudge:${c.teamId}:${c.at}`));
  }, [data, race, now, dismissed, dutyTeams]);

  // Appel synchronisé, pour les tapis de l'arbitre : clavier ouvert quinze secondes avant le bip, puis dix secondes par tapis.
  const windowMs = CALL_WINDOW_MS * Math.max(1, dutyTeams.length);
  const cp: TeamCall | null = useMemo(() => {
    if (!data?.me || !race || race.locked) return null;
    // Le tapis le plus pressé d'abord : un arbitre de secours enchaîne ses tapis, chacun daté du même bip.
    for (const teamId of dutyTeams) {
      const R = race.teams[teamId];
      if (!R || R.lastDam === null || R.paused) continue;
      const p = callPhase(data.settings, race.startedAt, R.lastReadingAt, now, windowMs);
      if (p) return { ...p, teamId };
    }
    return null;
  }, [data, race, now, dutyTeams, windowMs]);

  const openCall = useCallback((p: TeamCall) => {
    if (!race) return;
    const R = race.teams[p.teamId];
    const runnerId = p.phase === 'late' ? R.currentRunnerId : runnerAt(R, p.call.at);
    if (!runnerId) return;
    setSelected(p.teamId);
    setSheet({ step: 'keypad', teamId: p.teamId, runnerId, purpose: 'call', stamp: p.phase === 'late' ? undefined : p.call.at });
  }, [race]);

  const openCallRef = useRef<((p: TeamCall) => void) | null>(null);
  openCallRef.current = (p: TeamCall) => {
    if (sheet && (sheet.step === 'keypad' || sheet.step === 'confirm' || sheet.step === 'before' || sheet.step === 'editDam' || sheet.step === 'editTime')) return;
    openCall(p);
  };
  const ticked = useRef('');
  const opened = useRef('');
  const beeped = useRef('');
  useEffect(() => {
    if (!cp) return;
    const key = `${cp.teamId}:${cp.call.at}`;
    if (cp.phase !== 'late' && opened.current !== key) {
      // L'appel arrive : le clavier s'ouvre tout de suite (sauf sur une saisie déjà commencée), avec une sonnerie.
      opened.current = key;
      if (cp.phase === 'soon') ring();
      openCallRef.current?.(cp);
    }
    if (cp.phase === 'soon') {
      const sec = Math.ceil(cp.leftMs / 1000);
      const t = `${key}:${sec}`;
      if ((sec === 10 || sec <= 3) && ticked.current !== t) {
        ticked.current = t;
        tick(sec <= 3 ? 880 : 660);
      }
    } else if (cp.phase === 'now' && beeped.current !== `${cp.call.at}`) {
      // Le bip : une fois par appel, même pour un arbitre de plusieurs tapis.
      beeped.current = `${cp.call.at}`;
      ring();
    }
  }, [cp]);

  useEffect(() => {
    // En retard : ça sonne de nouveau régulièrement, jusqu'au chiffre.
    if (cp?.phase !== 'late' || dismissed.has(`late:${cp.teamId}:${cp.call.at}`)) return;
    const key = `late:${cp.call.at}`;
    if (rungLate.current.key === key && Date.now() - rungLate.current.at < RING_EVERY_MS) return;
    rungLate.current = { key, at: Date.now() };
    ring();
  }, [cp, dismissed]);

  useEffect(() => {
    // Seul un arbitre de tapis est sonné : l'organisateur, lui, voit les six tapis dans son tableau.
    if (!data?.me || calls.length === 0) return;
    const key = calls.map((c) => `${c.teamId}:${c.kind}:${c.at}`).join('|');
    if (rungNudge.current.key === key && Date.now() - rungNudge.current.at < RING_EVERY_MS) return;
    rungNudge.current = { key, at: Date.now() };
    ring();
  }, [calls, data?.me, now]);

  // Lien « Corriger » du tableau de bord : /arbitre?tapis=<équipe> ouvre directement l'historique de ce tapis.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || !data || !race) return;
    deepLinked.current = true;
    const q = new URLSearchParams(window.location.search);
    const want = q.get('tapis');
    if (want && teams.some((t) => t.id === want)) {
      setSelected(want);
      setSheet({ step: 'history', teamId: want });
    }
    // QR code « Passer le relais » scanné : ce téléphone propose de prendre le tapis.
    const take = q.get('prendre');
    if (take && data.me) {
      window.history.replaceState(null, '', '/arbitre');
      const t = teams.find((x) => x.id === take);
      if (!t || !myTeams.includes(take)) setScanErr(T.duty.notYours);
      else if (holderOf(take) !== data.me.id) {
        setSelected(take);
        const holder = data.referees.find((r) => r.id === holderOf(take))?.name ?? null;
        const meId = data.me.id;
        setSheet({ step: 'ask', title: T.duty.askTitle(t.treadmill), text: T.duty.askText(holder), yes: T.duty.take, onYes: () => { iTook.current = take; act({ kind: 'duty', teamId: take, holderId: meId }); setSheet(null); } });
      }
    }
  }, [data, race, teams, myTeams, holderOf, act]);
  const [scanErr, setScanErr] = useState<string | null>(null);

  // Qui tient chaque tapis, d'un passage à l'autre : on prévient l'arbitre qui reçoit le tapis (une sonnerie),
  // et l'arbitre qui ne le tient plus n'a plus de saisie ouverte pour ce tapis.
  const [dutyNote, setDutyNote] = useState<string | null>(null);
  const iTook = useRef<Id | null>(null);
  const prevHolders = useRef<Map<Id, Id | null> | null>(null);
  useEffect(() => {
    if (!data?.me || !race) return;
    const meId = data.me.id;
    const nowHolders = new Map(myTeams.map((t) => [t, holderOf(t)] as const));
    const before = prevHolders.current;
    prevHolders.current = nowHolders;
    if (!before) return;
    for (const [t, h] of nowHolders) {
      const was = before.get(t);
      if (was === undefined || was === h) continue;
      const team = teams.find((x) => x.id === t);
      if (h === meId) {
        if (iTook.current === t) iTook.current = null;
        else {
          ring();
          setSelected(t);
          setDutyNote(T.duty.youHold(team?.treadmill ?? 0, data.referees.find((r) => r.id === was)?.name ?? null));
        }
      }
    }
  }, [data, race, myTeams, holderOf, teams]);
  useEffect(() => {
    if (!sheet || !data?.me || sheet.step === 'ask' || !('teamId' in sheet)) return;
    if (['keypad', 'confirm', 'before', 'handover', 'runner'].includes(sheet.step) && holderOf(sheet.teamId) !== data.me.id) setSheet(null);
  }, [sheet, data, holderOf]);

  if (!data || !race) return <main className="ref ref-empty">{T.loading}</main>;

  const me = data.me;
  const isAdmin = me === null;
  const refName = (id?: Id | null) => (id ? (data.referees.find((r) => r.id === id)?.name ?? null) : null);

  const pendingIds = new Set(pending.map((a) => a.id));
  const team = teams.find((t) => t.id === selected) ?? teams[0] ?? null;
  const runnersOf = (teamId: Id) => data.runners.filter((r) => r.teamId === teamId && !r.archived).sort((a, b) => a.sort - b.sort);
  const runner = (id: Id | null): Runner | undefined => data.runners.find((r) => r.id === id);
  const name = (r?: Runner) => (r ? `${r.firstName} ${r.lastName}` : '—');
  const afterEnd = now >= data.settings.endAt;
  const finalDone = (t: Team) => (race.teams[t.id]?.lastReadingAt ?? 0) >= data.settings.endAt;
  const noBaseline = teams.filter((t) => race.teams[t.id]?.lastDam == null);
  const locked = race.locked;

  const describe = (a?: NewAction): string => {
    if (!a) return '';
    const t = 'teamId' in a && a.teamId ? (data.teams.find((x) => x.id === a.teamId)?.name ?? '') : '';
    if (a.kind === 'switch') return `(${t}, ${name(runner(a.runnerId))}, ${formatClock(a.at)})`;
    return a.kind === 'reading' ? `(${t}, ${formatKm(a.dam)} ${fr.common.km}, ${formatClock(a.at)})` : `(${formatClock(a.at)})`;
  };
  /** Dernier relevé valable d'une équipe : celui qu'il faut corriger quand le nouveau chiffre paraît trop bas. */
  const lastReading = (teamId: Id) => [...race.effective].reverse().find((a) => a.kind === 'reading' && a.teamId === teamId && !a.voided);

  const record = (p: ActionPayload, at?: number) => {
    const id = act(p, at);
    if ((p.kind === 'reading' || p.kind === 'switch') && next[p.teamId] === p.runnerId) plan(p.teamId, null);
    setUndo({ id, until: Date.now() + UNDO_MS, text: p.kind === 'switch' ? `${T.switchedTo} ${name(runner(p.runnerId))}` : undefined });
    if (p.kind === 'reading' && data.settings.proof !== 'off') {
      setProofFor(id);
      setProofState('idle');
    }
    setSheet(null);
  };

  /** Premier coureur : on choisit seulement le nom. Le tapis part de 0,00 km (corrigeable dans l'historique). */
  const startWith = (teamId: Id, runnerId: Id) => {
    const id = act({ kind: 'reading', teamId, runnerId, dam: 0 });
    if (next[teamId] === runnerId) plan(teamId, null);
    setUndo({ id, until: Date.now() + UNDO_MS, text: `${T.switchedTo} ${name(runner(runnerId))}` });
    setSheet(null);
  };

  const takeProof = async (file: File | undefined) => {
    if (!file || !proofFor) return;
    setProofState('busy');
    try {
      await addProof(proofFor, file);
      setProofState('done');
      setTimeout(() => setProofFor((cur) => (cur === proofFor ? null : cur)), 2500);
    } catch {
      setProofState('failed');
    }
  };

  /** L'heure du bip si le chiffre arrive à temps (avec une marge pour la confirmation), sinon maintenant. */
  const stampAt = (stamp?: number) => (stamp !== undefined && clock.now() <= stamp + windowMs + STAMP_GRACE_MS ? stamp : clock.now());

  const submitDam = (s: Extract<Sheet, { step: 'keypad' }>, dam: number) => {
    const prev = race.teams[s.teamId];
    if (s.purpose === 'reset') return setSheet({ step: 'before', teamId: s.teamId, runnerId: s.runnerId, dam });
    const check = checkReading(prev, dam, stampAt(s.stamp), data.settings);
    const at = stampAt(s.stamp);
    if (check !== 'ok') return setSheet({ step: 'confirm', teamId: s.teamId, runnerId: s.runnerId, purpose: s.purpose, dam, check, stamp: s.stamp });
    record({ kind: 'reading', teamId: s.teamId, runnerId: s.runnerId, dam }, at);
  };

  const ask = (title: string, text: string, yes: string, onYes: () => void, danger = false) =>
    setSheet({ step: 'ask', title, text, yes, danger, onYes: () => { onYes(); setSheet(null); } });

  // Règle des 5 minutes : avant le minimum, changer de coureur demande une confirmation. Le relais compte quand même.
  const minStint = minStintMsAt(data.settings, now);
  const guardSwitch = (teamId: Id, go: () => void) => {
    const R = race.teams[teamId];
    const ran = R ? stintMs(R, race.startedAt, now, data.settings.endAt) : 0;
    if (race.status !== 'running' || !R || R.paused || minStint <= 0 || ran >= minStint) return go();
    setSheet({ step: 'ask', title: T.shortAsk, text: T.shortText(name(runner(R.currentRunnerId)), formatMinSec(ran), Math.ceil(minStint / 60_000)), yes: T.shortYes, danger: true, onYes: go });
  };

  const remaining = data.settings.endAt - now;
  const clockLabel = race.startedAt === null ? T.startsIn : T.remaining;
  const clockValue = race.startedAt === null ? data.settings.startAt - now : remaining;
  const statusLabel = locked ? T.locked : race.status === 'finished' ? T.finished : race.status === 'paused' ? T.paused : race.status === 'before' ? T.beforeStart : null;

  return (
    <main className="ref" data-status={race.status}>
      <header className="ref-top">
        <div className="ref-clock">
          <span>{statusLabel ?? clockLabel}</span>
          <strong className="num">{formatDuration(Math.max(0, clockValue))}</strong>
        </div>
        {me && <div className="ref-me"><span>{T.refereeLabel}</span><strong>{me.name}</strong></div>}
        <div className="ref-top-actions">
          {data.settings.rehearsal && <span className="chip chip-warn">{fr.common.rehearsal}</span>}
          {isAdmin && <a className="btn btn-accent" href="/admin/course">{T.toCourse}</a>}
          <span className="ref-link" data-state={link === 'online' && pending.length === 0 ? 'ok' : link === 'online' ? 'busy' : 'bad'}>
            <i aria-hidden />
            {pending.length > 0 ? T.pending(pending.length) : link === 'online' ? T.online : ''}
          </span>
          {proofsLeft > 0 && <span className="chip">{T.proofsLeft(proofsLeft)}</span>}
          <button
            className={soundOk ? 'btn-link' : 'btn btn-ghost ref-sound'}
            onClick={() => {
              ring();
              setTimeout(() => setSoundOk(soundReady()), 300);
            }}
          >
            {soundOk ? T.soundAgain : T.soundTest}
          </button>
          <button className="btn-link" onClick={() => ask(T.logoutAsk, T.logoutText, fr.common.logout, () => void logout())}>
            {fr.common.logout}
          </button>
        </div>
      </header>

      {isAdmin && <p className="ref-banner" data-tone="info">{T.adminIntro}</p>}
      {dutyNote && <p className="ref-banner" data-tone="info">{dutyNote} <button className="btn-link" onClick={() => setDutyNote(null)}>{fr.common.close}</button></p>}
      {scanErr && <p className="ref-banner" data-tone="bad">{scanErr} <button className="btn-link" onClick={() => setScanErr(null)}>{fr.common.close}</button></p>}
      {link === 'offline' && <p className="ref-banner" data-tone="warn">{T.offline}</p>}
      {link === 'auth' && (
        <p className="ref-banner" data-tone="bad">{T.authLost} <a href="/arbitre/login">{T.reconnect}</a></p>
      )}
      {(link === 'rejected' || link === 'locked') && pending.length > 0 && (
        <p className="ref-banner" data-tone="bad">
          {link === 'locked' ? T.lockedRefused : `${T.rejected} ${describe(pending.find((a) => a.id === badId))}`}{' '}
          <button className="btn-link" onClick={dropRefused}>{link === 'locked' || badId === null ? T.dropPending : T.dropOne}</button>
        </p>
      )}
      {wiped > 0 && (
        <p className="ref-banner" data-tone="warn">
          {T.wiped(wiped)} <button className="btn-link" onClick={clearWiped}>{fr.common.close}</button>
        </p>
      )}
      {race.status === 'before' && !locked && noBaseline.length > 0 && teams.length > 0 && (
        <p className="ref-banner" data-tone="info">{isAdmin ? `${T.startMissing} ${noBaseline.map((t) => t.name).join(', ')}` : T.startMissingMine}</p>
      )}
      {me && race.status === 'before' && !locked && noBaseline.length === 0 && <p className="ref-banner" data-tone="info">{T.waitStart}</p>}
      {me && locked && <p className="ref-banner" data-tone="info">{T.lockedMine}</p>}
      {me && cp && sheet?.step !== 'handover' && !(cp.phase === 'late' && dismissed.has(`late:${cp.teamId}:${cp.call.at}`)) && !(sheet?.step === 'keypad' && sheet.purpose === 'call' && sheet.teamId === cp.teamId) && (
        <div className="ref-sync" data-phase={cp.phase} role="alert">
          <div>
            <span>{cp.phase === 'soon' ? T.sync.soonTitle(formatClock(cp.call.at)) : cp.phase === 'now' ? T.sync.nowTitle : T.sync.lateTitle}</span>
            {cp.phase === 'soon' && <strong className="num">{formatDuration(cp.leftMs)}</strong>}
            {cp.phase === 'now' && <strong className="num">{T.sync.nowLeft(formatDuration(cp.leftMs))}</strong>}
            <em>{cp.phase === 'late' ? T.sync.lateText : T.sync.soonText}</em>
            {cp.call.text && <b className="ref-sync-msg">{cp.call.text}</b>}
          </div>
          <button className="btn btn-accent btn-big" onClick={() => openCall(cp)}>{cp.phase === 'soon' ? T.sync.openSoon : T.sync.open}</button>
          {cp.phase === 'late' && <button className="ref-dismiss" onClick={() => dismiss(`late:${cp.teamId}:${cp.call.at}`)}>✕ {T.dismiss}</button>}
        </div>
      )}
      {me && calls.map((c) => (
        <div key={`${c.kind}${c.at}`} className="ref-call" role="alert">
          <div>
            <strong>{c.kind === 'round' ? T.roundCall(formatClock(c.at).slice(0, 5)) : T.nudgeCall}</strong>
            <span>{c.kind === 'nudge' && c.text ? c.text : T.roundText}</span>
          </div>
          {race.teams[c.teamId]?.currentRunnerId && (
            <button className="btn btn-accent btn-big" onClick={() => setSheet({ step: 'keypad', teamId: c.teamId, runnerId: race.teams[c.teamId].currentRunnerId as Id, purpose: 'update' })}>
              {T.roundButton}
            </button>
          )}
          <button className="ref-dismiss" onClick={() => dismiss(`nudge:${c.teamId}:${c.at}`)}>✕ {T.dismiss}</button>
        </div>
      ))}
      {afterEnd && !locked && (
        <p className="ref-banner" data-tone="info">
          {T.finalIntro}{' '}
          {isAdmin && <button
            className="btn btn-accent btn-small"
            onClick={() => {
              const missing = teams.filter((t) => !finalDone(t)).map((t) => t.name);
              ask(T.lockAsk, missing.length ? `${T.lockMissing} ${missing.join(', ')}. ${T.lockText}` : T.lockText, T.lock, () => act({ kind: 'lock' }), missing.length > 0);
            }}
          >
            {T.lock}
          </button>}
        </p>
      )}

      {teams.length === 0 ? (
        <p className="ref-empty">{T.noTeams}</p>
      ) : (
        <div className="ref-body" data-single={teams.length === 1}>
          {/* Un onglet par tapis : l'organisateur voit tout, un arbitre de secours ses tapis. */}
          {teams.length > 1 && <nav className="ref-tabs" aria-label={fr.common.team}>
            {teams.map((t) => {
              const R = race.teams[t.id];
              const cur = runner(R.currentRunnerId);
              return (
                <button key={t.id} className="ref-tab" aria-current={team?.id === t.id} onClick={() => setSelected(t.id)} style={{ '--team': t.color } as React.CSSProperties}>
                  <span className="ref-tab-name">{t.name}</span>
                  <span className="ref-tab-km num">{formatKm(R.totalDam)} <small>{fr.common.km}</small></span>
                  <span className="ref-tab-runner">
                    {R.paused ? T.teamPaused : cur ? `${cur.firstName} · ${formatDuration(stintMs(R, race.startedAt, now, data.settings.endAt))}` : T.nobody}
                  </span>
                  {afterEnd && !locked && <span className="ref-tab-flag" data-done={finalDone(t)}>{finalDone(t) ? '✓' : '!'}</span>}
                  {!afterEnd && (R.anomalies.length > 0 || calls.some((c) => c.teamId === t.id)) && <span className="ref-tab-flag" data-done="false">!</span>}
                  {me && holderOf(t.id) !== me.id && <span className="ref-tab-standby">{T.duty.tab}</span>}
                </button>
              );
            })}
          </nav>}

          {team && me && holderOf(team.id) !== me.id && (
            <Standby
              team={team} R={race.teams[team.id]} current={runner(race.teams[team.id].currentRunnerId)}
              holder={refName(holderOf(team.id))} titular={me.teamId === team.id && !data.referees.find((r) => r.id === me.id)?.reserve}
              onTake={() => ask(T.duty.askTitle(team.treadmill), T.duty.askText(refName(holderOf(team.id))), T.duty.take, () => { iTook.current = team.id; act({ kind: 'duty', teamId: team.id, holderId: me.id }); })}
            />
          )}
          {team && (!me || holderOf(team.id) === me.id) && (
            <TeamPanel
              team={team} R={race.teams[team.id]} current={runner(race.teams[team.id].currentRunnerId)}
              stint={stintMs(race.teams[team.id], race.startedAt, now, data.settings.endAt)}
              hasRunners={runnersOf(team.id).length > 0} locked={locked} afterEnd={afterEnd} finalDone={finalDone(team)}
              onSwitch={() => race.teams[team.id].lastDam === null
                ? setSheet({ step: 'runner', teamId: team.id, purpose: 'first' })
                : guardSwitch(team.id, () => setSheet({ step: 'runner', teamId: team.id, purpose: 'switch' }))}
              onUpdate={(purpose) => {
                const cur = race.teams[team.id].currentRunnerId;
                if (cur) setSheet({ step: 'keypad', teamId: team.id, runnerId: cur, purpose });
              }}
              // Pause d'un tapis : l'organisateur seulement. Un arbitre passe le relais à son remplaçant.
              onPause={isAdmin ? () => act({ kind: race.teams[team.id].paused ? 'resume' : 'pause', teamId: team.id }) : undefined}
              onHandover={me && data.referees.some((r) => r.id !== me.id && r.active && (r.teamId === team.id || (r.extraTeamIds ?? []).includes(team.id))) ? () => setSheet({ step: 'handover', teamId: team.id }) : undefined}
              onHistory={() => setSheet({ step: 'history', teamId: team.id })}
              planned={next[team.id] !== race.teams[team.id].currentRunnerId ? runnersOf(team.id).find((r) => r.id === next[team.id]) : undefined}
              onPlan={() => setSheet({ step: 'plan', teamId: team.id })}
              onSwitchPlanned={(runnerId) => guardSwitch(team.id, () => record({ kind: 'switch', teamId: team.id, runnerId }))}
              minLeft={race.status === 'running' && !race.teams[team.id].paused ? Math.max(0, minStint - stintMs(race.teams[team.id], race.startedAt, now, data.settings.endAt)) : 0}
              lastBy={refName(lastReading(team.id)?.refereeId)}
            />
          )}
        </div>
      )}

      {undo && undo.until > Date.now() && !locked && (
        <div className="ref-undo" role="status">
          <span>{undo.text ?? T.saved}</span>
          <button className="btn btn-ghost btn-small" onClick={() => { act({ kind: 'void', target: undo.id }); setUndo(null); }}>{T.undo}</button>
        </div>
      )}

      {proofFor && !sheet && (
        <label className="ref-proof" data-state={proofState}>
          <input type="file" accept="image/*" capture="environment" hidden disabled={proofState === 'busy'} onChange={(e) => void takeProof(e.target.files?.[0])} />
          <span aria-hidden>📷</span>
          <strong>{proofState === 'done' ? T.proofDone : proofState === 'busy' ? T.proofBusy : proofState === 'failed' ? T.proofFailed : data.settings.proof === 'required' ? T.proofRequired : T.proofAsk}</strong>
          {data.settings.proof !== 'required' && proofState !== 'busy' && (
            <button className="btn-link" onClick={(e) => { e.preventDefault(); setProofFor(null); }}>{T.proofSkip}</button>
          )}
        </label>
      )}

      {sheet && (
        <div
          className="sheet-back"
          onClick={(e) => {
            // Un toucher à côté ne jette jamais un chiffre en cours de saisie : seul « Annuler » ferme ces fenêtres.
            const typing = sheet.step === 'keypad' || sheet.step === 'confirm' || sheet.step === 'before' || sheet.step === 'editDam' || sheet.step === 'editTime' || sheet.step === 'ask' || sheet.step === 'handover';
            if (!typing && e.target === e.currentTarget) setSheet(null);
          }}
        >
          <section className="sheet" role="dialog" aria-modal>
            {sheet.step === 'runner' && (
              <>
                <SheetHead title={sheet.purpose === 'first' ? T.whoFirst : T.whoNext} onClose={() => setSheet(null)} />
                <div className="runner-grid">
                  {runnersOf(sheet.teamId).map((r) => {
                    const hint = hints(sheet.teamId)?.get(r.id);
                    const isCurrent = r.id === race.teams[sheet.teamId].currentRunnerId;
                    return (
                      <button key={r.id} className="runner-pick" data-suggested={hint?.suggested || undefined} disabled={isCurrent} onClick={() => (sheet.purpose === 'switch' ? record({ kind: 'switch', teamId: sheet.teamId, runnerId: r.id }) : startWith(sheet.teamId, r.id))}>
                        <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={teamColor(teams, sheet.teamId)} size={72} />
                        <strong>{r.firstName}</strong>
                        <span>{r.lastName}</span>
                        {r.bib && <em className="num">{r.bib}</em>}
                        {isCurrent && <small>{T.onTreadmill}</small>}
                        {hint && <PickInfo hint={hint} current={isCurrent} />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {sheet.step === 'keypad' && (
              <>
                {(() => {
                  // Appel : avant le bip, clavier verrouillé ; au bip, la fenêtre ; après, chiffre daté de l'instant.
                  const st = sheet.stamp;
                  const ready = st !== undefined && now < st;
                  const late = st !== undefined && now > st + windowMs;
                  const team = teams.find((t) => t.id === sheet.teamId);
                  const many = dutyTeams.length > 1 && team ? `${T.sync.team(team.treadmill, team.name)} · ` : '';
                  return (
                    <>
                      <SheetHead
                        title={ready ? T.sync.typeReady(formatDuration(st - now)) : sheet.purpose === 'call' ? T.sync.typeNow : sheet.purpose === 'final' ? T.typeFinal : sheet.purpose === 'reset' ? T.typeAfterReset : T.typeDisplay}
                        sub={st !== undefined
                          ? many + (ready ? T.sync.typeReadyNote : !late ? T.sync.typeLeft(formatDuration(st + windowMs - now), formatClock(st)) : T.sync.typeLate)
                          : `${team?.name} · ${name(runner(sheet.runnerId))}`}
                        onClose={() => setSheet(null)}
                      />
                      {sheet.purpose === 'call' && cp?.call.text && <p className="ref-sync-msg sheet-text">{cp.call.text}</p>}
                      <div className="keypad-wrap" data-phase={ready ? 'ready' : st !== undefined && !late ? 'now' : undefined}>
                        <Keypad
                          hint={race.teams[sheet.teamId].lastDam === null ? null : `${T.lastReading} : ${formatKm(race.teams[sheet.teamId].lastDam as number)} ${fr.common.km}`}
                          onSubmit={(dam) => submitDam(sheet, dam)}
                          locked={ready}
                          submitLabel={ready ? T.sync.waitBeep : late && sheet.purpose === 'call' ? T.sync.lateConfirm : undefined}
                        />
                      </div>
                    </>
                  );
                })()}
              </>
            )}

            {sheet.step === 'confirm' && (
              <>
                <SheetHead title={sheet.check === 'lower' ? T.lowerTitle : T.bigTitle} onClose={() => setSheet(null)} />
                <p className="sheet-text">
                  {sheet.check === 'lower'
                    ? T.lowerText(formatKm(race.teams[sheet.teamId].lastDam ?? 0), formatKm(sheet.dam))
                    : T.bigText(
                        formatKm(sheet.dam - (race.teams[sheet.teamId].lastDam ?? 0)),
                        Math.max(0, Math.round((now - (race.teams[sheet.teamId].lastReadingAt ?? now)) / 60_000)),
                      )}
                </p>
                <div className={sheet.check === 'lower' ? 'sheet-actions sheet-actions-stack' : 'sheet-actions'}>
                  <button className={sheet.check === 'lower' ? 'btn btn-accent' : 'btn btn-ghost'} onClick={() => setSheet({ step: 'keypad', teamId: sheet.teamId, runnerId: sheet.runnerId, purpose: sheet.purpose, stamp: sheet.stamp })}>
                    {sheet.check === 'lower' ? T.lowerMine : T.fix}
                  </button>
                  {sheet.check === 'lower' && (
                    <button
                      className="btn btn-solid"
                      onClick={() => {
                        const prev = lastReading(sheet.teamId);
                        if (prev && prev.kind === 'reading') setSheet({ step: 'editDam', teamId: sheet.teamId, target: prev.id, current: prev.dam });
                      }}
                    >
                      {T.lowerPrev}
                    </button>
                  )}
                  {sheet.check === 'lower' ? (
                    <button className="btn btn-ghost" onClick={() => setSheet({ step: 'before', teamId: sheet.teamId, runnerId: sheet.runnerId, dam: sheet.dam })}>
                      {T.lowerYes}
                    </button>
                  ) : (
                    <button className="btn btn-accent" onClick={() => record({ kind: 'reading', teamId: sheet.teamId, runnerId: sheet.runnerId, dam: sheet.dam }, stampAt(sheet.stamp))}>
                      {T.bigYes}
                    </button>
                  )}
                </div>
              </>
            )}

            {sheet.step === 'before' && (
              <>
                <SheetHead title={T.typeBefore} onClose={() => setSheet(null)} />
                <Keypad
                  hint={`${T.lastReading} : ${formatKm(race.teams[sheet.teamId].lastDam ?? 0)} ${fr.common.km}`}
                  skipLabel={T.dontKnow}
                  onSkip={() => record({ kind: 'reading', teamId: sheet.teamId, runnerId: sheet.runnerId, dam: sheet.dam, reset: true })}
                  onSubmit={(before) => record({ kind: 'reading', teamId: sheet.teamId, runnerId: sheet.runnerId, dam: sheet.dam, reset: true, damBeforeReset: before })}
                />
              </>
            )}

            {sheet.step === 'history' && (
              <>
                <SheetHead title={`${T.history} · ${teams.find((t) => t.id === sheet.teamId)?.name}`} onClose={() => setSheet(null)} />
                <History
                  readings={race.effective.filter((a) => (a.kind === 'reading' || a.kind === 'switch') && a.teamId === sheet.teamId).reverse()}
                  runnerName={(id) => name(runner(id))} pendingIds={pendingIds} locked={locked}
                  anomalies={race.teams[sheet.teamId].anomalies}
                  onEditDam={(a) => setSheet({ step: 'editDam', teamId: sheet.teamId, target: a.id, current: a.kind === 'reading' ? a.dam : 0 })}
                  onEditRunner={(a) => setSheet({ step: 'editRunner', teamId: sheet.teamId, target: a.id })}
                  onEditTime={(a) => setSheet({ step: 'editTime', teamId: sheet.teamId, target: a.id, current: a.at })}
                  onVoid={(a) => ask(T.voidAsk, T.voidText, T.voidYes, () => act({ kind: 'void', target: a.id }), true)}
                />
                {!locked && race.teams[sheet.teamId].currentRunnerId && (
                  <button className="btn btn-ghost btn-wide" onClick={() => setSheet({ step: 'keypad', teamId: sheet.teamId, runnerId: race.teams[sheet.teamId].currentRunnerId as Id, purpose: 'reset' })}>
                    {T.resetBtn}
                  </button>
                )}
              </>
            )}

            {sheet.step === 'editDam' && (
              <>
                <SheetHead title={T.editDam} sub={`${formatKm(sheet.current)} ${fr.common.km}`} onClose={() => setSheet({ step: 'history', teamId: sheet.teamId })} />
                <Keypad hint={null} onSubmit={(dam) => { act({ kind: 'edit', target: sheet.target, dam }); setSheet({ step: 'history', teamId: sheet.teamId }); }} />
              </>
            )}

            {sheet.step === 'editTime' && (
              <>
                <SheetHead title={T.editTime} sub={T.editTimeHint} onClose={() => setSheet({ step: 'history', teamId: sheet.teamId })} />
                <form
                  className="time-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const at = withClockTime(sheet.current, String(new FormData(e.currentTarget).get('time') ?? ''));
                    if (at === null) return;
                    act({ kind: 'edit', target: sheet.target, newAt: at });
                    setSheet({ step: 'history', teamId: sheet.teamId });
                  }}
                >
                  <input name="time" type="time" step={1} defaultValue={formatClock(sheet.current)} required aria-label={T.editTime} />
                  <button className="btn btn-accent btn-big">{fr.common.confirm}</button>
                </form>
              </>
            )}

            {sheet.step === 'plan' && (
              <>
                <SheetHead title={T.planTitle} onClose={() => setSheet(null)} />
                <div className="runner-grid">
                  {runnersOf(sheet.teamId).map((r) => {
                    const hint = hints(sheet.teamId)?.get(r.id);
                    const isCurrent = r.id === race.teams[sheet.teamId].currentRunnerId;
                    return (
                      <button key={r.id} className="runner-pick" data-suggested={hint?.suggested || undefined} disabled={isCurrent} onClick={() => { plan(sheet.teamId, r.id); setSheet(null); }}>
                        <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={teamColor(teams, sheet.teamId)} size={72} />
                        <strong>{r.firstName}</strong>
                        <span>{r.lastName}</span>
                        {isCurrent && <small>{T.onTreadmill}</small>}
                        {hint && <PickInfo hint={hint} current={isCurrent} />}
                      </button>
                    );
                  })}
                </div>
                {next[sheet.teamId] && <button className="btn btn-ghost btn-wide" onClick={() => { plan(sheet.teamId, null); setSheet(null); }}>{T.planClear}</button>}
              </>
            )}

            {sheet.step === 'editRunner' && (
              <>
                <SheetHead title={T.editRunner} onClose={() => setSheet({ step: 'history', teamId: sheet.teamId })} />
                <div className="runner-grid">
                  {runnersOf(sheet.teamId).map((r) => (
                    <button key={r.id} className="runner-pick" onClick={() => { act({ kind: 'edit', target: sheet.target, runnerId: r.id }); setSheet({ step: 'history', teamId: sheet.teamId }); }}>
                      <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={teamColor(teams, sheet.teamId)} size={72} />
                      <strong>{r.firstName}</strong>
                      <span>{r.lastName}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {sheet.step === 'handover' && (() => {
              const t = teams.find((x) => x.id === sheet.teamId);
              const subs = data.referees
                .filter((r) => r.id !== me?.id && r.active && (r.teamId === sheet.teamId || (r.extraTeamIds ?? []).includes(sheet.teamId)))
                .sort((a, b) => Number(!b.reserve) - Number(!a.reserve) || a.sort - b.sort);
              return (
                <>
                  <SheetHead title={T.duty.handWho(t?.treadmill ?? 0)} sub={t ? t.name : undefined} onClose={() => setSheet(null)} />
                  <p className="sheet-text">{T.duty.handPick}</p>
                  <div className="handover-list">
                    {subs.map((r) => (
                      <button key={r.id} className="btn btn-accent btn-big handover-pick" onClick={() => {
                        act({ kind: 'duty', teamId: sheet.teamId, holderId: r.id });
                        setSheet(null);
                        setDutyNote(T.duty.gave(r.name, t?.treadmill ?? 0));
                      }}>
                        <span>{r.name}</span>
                        <small>{r.teamId === sheet.teamId && !r.reserve ? T.duty.tagTitular : T.duty.tagReserve}</small>
                      </button>
                    ))}
                  </div>
                  <div className="sheet-actions"><button className="btn btn-ghost" onClick={() => setSheet(null)}>{fr.common.cancel}</button></div>
                </>
              );
            })()}

            {sheet.step === 'ask' && (
              <>
                <SheetHead title={sheet.title} onClose={() => setSheet(null)} />
                <p className="sheet-text">{sheet.text}</p>
                <div className="sheet-actions">
                  <button className="btn btn-ghost" onClick={() => setSheet(null)}>{fr.common.cancel}</button>
                  <button className={sheet.danger ? 'btn btn-danger' : 'btn btn-accent'} onClick={sheet.onYes}>{sheet.yes}</button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

const teamColor = (teams: Team[], id: Id) => teams.find((t) => t.id === id)?.color ?? '#14148a';

/** Temps de course du relais en cours, hors pauses, tel que le calcule le moteur. */
function stintMs(R: TeamRace, startedAt: number | null, _now: number, _endAt: number): number {
  if (startedAt === null) return 0;
  const open = R.stints[R.stints.length - 1];
  return open && open.endAt === null ? open.runMs : 0;
}

function SheetHead({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) {
  return (
    <header className="sheet-head">
      <div>
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      <button className="sheet-close" onClick={onClose} aria-label={fr.common.close}>×</button>
    </header>
  );
}

/** Tapis tenu par un autre arbitre : pas de sonnerie, pas de clavier. Un bouton pour prendre le relais. */
function Standby(p: { team: Team; R: TeamRace; current?: Runner; holder: string | null; titular: boolean; onTake: () => void }) {
  const { team, R, current } = p;
  return (
    <section className="panel panel-standby" style={{ '--team': team.color, '--team-ink': inkOn(team.color) } as React.CSSProperties}>
      <header className="panel-head">
        <span className="panel-treadmill">{fr.common.treadmill} {team.treadmill}</span>
        <h1>{team.name}</h1>
        <div className="panel-total"><strong className="num">{formatKm(R.totalDam)}</strong> {fr.common.km}</div>
      </header>
      <div className="standby">
        <span className="standby-badge">{p.titular ? T.duty.relieved : T.duty.reserve}</span>
        <strong>{p.holder ? (p.titular ? T.duty.tookOver(p.holder) : T.duty.holds(p.holder)) : T.duty.nobody}</strong>
        <p>{T.duty.quiet}</p>
        {current && <p className="muted">{T.onTreadmill} : {current.firstName} {current.lastName}</p>}
        <button className="btn btn-accent btn-big" onClick={p.onTake}>{p.titular ? T.duty.takeBack : T.duty.take}</button>
      </div>
    </section>
  );
}

function TeamPanel(p: {
  team: Team; R: TeamRace; current?: Runner; stint: number; hasRunners: boolean; locked: boolean; afterEnd: boolean; finalDone: boolean;
  onSwitch: () => void; onUpdate: (purpose: 'update' | 'final') => void; onPause?: () => void; onHandover?: () => void; onHistory: () => void;
  planned?: Runner; onPlan: () => void; onSwitchPlanned: (runnerId: Id) => void; lastBy: string | null;
  /** Temps avant que le coureur ait fait son minimum sur ce passage. 0 : il peut céder sa place. */
  minLeft: number;
}) {
  const { team, R, current } = p;
  const first = R.lastDam === null;
  return (
    <section className="panel" style={{ '--team': team.color, '--team-ink': inkOn(team.color) } as React.CSSProperties}>
      <header className="panel-head">
        <span className="panel-treadmill">{fr.common.treadmill} {team.treadmill}</span>
        <h1>{team.name}</h1>
        <div className="panel-total">
          <strong className="num">{formatKm(R.totalDam)}</strong> {fr.common.km}
        </div>
      </header>

      <div className="panel-now">
        {current ? (
          <>
            <Avatar photoId={current.photoId} firstName={current.firstName} lastName={current.lastName} color={team.color} size={96} />
            <div>
              <span>{R.paused ? T.teamPaused : T.onTreadmill}</span>
              <strong>{current.firstName} {current.lastName}</strong>
              <em className="num">{formatDuration(p.stint)}</em>
              {p.minLeft > 0 && !p.afterEnd && <small className="panel-min num">{T.shortLeft(formatDuration(p.minLeft))}</small>}
            </div>
          </>
        ) : (
          <p>{p.hasRunners ? T.nobody : T.noRunners}</p>
        )}
        {R.lastDam !== null && (
          <dl>
            <dt>{T.lastReading}</dt>
            <dd className="num">{formatKm(R.lastDam)} {fr.common.km}</dd>
            {R.lastReadingAt && <dd className="num panel-at">{p.lastBy ? T.enteredBy(p.lastBy, formatClock(R.lastReadingAt).slice(0, 5)) : formatClock(R.lastReadingAt)}</dd>}
          </dl>
        )}
      </div>

      {R.anomalies.length > 0 && (
        <button className="panel-alert" onClick={p.onHistory}>
          {[...new Set(R.anomalies.map((a) => T.anomaly[a.kind]))].join(' · ')}
        </button>
      )}

      {!p.locked && (
        <div className="panel-actions">
          {p.afterEnd && !first ? (
            <button className="btn btn-accent btn-big" onClick={() => p.onUpdate('final')}>{p.finalDone ? `${T.finalDone} ✓` : T.final}</button>
          ) : (
            <button className="btn btn-accent btn-big" disabled={!p.hasRunners} onClick={() => (p.planned && !first ? p.onSwitchPlanned(p.planned.id) : p.onSwitch())}>
              {first ? T.first : p.planned ? T.switchTo(p.planned.firstName) : T.switch}
            </button>
          )}
          {!first && !p.afterEnd && <button className="btn btn-solid btn-big" onClick={() => p.onUpdate('update')}>{T.update}</button>}
          {!first && p.afterEnd && <button className="btn btn-solid btn-big" onClick={p.onSwitch}>{T.switch}</button>}
          {!first && !p.afterEnd && (
            <button className="btn btn-ghost" onClick={p.onPlan}>{p.planned ? T.planChange(p.planned.firstName) : T.planButton}</button>
          )}
          {!first && !p.afterEnd && p.planned && <CallNext runner={p.planned} team={team} />}
          {!first && !p.afterEnd && p.planned && <button className="btn btn-ghost" onClick={p.onSwitch}>{T.switchOther}</button>}
          {!first && p.onPause && <button className="btn btn-ghost" onClick={p.onPause}>{R.paused ? T.resumeTeam : T.pauseTeam}</button>}
          {p.onHandover && <button className="btn btn-ghost" onClick={p.onHandover}>⇄ {T.duty.hand}</button>}
          <button className="btn btn-ghost" onClick={p.onHistory}>{T.history}</button>
        </div>
      )}
      {p.locked && <div className="panel-actions"><button className="btn btn-ghost" onClick={p.onHistory}>{T.history}</button></div>}
    </section>
  );
}

function History(p: {
  readings: EffectiveAction[]; runnerName: (id: Id) => string; pendingIds: Set<Id>; locked: boolean;
  anomalies: TeamRace['anomalies']; onEditDam: (a: EffectiveAction) => void; onEditRunner: (a: EffectiveAction) => void; onEditTime: (a: EffectiveAction) => void; onVoid: (a: EffectiveAction) => void;
}) {
  if (p.readings.length === 0) return <p className="sheet-text">{T.noReadings}</p>;
  const lastIndex = p.readings.length - 1;
  return (
    <ul className="history">
      {p.readings.map((a, i) => {
        if (a.kind === 'switch') {
          // Changement de coureur : le nom seulement. On peut corriger le coureur, l'heure, ou l'annuler.
          return (
            <li key={a.id} data-voided={a.voided}>
              <div className="history-main">
                <span className="num history-time">{formatClock(a.at)}</span>
                <strong>{T.switchedTo}</strong>
                <span>{p.runnerName(a.runnerId)}</span>
                <span className="history-tags">
                  {a.edited && <i>{T.edited}</i>}
                  {a.voided && <i>{T.voided}</i>}
                  {p.pendingIds.has(a.id) && <i>{T.waiting}</i>}
                </span>
              </div>
              {!a.voided && !p.locked && (
                <div className="history-actions">
                  <button className="btn btn-ghost btn-small" onClick={() => p.onEditRunner(a)}>{T.editRunner}</button>
                  <button className="btn btn-ghost btn-small" onClick={() => p.onEditTime(a)}>{T.editTime}</button>
                  <button className="btn btn-ghost btn-small" onClick={() => p.onVoid(a)}>{fr.common.cancel}</button>
                </div>
              )}
            </li>
          );
        }
        if (a.kind !== 'reading') return null;
        const flags = p.anomalies.filter((x) => x.actionId === a.id).map((x) => T.anomaly[x.kind]);
        return (
          <li key={a.id} data-voided={a.voided}>
            <div className="history-main">
              <span className="num history-time">{formatClock(a.at)}</span>
              <strong className="num">{formatKm(a.dam)} {fr.common.km}</strong>
              <span>{p.runnerName(a.runnerId)}</span>
              <span className="history-tags">
                {i === lastIndex && <i>{T.baseline}</i>}
                {a.reset && <i>{T.reset}</i>}
                {a.edited && <i>{T.edited}</i>}
                {a.voided && <i>{T.voided}</i>}
                {p.pendingIds.has(a.id) && <i>{T.waiting}</i>}
                {flags.map((f) => <i key={f} data-tone="bad">{f}</i>)}
              </span>
            </div>
            {!a.voided && !p.locked && (
              <div className="history-actions">
                <button className="btn btn-ghost btn-small" onClick={() => p.onEditDam(a)}>{T.editDam}</button>
                <button className="btn btn-ghost btn-small" onClick={() => p.onEditRunner(a)}>{T.editRunner}</button>
                <button className="btn btn-ghost btn-small" onClick={() => p.onEditTime(a)}>{T.editTime}</button>
                <button className="btn btn-ghost btn-small" onClick={() => p.onVoid(a)}>{fr.common.cancel}</button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Sous le nom du coureur : son temps couru, ce qui lui manque, depuis quand il récupère. */
function PickInfo({ hint, current }: { hint: PickHint; current: boolean }) {
  const P = T.pick;
  return (
    <span className="pick-info" data-state={hint.state}>
      {hint.suggested && <b className="pick-suggest">{P.suggested}</b>}
      <span>{hint.state === 'notRun' ? P.notRun : P.ran(formatMinutes(hint.runMs))}</span>
      {hint.state !== 'ok' && hint.minMs > hint.runMs && <span>{P.missing(formatMinutes(hint.minMs - hint.runMs))}</span>}
      {hint.state === 'ok' && <span>{P.ok}</span>}
      {!current && hint.restMs !== null && <span>{P.rest(formatMinutes(hint.restMs))}</span>}
    </span>
  );
}

/**
 * Prévenir le prochain coureur, par WhatsApp ou par appel. Le numéro est demandé au serveur à ce moment-là,
 * et seulement gardé en mémoire le temps que la carte est à l'écran.
 */
function CallNext({ runner, team }: { runner: Runner; team: Team }) {
  const [phone, setPhone] = useState<string | null | 'none'>(null);
  useEffect(() => {
    let alive = true;
    setPhone(null);
    fetch(`/api/referee/phone?runner=${encodeURIComponent(runner.id)}`, { cache: 'no-store' })
      .then(async (res) => (res.ok ? ((await res.json()) as { phone: string }).phone : 'none'))
      .catch(() => null)
      .then((v) => alive && setPhone(v));
    return () => { alive = false; };
  }, [runner.id]);
  if (phone === null || phone === 'none') return null;
  const links = phoneLinks(phone, T.call.message(runner.firstName, team.treadmill, team.name));
  if (!links) return null;
  return (
    <div className="call-next">
      <a className="btn btn-ghost" href={links.whatsapp} target="_blank" rel="noreferrer">{T.call.whatsapp(runner.firstName)}</a>
      <a className="btn btn-ghost" href={links.tel}>{T.call.phone}</a>
    </div>
  );
}
