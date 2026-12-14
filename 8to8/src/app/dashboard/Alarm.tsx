'use client';

import { useEffect, useRef, useState } from 'react';
import { KIND_ORDER, LOUD_KINDS, type AlarmItem } from '@/core/alarms';
import { fr } from '@/core/fr';

const A = fr.alarm;
const ON_KEY = 'e8_alarm_on';
const SEEN_KEY = 'e8_alarm_seen';
const HIDDEN_KEY = 'e8_alarm_hidden';
const REPEAT_MS = 60_000;

const read = (k: string): string | null => {
  try { return localStorage.getItem(k); } catch { return null; }
};
const write = (k: string, v: string) => {
  try { localStorage.setItem(k, v); } catch { /* sans stockage, l'alarme vaut pour la session */ }
};

/** Bip grave puis aigu, et vibration. L'AudioContext est créé au toucher qui active l'alarme. */
function sound(ctx: AudioContext | null): void {
  navigator.vibrate?.([300, 150, 300, 150, 600]);
  if (!ctx) return;
  void ctx.resume().catch(() => {});
  for (const [i, f] of [660, 990, 660, 990].entries()) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22);
    g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + i * 0.22 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.2);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + i * 0.22);
    o.stop(ctx.currentTime + i * 0.22 + 0.21);
  }
}

/**
 * Alarme de l'organisateur, regroupée par type. Seul l'urgent sonne (tapis muet, chiffre douteux, minimum perdu,
 * relais trop court), puis resonne chaque minute tant qu'on n'a pas touché « Vu ». Chaque alerte ou groupe peut
 * être masqué : il revient si sa cause change. La liste est repliée par défaut pour les alertes sans son.
 */
export function Alarm({ items }: { items: AlarmItem[] }) {
  const [on, setOn] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const ctx = useRef<AudioContext | null>(null);
  const lastRing = useRef(0);

  useEffect(() => {
    setOn(read(ON_KEY) === '1');
    setSeen(new Set(JSON.parse(read(SEEN_KEY) ?? '[]') as string[]));
    setHidden(new Set(JSON.parse(read(HIDDEN_KEY) ?? '[]') as string[]));
  }, []);

  const shown = items.filter((i) => !hidden.has(i.key));
  const loud = shown.filter((i) => LOUD_KINDS.has(i.kind));
  const fresh = loud.filter((i) => !seen.has(i.key));

  useEffect(() => {
    if (!on || fresh.length === 0) return;
    const tick = () => {
      if (Date.now() - lastRing.current < REPEAT_MS - 1000) return;
      lastRing.current = Date.now();
      sound(ctx.current);
    };
    tick();
    const t = setInterval(tick, REPEAT_MS);
    return () => clearInterval(t);
  }, [on, fresh.length]);

  // Écran allumé tant que l'alarme est active : un téléphone en veille ne sonne pas.
  useEffect(() => {
    if (!on) return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const ask = () => { if (document.visibilityState === 'visible') nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {}); };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { document.removeEventListener('visibilitychange', ask); void lock?.release().catch(() => {}); };
  }, [on]);

  const toggle = () => {
    const next = !on;
    setOn(next);
    write(ON_KEY, next ? '1' : '0');
    if (next) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx && !ctx.current) ctx.current = new Ctx();
      sound(ctx.current);
      lastRing.current = Date.now();
    }
  };
  // On ne garde que les clés encore actives : les listes ne grossissent pas pendant douze heures.
  const live = new Set(items.map((i) => i.key));
  const ack = () => {
    setSeen(live);
    write(SEEN_KEY, JSON.stringify([...live]));
  };
  const hide = (keys: string[]) => {
    const next = new Set([...hidden].filter((k) => live.has(k)));
    for (const k of keys) next.add(k);
    setHidden(next);
    write(HIDDEN_KEY, JSON.stringify([...next]));
  };
  const unhide = () => {
    setHidden(new Set());
    write(HIDDEN_KEY, '[]');
  };
  const hiddenCount = items.length - shown.length;

  const groups = KIND_ORDER.map((kind) => ({ kind, list: shown.filter((i) => i.kind === kind) })).filter((g) => g.list.length > 0);

  return (
    <section className="alarm card" data-state={fresh.length > 0 ? 'ring' : shown.length > 0 ? 'seen' : 'calm'} aria-live="polite">
      <div className="alarm-head">
        <button type="button" className={on ? 'b b-main' : 'b b-line'} aria-pressed={on} onClick={toggle}>{on ? `🔔 ${A.on}` : `🔕 ${A.off}`}</button>
        {shown.length > 0 ? (
          <strong>{A.title(shown.length)}{loud.length > 0 && <span className="alarm-urgent"> · {A.urgent(loud.length)}</span>}</strong>
        ) : (
          <span className="muted">{A.none}</span>
        )}
        {fresh.length > 0 && <button type="button" className="b b-danger" onClick={ack}>{A.ack}</button>}
        {hiddenCount > 0 && (
          <button type="button" className="b b-text alarm-unhide" onClick={unhide} title={A.hideNote}>{A.hidden(hiddenCount)} · {A.showHidden}</button>
        )}
      </div>
      {!on && <p className="muted alarm-note">{A.offNote}</p>}
      {groups.length > 0 && (
        <div className="alarm-groups">
          {groups.map(({ kind, list }) => {
            const isLoud = LOUD_KINDS.has(kind);
            const byTeam = new Map<string, AlarmItem[]>();
            for (const i of list) byTeam.set(i.teamId, [...(byTeam.get(i.teamId) ?? []), i]);
            return (
              <details key={kind} className="alarm-group" data-kind={kind} data-loud={isLoud || undefined} open={isLoud && list.length <= 4}>
                <summary>
                  <span className="alarm-group-name">{A.groups[kind]}</span>
                  <span className="alarm-count num">{list.length}</span>
                  {!isLoud && <span className="muted alarm-silent">{A.silent}</span>}
                </summary>
                <ul>
                  {list[0].who !== undefined && !isLoud
                    ? [...byTeam.values()].map((g) => (
                        // Sans son : une ligne par équipe, les noms à la suite.
                        <li key={g[0].teamId}>
                          <span>{g[0].text.split(' : ')[0]} : {g.map((i) => i.who).join(', ')}</span>
                          <button type="button" className="alarm-x" aria-label={A.hideOne} title={A.hideOne} onClick={() => hide(g.map((i) => i.key))}>✕</button>
                        </li>
                      ))
                    : list.map((i) => (
                        <li key={i.key} data-fresh={(isLoud && !seen.has(i.key)) || undefined}>
                          <span>{i.text}</span>
                          <button type="button" className="alarm-x" aria-label={A.hideOne} title={A.hideOne} onClick={() => hide([i.key])}>✕</button>
                        </li>
                      ))}
                </ul>
                <button type="button" className="b b-text alarm-hide-all" onClick={() => hide(list.map((i) => i.key))}>{A.hide} ({list.length})</button>
              </details>
            );
          })}
        </div>
      )}
    </section>
  );
}
