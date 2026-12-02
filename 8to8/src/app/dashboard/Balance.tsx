import { fr } from '@/core/fr';
import { formatDuration, formatKm } from '@/core/km';
import type { DashboardData } from './data';

const D = fr.dash;

/** Pour chaque équipe : la part de chaque coureur, en distance et en temps, et les alertes. */
export function Balance({ d }: { d: DashboardData }) {
  const max = d.data.settings.balance.maxSharePct;
  const scale = Math.max(50, max + 10);
  return (
    <div className="balance">
      {d.teams.map((t) => {
        const members = d.stats
          .filter((s) => s.teamId === t.teamId && (s.stints > 0 || !d.runnerById.get(s.runnerId)?.archived))
          .sort((a, b) => (d.runnerById.get(a.runnerId)?.sort ?? 0) - (d.runnerById.get(b.runnerId)?.sort ?? 0));
        const flags = d.flags.filter((f) => f.teamId === t.teamId);
        return (
          <section key={t.teamId} className="card balance-team" style={{ '--team': t.team.color } as React.CSSProperties}>
            <h3>{t.team.name}</h3>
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
                <tr><th>{D.runner}</th><th>{D.share}</th><th className="r">{D.distance}</th><th className="r">{D.time}</th><th className="r">{D.stints}</th></tr>
              </thead>
              <tbody>
                {members.map((s) => {
                  const r = d.runnerById.get(s.runnerId);
                  const over = s.sharePct > max;
                  return (
                    <tr key={s.runnerId} data-over={over}>
                      <td>{r ? `${r.firstName} ${r.lastName}` : '—'}</td>
                      <td className="bar-cell">
                        <div className="bars" title={`${s.sharePct.toFixed(1)} % de la distance · ${s.timeSharePct.toFixed(1)} % du temps`}>
                          <i className="bar-dist" style={{ width: `${Math.min(100, (s.sharePct / scale) * 100)}%` }} />
                          <i className="bar-time" style={{ width: `${Math.min(100, (s.timeSharePct / scale) * 100)}%` }} />
                          <b className="bar-max" style={{ left: `${(max / scale) * 100}%` }} />
                        </div>
                        <span className="num">{s.sharePct.toFixed(0)} %</span>
                      </td>
                      <td className="r num">{formatKm(s.dam)}</td>
                      <td className="r num">{formatDuration(s.runMs)}</td>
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
