'use client';

import { useState } from 'react';
import { useNow, usePoll } from '@/client/usePoll';
import { fr } from '@/core/fr';
import { formatDuration, formatKm } from '@/core/km';
import type { PublicSnapshot } from '@/core/snapshot';
import { Avatar } from '../Avatar';
import './suivi.css';

const S = fr.suivi;

/** Le classement sur un téléphone : le chrono, les équipes, et les coureurs de l'équipe qu'on touche. */
export function Suivi() {
  const { data, stale } = usePoll<PublicSnapshot>('/api/state', 10_000, 6);
  const now = useNow(1000);
  const [open, setOpen] = useState<string | null>(null);

  if (!data) return <main className="suivi suivi-wait">{S.loading}</main>;
  const { startAt, endAt } = data.settings;
  const before = data.startedAt === null;
  const over = data.status === 'finished' || now >= endAt;
  const label = over ? fr.screen.finished : data.globalPaused ? fr.screen.paused : before ? fr.screen.startsIn : fr.screen.remaining;
  const ms = Math.max(0, (before ? startAt : endAt) - now);
  const leader = Math.max(1, ...data.teams.map((t) => t.totalDam));
  // Course finie, podium pas encore lancé : même attente que sur l'écran, le classement final se découvre au podium.
  const awaiting = !before && over && data.settings.screen.podiumAt === null;

  return (
    <main className="suivi">
      <header className="suivi-head">
        <img src={data.settings.brand.asicsId ? `/img/${data.settings.brand.asicsId}` : '/brand/asics-white.png'} alt="ASICS" />
        <strong>8 <em>to</em> 8</strong>
        <img src={data.settings.brand.planetId ? `/img/${data.settings.brand.planetId}` : '/brand/planet-sport-white.png'} alt="Planet Sport" />
      </header>

      <section className="suivi-clock" data-paused={data.globalPaused}>
        <span>{label}</span>
        <strong className="num">{formatDuration(ms)}</strong>
      </section>

      {stale && <p className="suivi-stale" role="status">{S.stale}</p>}
      {awaiting ? (
        <section className="suivi-await" role="status">
          <h1>{fr.screen.raceOver}</h1>
          <p>{fr.screen.resultsSoon}<i /><i /><i /></p>
          <small>{fr.screen.thanks}</small>
        </section>
      ) : (<>
      <h1>{S.title}</h1>
      {data.teams.length === 0 ? <p className="suivi-note">{fr.screen.noTeams}</p> : <p className="suivi-note">{S.tap}</p>}

      <ol className="suivi-list">
        {data.teams.map((t) => {
          const isOpen = open === t.id;
          const members = data.runners.filter((r) => r.teamId === t.id).sort((a, b) => b.dam - a.dam);
          const current = data.runners.find((r) => r.id === t.currentRunnerId);
          return (
            <li key={t.id} style={{ '--team': t.color, '--share': Math.max(0, t.totalDam) / leader } as React.CSSProperties}>
              <button className="suivi-team" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : t.id)}>
                <span className="suivi-rank num">{t.rank}</span>
                <span className="suivi-name">
                  <b>{t.name}</b>
                  <small>{current ? `${current.firstName} ${S.onTreadmill}` : ' '}</small>
                </span>
                <span className="suivi-km num">{formatKm(t.totalDam)}<small> km</small></span>
                <i className="suivi-bar" aria-hidden />
              </button>
              {isOpen && (
                <ul className="suivi-runners">
                  {members.length === 0 && <li className="suivi-note">{S.noRunners}</li>}
                  {members.map((r) => (
                    <li key={r.id} data-on={r.id === t.currentRunnerId}>
                      <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={t.color} size={40} />
                      <span><b>{r.firstName} {r.lastName}</b><small className="num">{formatDuration(r.runMs)}</small></span>
                      <strong className="num">{formatKm(r.dam)} km</strong>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      </>)}
    </main>
  );
}
