import { fr } from '@/core/fr';
import { formatDuration, formatKm } from '@/core/km';
import { formatClock } from '@/core/time';
import type { DashboardData } from './data';

const W = 1200;
const LANE = 44;
const LEFT = 190;

/** Une ligne par équipe, un bloc par relais. Le nom du coureur apparaît au survol et dans le bloc s'il y tient. */
export function Timeline({ d }: { d: DashboardData }) {
  const from = d.race.startedAt ?? d.data.settings.startAt;
  const to = d.race.endAt;
  const x = (t: number) => LEFT + ((Math.min(Math.max(t, from), to) - from) / Math.max(1, to - from)) * (W - LEFT - 12);
  const hours = Math.round((to - from) / 3_600_000);
  const end = Math.min(d.now, to);
  const H = d.teams.length * LANE + 34;

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={fr.dash.timeline}>
        {Array.from({ length: hours + 1 }, (_, i) => (
          <g key={i}>
            <line x1={x(from + i * 3_600_000)} x2={x(from + i * 3_600_000)} y1={0} y2={H - 28} className="chart-grid" />
            <text x={x(from + i * 3_600_000)} y={H - 8} textAnchor="middle" className="chart-axis">{i} h</text>
          </g>
        ))}
        {d.teams.map((t, row) => {
          const order = [...new Set(t.race.stints.map((s) => s.runnerId))];
          return (
            <g key={t.teamId} transform={`translate(0 ${row * LANE})`}>
              <text x={LEFT - 12} y={LANE / 2 + 5} textAnchor="end" className="chart-label">{t.team.name}</text>
              {t.race.stints.map((s, i) => {
                const x1 = x(s.startAt);
                const w = Math.max(0, x(s.endAt ?? end) - x1 - 2);
                const r = d.runnerById.get(s.runnerId);
                const name = r ? `${r.firstName} ${r.lastName}` : '—';
                // Chaque coureur garde la même teinte dans son équipe, du plus soutenu au plus clair.
                const k = order.indexOf(s.runnerId) / Math.max(1, order.length - 1);
                return (
                  <g key={i}>
                    <rect x={x1} y={6} width={w} height={LANE - 12} rx={4} fill={t.team.color} opacity={1 - k * 0.6}>
                      <title>{`${name} · ${formatClock(s.startAt).slice(0, 5)} → ${formatClock(s.endAt ?? end).slice(0, 5)} · ${formatKm(s.dam)} km · ${formatDuration(s.runMs)}`}</title>
                    </rect>
                    {w > 70 && r && <text x={x1 + 8} y={LANE / 2 + 5} className="chart-inblock" pointerEvents="none">{r.firstName}</text>}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
