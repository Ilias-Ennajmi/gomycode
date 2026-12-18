'use client';

import { useEffect, useRef, useState } from 'react';
import { fr } from '@/core/fr';
import { formatKm } from '@/core/km';
import type { PublicSnapshot } from '@/core/snapshot';
import { freshMoments, type Moment } from '@/core/stats';
import { clock } from '@/client/clock';
import { Avatar, inkOn } from '../Avatar';

const M = fr.screen.m;
const MOMENT_MS = 6000;

function momentText(m: Moment, s: PublicSnapshot): { text: string; color?: string } | null {
  const team = (id?: string) => s.teams.find((t) => t.id === id);
  const a = team(m.teamId);
  switch (m.kind) {
    case 'overtake': {
      const b = team(m.otherTeamId);
      return a && b ? { text: M.overtake(a.name, b.name), color: a.color } : null;
    }
    case 'teamMilestone': return a ? { text: M.teamMilestone(a.name, Math.round((m.dam ?? 0) / 100)), color: a.color } : null;
    case 'eventMilestone': return { text: M.eventMilestone(Math.round((m.dam ?? 0) / 100)) };
    case 'hour': return { text: M.hour(m.hour ?? 0) };
    case 'finalHour': return { text: M.finalHour };
    case 'hourWin': return a ? { text: M.hourWin(a.name, m.hour ?? 0, formatKm(m.dam ?? 0)), color: a.color } : null;
  }
}

/** Temps forts : un à la fois, six secondes chacun. Rien de ce qui précède l'ouverture de la page n'est rejoué. */
export function Moments({ snapshot }: { snapshot: PublicSnapshot }) {
  const seen = useRef<Set<string> | null>(null);
  const [queue, setQueue] = useState<Moment[]>([]);

  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(snapshot.moments.map((m) => m.id));
      return;
    }
    // Seulement ce qui vient d'arriver : une saisie tardive ou une correction ne rejouent pas le passé.
    const fresh = freshMoments(snapshot.moments, seen.current, clock.now());
    if (fresh.length > 0) setQueue((q) => [...q, ...fresh].slice(-5));
  }, [snapshot.moments]);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), MOMENT_MS);
    return () => clearTimeout(t);
  }, [current]);

  const shown = current ? momentText(current, snapshot) : null;
  if (!current || !shown) return null;
  return (
    <div className="moment" key={current.id} data-kind={current.kind} style={{ '--team': shown.color ?? 'var(--volt)', '--team-ink': shown.color ? inkOn(shown.color) : '#00003c' } as React.CSSProperties} role="status">
      <p>{shown.text}</p>
    </div>
  );
}

const ARRIVAL_MS = 5000;

/** Carte d'arrivée : quand un coureur monte sur le tapis, sa photo, son nom et son compteur, cinq secondes. */
export function Arrivals({ snapshot }: { snapshot: PublicSnapshot }) {
  const prev = useRef<Map<string, string | null> | null>(null);
  const [queue, setQueue] = useState<{ key: string; teamId: string; runnerId: string }[]>([]);

  useEffect(() => {
    const now = new Map(snapshot.teams.map((t) => [t.id, t.currentRunnerId]));
    const before = prev.current;
    prev.current = now;
    if (before === null || snapshot.startedAt === null) return;
    const fresh = snapshot.teams
      // Un relais qui vient d'être saisi, pas une correction d'il y a une heure.
      .filter((t) => t.currentRunnerId && before.get(t.id) !== t.currentRunnerId && t.lastReadingAt !== null && clock.now() - t.lastReadingAt < 90_000)
      .map((t) => ({ key: `${t.id}-${t.lastReadingAt}`, teamId: t.id, runnerId: t.currentRunnerId as string }));
    if (fresh.length > 0) setQueue((q) => [...q, ...fresh].slice(-6));
  }, [snapshot.teams, snapshot.startedAt]);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), ARRIVAL_MS);
    return () => clearTimeout(t);
  }, [current]);

  const team = snapshot.teams.find((t) => t.id === current?.teamId);
  const runner = snapshot.runners.find((r) => r.id === current?.runnerId);
  if (!current || !team || !runner) return null;
  return (
    <div className="arrival" key={current.key} style={{ '--team': team.color } as React.CSSProperties} role="status">
      <Avatar photoId={runner.photoId} firstName={runner.firstName} lastName={runner.lastName} color={team.color} size={132} />
      <div>
        <span>{fr.screen.w.arriving} · {team.name}</span>
        <b>{runner.firstName} {runner.lastName}</b>
        <em className="num">{formatKm(runner.dam)} {fr.common.km}</em>
      </div>
    </div>
  );
}

export function Banner({ snapshot, now }: { snapshot: PublicSnapshot; now: number }) {
  const b = snapshot.settings.screen.banner;
  if (!b || b.until <= now) return null;
  return <div className="banner" role="status"><p>{b.text}</p></div>;
}

/** Les dix dernières secondes, en plein écran. */
export function FinalCountdown({ snapshot, now }: { snapshot: PublicSnapshot; now: number }) {
  const left = snapshot.settings.endAt - now;
  if (snapshot.startedAt === null || left <= 0 || left > 10_000) return null;
  const n = Math.ceil(left / 1000);
  return <div className="final" aria-hidden><span key={n} className="num">{n}</span></div>;
}

