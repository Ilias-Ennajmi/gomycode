'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clock, isCachedResponse } from '@/client/clock';
import { createQueue, type Queue, type SendResult } from '@/client/queue';
import { useNow } from '@/client/usePoll';
import { fr } from '@/core/fr';
import { checkReading } from '@/core/guards';
import { formatDuration, formatKm, parseKm } from '@/core/km';
import { computeRace, type EffectiveAction, type TeamRace } from '@/core/race';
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

type Purpose = 'switch' | 'first' | 'update' | 'final' | 'reset';
type Sheet =
  | null
  | { step: 'runner'; teamId: Id; purpose: 'switch' | 'first' }
  | { step: 'keypad'; teamId: Id; runnerId: Id; purpose: Purpose }
  | { step: 'confirm'; teamId: Id; runnerId: Id; purpose: Purpose; dam: number; check: 'lower' | 'speed' | 'jump' }
  | { step: 'before'; teamId: Id; runnerId: Id; dam: number }
  | { step: 'history'; teamId: Id }
  | { step: 'editDam'; teamId: Id; target: Id; current: number }
  | { step: 'editRunner'; teamId: Id; target: Id }
  | { step: 'editTime'; teamId: Id; target: Id; current: number }
  | { step: 'plan'; teamId: Id }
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
  const [data, setData] = useState<RaceData | null>(null);
  const [pending, setPending] = useState<NewAction[]>([]);
  const [sent, setSent] = useState<NewAction[]>([]);
  const [link, setLink] = useState<'online' | 'offline' | 'auth' | 'rejected' | 'locked'>('online');
  const [badId, setBadId] = useState<Id | null>(null);
  const [wiped, setWiped] = useState(0);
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
    const cached = readJson<RaceData>(DATA_KEY);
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
      const res = await fetch('/api/referee', {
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
      const res = await fetch('/api/referee', { cache: 'no-store' });
      if (res.status === 401) {
        setLink('auth');
        return false;
      }
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as RaceData & { serverNow: number };
      clock.sync(body.serverNow, sentAt, Date.now());
      if (!alive) return false;
      // La course a été vidée depuis la dernière fois : ce que la tablette gardait appartient à l'ancienne.
      const now = body.settings.epoch ?? 0;
      if (epoch.current !== null && epoch.current !== now) {
        const lost = q.pending().length;
        q.clear();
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
        if (state === 'offline') {
          setLink('offline');
        } else {
          const sentAt = Date.now();
          const res = await fetch(version.current === null ? '/api/state?v=0' : `/api/state?v=${version.current}`, { cache: 'no-store' });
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

  const act = useCallback((p: ActionPayload): Id => {
    const a = { ...p, id: uid(), at: clock.now(), device: device.current } as NewAction;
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

  return { data, pending, sent, link, badId, wiped, clearWiped: () => setWiped(0), act, dropRefused };
}

export function Referee({ logout }: { logout: () => Promise<void> }) {
  const { data, pending, sent, link, badId, wiped, clearWiped, act, dropRefused } = useRefereeData();
  const now = useNow(1000);
  const [selected, setSelected] = useState<Id | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [undo, setUndo] = useState<{ id: Id; until: number } | null>(null);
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
      .map((a, i) => ({ ...a, seq: 1e12 + i, receivedAt: a.at, actor: 'referee' }) as Action);
    return computeRace(data.settings, data.teams, [...data.actions, ...local], now);
  }, [data, pending, sent, now]);

  if (!data || !race) return <main className="ref ref-empty">{T.loading}</main>;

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
    return a.kind === 'reading' ? `(${t}, ${formatKm(a.dam)} ${fr.common.km}, ${formatClock(a.at)})` : `(${formatClock(a.at)})`;
  };
  /** Dernier relevé valable d'une équipe : celui qu'il faut corriger quand le nouveau chiffre paraît trop bas. */
  const lastReading = (teamId: Id) => [...race.effective].reverse().find((a) => a.kind === 'reading' && a.teamId === teamId && !a.voided);

  const record = (p: ActionPayload) => {
    const id = act(p);
    if (p.kind === 'reading' && next[p.teamId] === p.runnerId) plan(p.teamId, null);
    setUndo({ id, until: Date.now() + UNDO_MS });
    setSheet(null);
  };

  const submitDam = (s: Extract<Sheet, { step: 'keypad' }>, dam: number) => {
    const prev = race.teams[s.teamId];
    if (s.purpose === 'reset') return setSheet({ step: 'before', teamId: s.teamId, runnerId: s.runnerId, dam });
    const check = checkReading(prev, dam, clock.now(), data.settings);
    if (check !== 'ok') return setSheet({ step: 'confirm', teamId: s.teamId, runnerId: s.runnerId, purpose: s.purpose, dam, check });
    record({ kind: 'reading', teamId: s.teamId, runnerId: s.runnerId, dam });
  };

  const ask = (title: string, text: string, yes: string, onYes: () => void, danger = false) =>
    setSheet({ step: 'ask', title, text, yes, danger, onYes: () => { onYes(); setSheet(null); } });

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
        <div className="ref-top-actions">
          {data.settings.rehearsal && <span className="chip chip-warn">{fr.common.rehearsal}</span>}
          {!locked && race.status === 'before' && (
            <button
              className="btn btn-accent" disabled={noBaseline.length > 0 || teams.length === 0}
              onClick={() => ask(T.startAsk, T.startText, T.start, () => act({ kind: 'start' }))}
            >
              {T.start}
            </button>
          )}
          {!locked && race.status === 'running' && (
            <button className="btn btn-ghost" onClick={() => ask(T.pauseAllAsk, T.pauseAllText, T.pauseAll, () => act({ kind: 'pause' }), true)}>
              {T.pauseAll}
            </button>
          )}
          {!locked && race.globalPaused && (
            <button className="btn btn-accent" onClick={() => act({ kind: 'resume' })}>{T.resumeAll}</button>
          )}
          {locked && (
            <button className="btn btn-ghost" onClick={() => ask(T.unlockAsk, T.unlockText, T.unlock, () => act({ kind: 'unlock' }))}>
              {T.unlock}
            </button>
          )}
          <span className="ref-link" data-state={link === 'online' && pending.length === 0 ? 'ok' : link === 'online' ? 'busy' : 'bad'}>
            <i aria-hidden />
            {pending.length > 0 ? T.pending(pending.length) : link === 'online' ? T.online : ''}
          </span>
          <form action={logout}><button className="btn-link">{fr.common.logout}</button></form>
        </div>
      </header>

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
        <p className="ref-banner" data-tone="info">{T.startMissing} {noBaseline.map((t) => t.name).join(', ')}</p>
      )}
      {afterEnd && !locked && (
        <p className="ref-banner" data-tone="info">
          {T.finalIntro}{' '}
          <button
            className="btn btn-accent btn-small"
            onClick={() => {
              const missing = teams.filter((t) => !finalDone(t)).map((t) => t.name);
              ask(T.lockAsk, missing.length ? `${T.lockMissing} ${missing.join(', ')}. ${T.lockText}` : T.lockText, T.lock, () => act({ kind: 'lock' }), missing.length > 0);
            }}
          >
            {T.lock}
          </button>
        </p>
      )}

      {teams.length === 0 ? (
        <p className="ref-empty">{T.noTeams}</p>
      ) : (
        <div className="ref-body">
          <nav className="ref-tabs" aria-label={fr.common.team}>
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
                  {!afterEnd && R.anomalies.length > 0 && <span className="ref-tab-flag" data-done="false">!</span>}
                </button>
              );
            })}
          </nav>

          {team && (
            <TeamPanel
              team={team} R={race.teams[team.id]} current={runner(race.teams[team.id].currentRunnerId)}
              stint={stintMs(race.teams[team.id], race.startedAt, now, data.settings.endAt)}
              hasRunners={runnersOf(team.id).length > 0} locked={locked} afterEnd={afterEnd} finalDone={finalDone(team)}
              onSwitch={() => setSheet({ step: 'runner', teamId: team.id, purpose: race.teams[team.id].lastDam === null ? 'first' : 'switch' })}
              onUpdate={(purpose) => {
                const cur = race.teams[team.id].currentRunnerId;
                if (cur) setSheet({ step: 'keypad', teamId: team.id, runnerId: cur, purpose });
              }}
              onPause={() => act({ kind: race.teams[team.id].paused ? 'resume' : 'pause', teamId: team.id })}
              onHistory={() => setSheet({ step: 'history', teamId: team.id })}
              planned={next[team.id] !== race.teams[team.id].currentRunnerId ? runnersOf(team.id).find((r) => r.id === next[team.id]) : undefined}
              onPlan={() => setSheet({ step: 'plan', teamId: team.id })}
              onSwitchPlanned={(runnerId) => setSheet({ step: 'keypad', teamId: team.id, runnerId, purpose: 'switch' })}
            />
          )}
        </div>
      )}

      {undo && undo.until > Date.now() && !locked && (
        <div className="ref-undo" role="status">
          <span>{T.saved}</span>
          <button className="btn btn-ghost btn-small" onClick={() => { act({ kind: 'void', target: undo.id }); setUndo(null); }}>{T.undo}</button>
        </div>
      )}

      {sheet && (
        <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && setSheet(null)}>
          <section className="sheet" role="dialog" aria-modal>
            {sheet.step === 'runner' && (
              <>
                <SheetHead title={sheet.purpose === 'first' ? T.whoFirst : T.whoNext} onClose={() => setSheet(null)} />
                <div className="runner-grid">
                  {runnersOf(sheet.teamId).map((r) => {
                    const isCurrent = r.id === race.teams[sheet.teamId].currentRunnerId;
                    return (
                      <button key={r.id} className="runner-pick" disabled={isCurrent} onClick={() => setSheet({ step: 'keypad', teamId: sheet.teamId, runnerId: r.id, purpose: sheet.purpose })}>
                        <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={teamColor(teams, sheet.teamId)} size={72} />
                        <strong>{r.firstName}</strong>
                        <span>{r.lastName}</span>
                        {r.bib && <em className="num">{r.bib}</em>}
                        {isCurrent && <small>{T.onTreadmill}</small>}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {sheet.step === 'keypad' && (
              <>
                <SheetHead
                  title={sheet.purpose === 'final' ? T.typeFinal : sheet.purpose === 'reset' ? T.typeAfterReset : T.typeDisplay}
                  sub={`${teams.find((t) => t.id === sheet.teamId)?.name} · ${name(runner(sheet.runnerId))}`}
                  onClose={() => setSheet(null)}
                />
                <Keypad
                  hint={race.teams[sheet.teamId].lastDam === null ? null : `${T.lastReading} : ${formatKm(race.teams[sheet.teamId].lastDam as number)} ${fr.common.km}`}
                  onSubmit={(dam) => submitDam(sheet, dam)}
                />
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
                  <button className={sheet.check === 'lower' ? 'btn btn-accent' : 'btn btn-ghost'} onClick={() => setSheet({ step: 'keypad', teamId: sheet.teamId, runnerId: sheet.runnerId, purpose: sheet.purpose })}>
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
                    <button className="btn btn-accent" onClick={() => record({ kind: 'reading', teamId: sheet.teamId, runnerId: sheet.runnerId, dam: sheet.dam })}>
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
                  readings={race.effective.filter((a) => a.kind === 'reading' && a.teamId === sheet.teamId).reverse()}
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
                    const isCurrent = r.id === race.teams[sheet.teamId].currentRunnerId;
                    return (
                      <button key={r.id} className="runner-pick" disabled={isCurrent} onClick={() => { plan(sheet.teamId, r.id); setSheet(null); }}>
                        <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={teamColor(teams, sheet.teamId)} size={72} />
                        <strong>{r.firstName}</strong>
                        <span>{r.lastName}</span>
                        {isCurrent && <small>{T.onTreadmill}</small>}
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

function TeamPanel(p: {
  team: Team; R: TeamRace; current?: Runner; stint: number; hasRunners: boolean; locked: boolean; afterEnd: boolean; finalDone: boolean;
  onSwitch: () => void; onUpdate: (purpose: 'update' | 'final') => void; onPause: () => void; onHistory: () => void;
  planned?: Runner; onPlan: () => void; onSwitchPlanned: (runnerId: Id) => void;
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
            </div>
          </>
        ) : (
          <p>{p.hasRunners ? T.nobody : T.noRunners}</p>
        )}
        {R.lastDam !== null && (
          <dl>
            <dt>{T.lastReading}</dt>
            <dd className="num">{formatKm(R.lastDam)} {fr.common.km}</dd>
            {R.lastReadingAt && <dd className="num panel-at">{formatClock(R.lastReadingAt)}</dd>}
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
          {!first && !p.afterEnd && p.planned && <button className="btn btn-ghost" onClick={p.onSwitch}>{T.switchOther}</button>}
          {!first && <button className="btn btn-ghost" onClick={p.onPause}>{R.paused ? T.resumeTeam : T.pauseTeam}</button>}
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
