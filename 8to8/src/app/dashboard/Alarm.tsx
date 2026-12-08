'use client';

import { useEffect, useRef, useState } from 'react';
import type { AlarmItem } from '@/core/alarms';
import { fr } from '@/core/fr';

const A = fr.alarm;
const ON_KEY = 'e8_alarm_on';
const SEEN_KEY = 'e8_alarm_seen';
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
 * Alarme de l'organisateur. Une alerte nouvelle sonne et vibre, puis resonne chaque minute tant qu'on n'a pas touché « Vu ».
 * Les alertes déjà vues restent affichées, sans bruit, tant que leur cause dure.
 */
export function Alarm({ items }: { items: AlarmItem[] }) {
  const [on, setOn] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const ctx = useRef<AudioContext | null>(null);
  const lastRing = useRef(0);

  useEffect(() => {
    setOn(read(ON_KEY) === '1');
    setSeen(new Set(JSON.parse(read(SEEN_KEY) ?? '[]') as string[]));
  }, []);

  const fresh = items.filter((i) => !seen.has(i.key));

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
  const ack = () => {
    // On ne garde que les clés encore actives : la liste ne grossit pas pendant douze heures.
    const keys = new Set(items.map((i) => i.key));
    setSeen(keys);
    write(SEEN_KEY, JSON.stringify([...keys]));
  };

  return (
    <section className="alarm card" data-state={fresh.length > 0 ? 'ring' : items.length > 0 ? 'seen' : 'calm'} aria-live="polite">
      <div className="alarm-head">
        <button type="button" className={on ? 'b b-main' : 'b b-line'} aria-pressed={on} onClick={toggle}>{on ? `🔔 ${A.on}` : `🔕 ${A.off}`}</button>
        {items.length > 0 ? <strong>{A.title(items.length)}</strong> : <span className="muted">{A.none}</span>}
        {fresh.length > 0 && <button type="button" className="b b-danger" onClick={ack}>{A.ack}</button>}
      </div>
      {!on && <p className="muted alarm-note">{A.offNote}</p>}
      {items.length > 0 && (
        <ul>
          {items.map((i) => <li key={i.key} data-fresh={!seen.has(i.key) || undefined} data-kind={i.kind}>{i.text}</li>)}
        </ul>
      )}
    </section>
  );
}