/** Média demandé en plein écran par la régie : image, logo ou vidéo (muette, en boucle). */
export function FullMedia({ snapshot }: { snapshot: PublicSnapshot }) {
  const f = snapshot.settings.screen.forced;
  if (f?.kind !== 'media') return null;
  const m = snapshot.media.find((x) => x.id === f.id);
  if (!m) return null;
  return (
    <div className="fullmedia" data-kind={m.kind}>
      {m.kind === 'video' ? <video src={m.url} autoPlay muted loop playsInline /> : <img src={`/img/${m.imageId}`} alt={m.title} />}
    </div>
  );
}

const STEP_MS = 4000;

function confetti(canvas: HTMLCanvasElement, colors: string[]) {
  const ctx = canvas.getContext('2d');
  if (!ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const bits = Array.from({ length: 220 }, () => ({
    x: 960 + (Math.random() - 0.5) * 300, y: 420, vx: (Math.random() - 0.5) * 26, vy: -Math.random() * 26 - 6,
    w: 10 + Math.random() * 14, h: 6 + Math.random() * 10, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[Math.floor(Math.random() * colors.length)],
  }));
  let raf = 0;
  const t0 = performance.now();
  const frame = (t: number) => {
    ctx.clearRect(0, 0, 1920, 1080);
    for (const b of bits) {
      b.vy += 0.5;
      b.vx *= 0.992;
      b.x += b.vx;
      b.y += b.vy;
      b.r += b.vr;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.r);
      ctx.fillStyle = b.c;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.restore();
    }
    if (t - t0 < 7000) raf = requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, 1920, 1080);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

/** Logo de l'équipe, ou son initiale sur sa couleur quand il n'y en a pas. */
function TeamLogo({ t, className }: { t: PublicSnapshot['teams'][number]; className: string }) {
  return t.logoId
    ? <img className={className} src={`/img/${t.logoId}`} alt="" />
    : <span className={`${className} logo-none`} style={{ background: t.color }}>{t.name.slice(0, 1)}</span>;
}

/** Après le vainqueur, le podium reste douze secondes, puis laisse place au classement final. */
const FINAL_AFTER_MS = 3 * STEP_MS + 12_000;

/**
 * Podium : troisième, deuxième, puis le vainqueur, à quatre secondes d'intervalle, chacun avec son logo.
 * Ensuite le classement final : le vainqueur à gauche, toutes les équipes à droite avec l'écart au premier.
 */
export function Podium({ snapshot, now }: { snapshot: PublicSnapshot; now: number }) {
  const at = snapshot.settings.screen.podiumAt;
  const canvas = useRef<HTMLCanvasElement>(null);
  const step = at === null ? -1 : Math.min(3, Math.floor((now - at) / STEP_MS) + 1);
  const final = at !== null && now - at >= FINAL_AFTER_MS;
  const top = snapshot.teams.slice(0, 3);
  const winner = top[0];

  useEffect(() => {
    if (step < 3 || final || !canvas.current || !winner) return;
    return confetti(canvas.current, [winner.color, '#ffe600', '#ffffff']);
  }, [step, final, winner?.id, winner?.color, winner]);

  if (at === null || top.length === 0) return null;
  if (final) {
    return (
      <div className="podium podium-final">
        <section className="final-winner" style={{ '--team': winner.color } as React.CSSProperties}>
          <span className="final-tag">{fr.screen.winner}</span>
          <TeamLogo t={winner} className="final-logo" />
          <b>{winner.name}</b>
          <span className="num">{formatKm(winner.totalDam)} km</span>
        </section>
        <section className="final-list">
          <h2>{fr.screen.finalRanking}</h2>
          {snapshot.teams.map((t) => (
            <div key={t.id} className="final-row" data-first={t.id === winner.id || undefined}>
              <i className="num">{t.rank}</i>
              <TeamLogo t={t} className="final-row-logo" />
              <b>{t.name}</b>
              <span className="num">{formatKm(t.totalDam)} km</span>
              <em className="num">{t.id === winner.id ? '' : `−${formatKm(winner.totalDam - t.totalDam)}`}</em>
            </div>
          ))}
        </section>
      </div>
    );
  }
  // Ordre visuel : deuxième à gauche, vainqueur au centre, troisième à droite.
  const slots = [top[1], top[0], top[2]];
  const revealAt = [2, 3, 1];
  return (
    <div className="podium">
      <h2>{fr.screen.podium}</h2>
      <div className="podium-steps">
        {slots.map((t, i) => t && (
          <div key={t.id} className="podium-step" data-place={i === 1 ? 1 : i === 0 ? 2 : 3} data-shown={step >= revealAt[i]}>
            <TeamLogo t={t} className="podium-logo" />
            <b>{t.name}</b>
            <span className="num">{formatKm(t.totalDam)} km</span>
            <div className="podium-block"><i className="num">{t.rank}</i></div>
          </div>
        ))}
      </div>
      <canvas ref={canvas} width={1920} height={1080} />
    </div>
  );
}
