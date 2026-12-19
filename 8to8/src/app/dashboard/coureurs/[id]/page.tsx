import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fr } from '@/core/fr';
import { formatDuration, formatKm, formatPace } from '@/core/km';
import { requireRole } from '@/core/session';
import { minStintMs, stintRuleEndsAt } from '@/core/stats';
import { formatClock } from '@/core/time';
import { loadPublished, RUNNER_ID } from '../../../results';

const S = fr.share;

/** Journal d'un coureur, réservé à l'organisation : chaque montée sur le tapis, son heure et sa durée. */
export default async function CoureurJournal({ params }: { params: Promise<{ id: string }> }) {
  await requireRole('admin');
  const { id } = await params;
  if (!RUNNER_ID.test(id)) notFound();
  const { data, race } = await loadPublished();
  const runner = data.runners.find((r) => r.id === id);
  if (!runner) notFound();
  const team = data.teams.find((t) => t.id === runner.teamId);
  const stints = (race.teams[runner.teamId]?.stints ?? []).filter((s) => s.runnerId === id);
  const min = minStintMs(data.settings);
  const free = stintRuleEndsAt(data.settings);
  const totalMs = stints.reduce((n, s) => n + s.runMs, 0);
  const totalDam = stints.reduce((n, s) => n + s.dam, 0);
  const isShort = (s: (typeof stints)[number]) => min > 0 && s.endAt !== null && s.endAt < free && s.runMs < min;
  const shorts = stints.filter(isShort).length;
  return (
    <>
      <p><Link href="/dashboard/coureurs">← {S.runnersTitle}</Link></p>
      <h1>{runner.firstName} {runner.lastName}</h1>
      <p className="muted">{team ? <><i className="dot" style={{ background: team.color }} /> {fr.common.treadmill} {team.treadmill} · {team.name} · </> : null}{S.logAdminOnly}</p>
      <div className="tiles">
        <div className="tile"><span>{S.colKm}</span><strong className="num">{formatKm(totalDam)} km</strong></div>
        <div className="tile"><span>{S.colTime}</span><strong className="num">{formatDuration(totalMs)}</strong></div>
        <div className="tile"><span>{S.colStints}</span><strong className="num">{stints.length}</strong></div>
        <div className="tile"><span>{S.colAvg}</span><strong className="num">{stints.length ? formatDuration(totalMs / stints.length) : '—'}</strong></div>
        <div className="tile"><span>{S.logShort}</span><strong className="num" style={shorts ? { color: '#c62828' } : undefined}>{shorts}</strong></div>
      </div>
      <h2>{S.logTitle}</h2>
      {stints.length === 0 ? <p className="muted">{S.logNone}</p> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>#</th><th>{S.logUp}</th><th>{S.logDown}</th><th className="r">{S.logDuration}</th><th className="r">{S.colKm}</th><th className="r">{S.logPace}</th><th /></tr></thead>
            <tbody>
              {stints.map((s, i) => (
                <tr key={s.startAt}>
                  <td className="num">{i + 1}</td>
                  <td className="num strong">{formatClock(s.startAt)}</td>
                  <td className="num">{s.endAt === null ? S.logRunning : formatClock(s.endAt)}</td>
                  <td className="r num strong" style={isShort(s) ? { color: '#c62828' } : undefined}>{formatDuration(s.runMs)}{isShort(s) ? ' ⚠' : ''}</td>
                  <td className="r num">{formatKm(s.dam)} km</td>
                  <td className="r num">{formatPace(s.dam, s.runMs)}</td>
                  <td className="muted">{isShort(s) ? S.logTooShort : s.endAt !== null && s.endAt >= free ? S.logFree : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted">{S.logNote}</p>
      <p><a className="b b-line" href={`/coureur/${id}`} target="_blank" rel="noopener">{S.logPublic}</a></p>
    </>
  );
}
