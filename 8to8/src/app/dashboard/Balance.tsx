import { fr } from '@/core/fr';
import { formatDuration, formatKm } from '@/core/km';
import type { DashboardData } from './data';

const D = fr.dash;
const hm = (ms: number) => formatDuration(ms).replace(/:\d\d$/, '');

/** Pour chaque équipe : le temps couru par chaque coureur face à son minimum, et les alertes. */
export function Balance({ d }: { d: DashboardData }) {
  return (
    <div className="balance">
      {d.teams.map((t) => {
        const row = d.balance.find((b) => b.teamId === t.teamId);
        const members = d.stats
          .filter((s) => s.teamId === t.teamId && (s.stints > 0 || !d.runnerById.get(s.runnerId)?.archived))
          .sort((a, b) => (d.runnerById.get(a.runnerId)?.sort ?? 0) - (d.runnerById.get(b.runnerId)?.sort ?? 0));
        const flags = d.flags.filter((f) => f.teamId === t.teamId);
        const minMs = row?.minMs ?? 0;
        const scale = Math.max(minMs * 1.6, ...members.map((s) => s.runMs), 1);
        return (
          <section key={t.teamId} className="card balance-team" style={{ '--team': t.team.color } as React.CSSProperties}>
            <h3>{t.team.name} <small className="muted">{D.minimum} {hm(minMs)}</small></h3>
            {row && !row.feasible && <p className="flash" data-tone="warn">{D.unreachable(hm(row.needMs), hm(row.remainingMs))}</p>}
            {flags.length > 0 ? (
              <ul className="balance-flags">
                {flags.map((f, i) => {
                  const r = d.runnerById.get(f.runnerId);
                  return <li key={i}>⚠ {r?.firstName} {r?.lastName} {D.flags[f.kind]}</li>;
                })}
              </ul>
            ) : (
              <p className="muted balance-ok">{D.noFlags}</p>
            )}
            <table>
              <thead>
                <tr><th>{D.runner}</th><th>{D.time}</th><th className="r">{D.missing}</th><th className="r">{D.distance}</th><th className="r">{D.stints}</th></tr>
              </thead>
              <tbody>
                {members.map((s) => {
                  const r = d.runnerById.get(s.runnerId);
                  const missing = row?.runners.find((x) => x.runnerId === s.runnerId)?.missingMs ?? 0;
                  return (
                    <tr key={s.runnerId} data-over={flags.some((f) => f.runnerId === s.runnerId && f.kind === 'underMin')}>
                      <td>{r ? `${r.firstName} ${r.lastName}` : '—'}</td>
                      <td className="bar-cell">
                        <div className="bars">
                          <i className="bar-dist" style={{ width: `${Math.min(100, (s.runMs / scale) * 100)}%` }} />
                          {minMs > 0 && <b className="bar-max" style={{ left: `${(minMs / scale) * 100}%` }} />}
                        </div>
                        <span className="num">{hm(s.runMs)}</span>
                      </td>
                      <td className="r num">{missing > 0 ? hm(missing) : D.reached}</td>
                      <td className="r num">{formatKm(s.dam)}</td>
                      <td className="r num">{s.stints}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}
