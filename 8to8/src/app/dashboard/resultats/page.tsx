import { fr } from '@/core/fr';
import { formatDuration, formatKm, formatPace } from '@/core/km';
import { formatLongDate } from '@/core/time';
import { loadDashboard } from '../data';
import { PrintButton } from './PrintButton';

const D = fr.dash;

/** Page de résultats à imprimer ou à enregistrer en PDF. */
export default async function Resultats() {
  const d = await loadDashboard();
  const date = formatLongDate(d.data.settings.startAt);
  const hm = (ms: number) => formatDuration(ms).replace(/:\d\d$/, '');
  const under = d.balance.flatMap((b) => b.runners.filter((r) => r.missingMs > 0).map((r) => ({ ...r, teamId: b.teamId, minMs: b.minMs })));
  return (
    <>
      <div className="results-head">
        <div>
          <h1>{d.data.settings.name} · {D.resultsTitle}</h1>
          <p className="muted">{date} · {d.race.locked ? D.final : D.provisional}</p>
        </div>
        <div className="results-logos">
          <img src="/brand/asics-navy.png" alt="ASICS" />
          <img src="/brand/planet-sport-black.png" alt="Planet Sport" />
          <PrintButton />
        </div>
      </div>

      <div className="card table-wrap">
        <table>
          <thead><tr><th>{D.rank}</th><th>{D.team}</th><th className="r">{D.distance}</th><th className="r">{D.gap}</th><th className="r">{D.pace}</th><th className="r">{D.switches}</th></tr></thead>
          <tbody>
            {d.teams.map((t) => (
              <tr key={t.teamId}>
                <td className="num strong">{t.rank}</td>
                <td className="strong">{t.team.name}</td>
                <td className="r num strong">{formatKm(t.totalDam)} km</td>
                <td className="r num">{t.gapDam ? formatKm(t.gapDam) : '—'}</td>
                <td className="r num">{formatPace(t.runDam, t.runMs)}</td>
                <td className="r num">{t.switches}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {d.data.settings.balance.minSharePct > 0 && d.race.status === 'finished' && (
        <section>
          <h2>{D.underMin}</h2>
          {under.length === 0 ? <p className="muted">{D.underMinNone}</p> : (
            <ul>
              {under.map((u) => {
                const r = d.runnerById.get(u.runnerId);
                return <li key={u.runnerId}>{r?.firstName} {r?.lastName} · {d.teamById.get(u.teamId)?.name} · {D.underMinRow(hm(u.runMs), hm(u.minMs))}</li>;
              })}
            </ul>
          )}
        </section>
      )}

      {d.teams.map((t) => (
        <section key={t.teamId}>
          <h2>{t.rank}. {t.team.name} · {formatKm(t.totalDam)} km</h2>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>{D.runner}</th><th className="r">{D.distance}</th><th className="r">{D.time}</th><th className="r">{D.stints}</th><th className="r">{D.bestPace}</th><th className="r">{D.longest}</th><th className="r">{D.share}</th></tr></thead>
              <tbody>
                {d.stats.filter((s) => s.teamId === t.teamId && s.stints > 0).sort((a, b) => b.dam - a.dam).map((s) => {
                  const r = d.runnerById.get(s.runnerId);
                  return (
                    <tr key={s.runnerId}>
                      <td>{r ? `${r.firstName} ${r.lastName}` : '—'}</td>
                      <td className="r num">{formatKm(s.dam)} km</td>
                      <td className="r num">{formatDuration(s.runMs)}</td>
                      <td className="r num">{s.stints}</td>
                      <td className="r num">{s.bestPaceMsPerKm ? formatPace(100, s.bestPaceMsPerKm) : '—'}</td>
                      <td className="r num">{formatKm(s.longestStintDam)} km</td>
                      <td className="r num">{s.sharePct.toFixed(0)} %</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}
