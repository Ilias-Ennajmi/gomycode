import { fr } from '@/core/fr';
import { HELD, ROUND_EARLY_MS, roundAt } from '@/core/rounds';
import { formatClock } from '@/core/time';
import { loadDashboard } from '../data';

const D = fr.dash;
const A = D.refs;

/** Par arbitre : combien de relevés, de tours tenus, de corrections, de photos, et son retard moyen sur l'heure du tour. */
export default async function ParArbitre() {
  const d = await loadDashboard();
  const { data, race } = d;
  const s = data.settings;
  const proofs = new Set(data.proofs.map((p) => p.actionId));
  const doubts = new Set(Object.values(race.teams).flatMap((t) => t.anomalies.filter((x) => HELD.includes(x.kind)).map((x) => x.actionId)));
  const step = Math.max(1, s.roundMin) * 60_000;

  const rows = [...data.referees].sort((a, b) => a.sort - b.sort).map((r) => {
    const mine = data.actions.filter((a) => a.refereeId === r.id);
    const readings = mine.filter((a) => a.kind === 'reading' && a.at >= s.startAt - ROUND_EARLY_MS);
    // Le premier relevé de chaque tour, et son écart avec l'heure du tour.
    const firstByRound = new Map<number, number>();
    for (const a of readings) {
      const k = Math.floor((a.at + ROUND_EARLY_MS - s.startAt) / step);
      if (!firstByRound.has(k) || a.at < (firstByRound.get(k) as number)) firstByRound.set(k, a.at);
    }
    const lates = [...firstByRound].map(([k, at]) => Math.max(0, at - roundAt(s, k)));
    return {
      r, team: d.teamById.get(r.teamId),
      readings: readings.length, rounds: firstByRound.size,
      fixes: mine.filter((a) => a.kind === 'edit' || a.kind === 'void').length,
      doubts: mine.filter((a) => doubts.has(a.id)).length,
      photos: mine.filter((a) => proofs.has(a.id)).length,
      last: mine.reduce((n, a) => Math.max(n, a.at), 0),
      late: lates.length ? Math.round(lates.reduce((n, x) => n + x, 0) / lates.length / 60_000) : null,
    };
  });

  return (
    <>
      <h1>{A.nav}</h1>
      <p className="muted">{A.intro}</p>
      {rows.length === 0 ? <p className="muted">{A.none}</p> : (
        <div className="card table-wrap">
          <table className="grid">
            <thead>
              <tr><th>{D.actor.referee}</th><th>{fr.common.treadmill}</th><th className="r">{A.readings}</th><th className="r">{A.rounds}</th><th className="r">{A.late}</th><th className="r">{A.fixes}</th><th className="r">{A.doubts}</th><th className="r">{A.photos}</th><th>{A.lastSeen}</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.r.id}>
                  <td className="strong">{x.r.name}{!x.r.active && <span className="tag">{A.off}</span>}</td>
                  <td>{x.team ? <><i className="dot" style={{ background: x.team.color }} />{x.team.treadmill} · {x.team.name}</> : '—'}</td>
                  <td className="r num">{x.readings}</td>
                  <td className="r num">{x.rounds}</td>
                  <td className="r num">{x.late === null ? '—' : A.min(x.late)}</td>
                  <td className="r num">{x.fixes}</td>
                  <td className="r num">{x.doubts}</td>
                  <td className="r num">{x.photos}</td>
                  <td className="num">{x.last ? formatClock(x.last).slice(0, 5) : A.never}</td>
                  <td><a href={`/dashboard/journal?arbitre=${x.r.id}`}>{A.journal}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
