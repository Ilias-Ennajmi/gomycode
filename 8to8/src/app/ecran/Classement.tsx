'use client';

import { useAnimatedNumber } from '@/client/useAnimatedNumber';
import { fr } from '@/core/fr';
import { formatDuration, formatKm } from '@/core/km';
import { formatClock } from '@/core/time';
import type { PublicSnapshot, SnapRunner, SnapTeam } from '@/core/snapshot';
import { Avatar } from '../Avatar';

const ROW = 126;

function Row({ team, index, runner, leaderDam, started, now, endAt }: {
  team: SnapTeam; index: number; runner?: SnapRunner; leaderDam: number; started: boolean; now: number; endAt: number;
}) {
  const dam = useAnimatedNumber(team.totalDam);
  const share = leaderDam > 0 ? Math.max(0, team.totalDam) / leaderDam : 0;
  const since = team.currentSince === null ? 0 : Math.max(0, Math.min(now, endAt) - team.currentSince);
  const gap = team.rank === 1 ? fr.screen.leader : team.gapDam === 0 ? fr.screen.tie : fr.screen.gap(formatKm(team.gapDam));

  return (
    <li
      className="lane" data-rank={team.rank} data-long={team.name.length > 18}
      style={{ transform: `translateY(${index * ROW}px)`, '--team': team.color, '--share': share } as React.CSSProperties}
    >
      <span className="lane-rank num">{team.rank}</span>
      <div className="lane-body">
        <div className="lane-bar" />
        <div className="lane-line">
          <h3 className="lane-name">{team.name}</h3>
          <p className="lane-km num">
            {formatKm(dam)}
            <small>{fr.common.km}</small>
          </p>
        </div>
        <div className="lane-sub">
          {runner ? (
            <span className="lane-runner">
              <Avatar photoId={runner.photoId} firstName={runner.firstName} lastName={runner.lastName} color={team.color} size={40} />
              <b>{runner.firstName} {runner.lastName}</b>
              {started && <span className="num">{team.paused ? fr.screen.teamPaused : formatDuration(since)}</span>}
            </span>
          ) : (
            <span className="lane-runner" />
          )}
          {started && leaderDam > 0 && <span className="lane-gap num">{gap}</span>}
        </div>
      </div>
    </li>
  );
}

/** Six couloirs. La barre de chaque équipe s'allonge avec sa distance ; les lignes glissent quand l'ordre change. */
export function Classement({ snapshot, now }: { snapshot: PublicSnapshot; now: number }) {
  const runners = new Map(snapshot.runners.map((r) => [r.id, r]));
  const leaderDam = Math.max(0, ...snapshot.teams.map((t) => t.totalDam));
  // L'ordre du DOM reste fixe (par identifiant) : seule la position change, donc le navigateur anime le glissement.
  const order = new Map(snapshot.teams.map((t, i) => [t.id, i]));
  const stable = [...snapshot.teams].sort((a, b) => a.id.localeCompare(b.id));

  return (
    <section className="board">
      <h2 className="board-title">
        {fr.screen.ranking}
        {snapshot.publishedAt !== null && snapshot.startedAt !== null && (
          <span className="board-stamp" key={snapshot.publishedAt}>
            <b>{fr.screen.updated}</b> {fr.screen.updatedAt(formatClock(snapshot.publishedAt).slice(0, 5))}
          </span>
        )}
      </h2>
      {stable.length === 0 ? (
        <p className="board-empty">{fr.screen.noTeams}</p>
      ) : (
        <ol className="lanes" style={{ height: stable.length * ROW }}>
          {stable.map((t) => (
            <Row
              key={t.id} team={t} index={order.get(t.id) ?? 0} leaderDam={leaderDam} now={now} endAt={snapshot.settings.endAt}
              runner={t.currentRunnerId ? runners.get(t.currentRunnerId) : undefined} started={snapshot.startedAt !== null}
            />
          ))}
        </ol>
      )}
    </section>
  );
}
