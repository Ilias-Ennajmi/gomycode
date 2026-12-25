import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fr } from '@/core/fr';
import { formatDuration, formatKm, formatPace } from '@/core/km';
import { computeRace } from '@/core/race';
import { requireRole } from '@/core/session';
import { minStintMs, stintRuleEndsAt } from '@/core/stats';
import { formatClock } from '@/core/time';
import { loadPublished, RUNNER_ID } from '../../../results';

const S = fr.share;
const GLITCH_MS = 10_000;

/** Journal d'un coureur, réservé à l'organisation : chaque montée sur le tapis, son heure et sa durée. */
export default async function CoureurJournal({ params }: { params: Promise<{ id: string }> }) {
  await requireRole('admin');
  const { id } = await params;
  if (!RUNNER_ID.test(id)) notFound();
  const { data, now } = await loadPublished();
  // Page d'organisation : la course en direct, corrections et annulations comprises, sans attendre la publication.
  const race = computeRace(data.settings, data.teams, data.actions, now);
  const runner = data.runners.find((r) => r.id === id);
  if (!runner) notFound();
  const team = data.teams.find((t) => t.id === runner.teamId);
  const stints = (race.teams[runner.teamId]?.stints ?? []).filter((s) => s.runnerId === id)
    // Avant le départ de 8 h (choix du premier coureur) : ni relais, ni anomalie.
    .filter((s) => s.endAt === null || s.endAt > (race.startedAt ?? data.settings.startAt));
  // Rien ne compte avant le départ : un premier coureur choisi la veille est « monté » à l'heure du départ.
  const raceStart = race.startedAt ?? data.settings.startAt;
  const min = minStintMs(data.settings);
  const free = stintRuleEndsAt(data.settings);
  const totalMs = stints.reduce((n, s) => n + s.runMs, 0);
  const totalDam = stints.reduce((n, s) => n + s.dam, 0);
  // Moins de dix secondes : erreur de saisie probable, signalée à part et hors de la moyenne.
  const isGlitch = (s: (typeof stints)[number]) => s.endAt !== null && s.runMs < GLITCH_MS;
  const isShort = (s: (typeof stints)[number]) => !isGlitch(s) && min > 0 && s.endAt !== null && s.endAt < free && s.runMs < min;
  const shorts = stints.filter(isShort).length;
  const glitches = stints.filter(isGlitch).length;
  const realN = stints.length - glitches;
  const realMs = stints.filter((s) => !isGlitch(s)).reduce((n, s) => n + s.runMs, 0);
  return (
    <>
      <p><Link href="/dashboard/coureurs">← {S.runnersTitle}</Link></p>
      <h1>{runner.firstName} {runner.lastName}</h1>
      <p className="muted">{team ? <><i className="dot" style={{ background: team.color }} /> {fr.common.treadmill} {team.treadmill} · {team.name} · </> : null}{S.logAdminOnly}</p>
      <div className="tiles">
        <div className="tile"><span>{S.colKm}</span><strong className="num">{formatKm(totalDam)} km</strong></div>
        <div className="tile"><span>{S.colTime}</span><strong className="num">{formatDuration(totalMs)}</strong></div>
        <div className="tile"><span>{S.colStints}</span><strong className="num">{realN}</strong></div>
        <div className="tile"><span>{S.colAvg}</span><strong className="num">{realN ? formatDuration(realMs / realN) : '—'}</strong></div>
        <div className="tile"><span>{S.glitchTile}</span><strong className="num" style={glitches ? { color: '#b26a00' } : undefined}>{glitches}</strong></div>
        <div className="tile"><span>{S.logShort}</span><strong className="num" style={shorts ? { color: '#c62828' } : undefined}>{shorts}</strong></div>
      </div>
      <h2>{S.logTitle}</h2>
      {stints.length === 0 ? <p className="muted">{S.logNone}</p> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>#</th><th>{S.logUp}</th><th>{S.logDown}</th><th className="r">{S.logDuration}</th><th className="r">{S.colKm}</th><th className="r">{S.logPace}</th><th /></tr></thead>
            <tbody>
              {stints.map((s, i) => (
                <tr key={s.startAt} style={isGlitch(s) ? { background: '#fff6e5' } : undefined}>
                  <td className="num">{i + 1}</td>
                  <td className="num strong">{formatClock(Math.max(s.startAt, raceStart))}</td>
                  <td className="num">{s.endAt === null ? S.logRunning : formatClock(s.endAt)}</td>
                  <td className="r num strong" style={isGlitch(s) ? { color: '#b26a00' } : isShort(s) ? { color: '#c62828' } : undefined}>{formatDuration(s.runMs)}{isGlitch(s) ? ' ⚑' : isShort(s) ? ' ⚠' : ''}</td>
                  <td className="r num">{formatKm(s.dam)} km</td>
                  <td className="r num">{formatPace(s.dam, s.runMs)}</td>
                  <td className="muted">{isGlitch(s) ? S.glitchRow : isShort(s) ? S.logTooShort : s.endAt !== null && s.endAt >= free ? S.logFree : ''}</td>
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
