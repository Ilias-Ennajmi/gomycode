import { headers } from 'next/headers';
import { fr } from '@/core/fr';
import { formatDuration, formatKm } from '@/core/km';
import { publicUrl } from '@/core/origin';
import { phoneLinks } from '@/core/phone';
import { computeRace } from '@/core/race';
import { requireRole } from '@/core/session';
import { minStintMs, runnerStats } from '@/core/stats';
import { loadPublished } from '../../results';

const S = fr.share;
const GLITCH_MS = 10_000;

/** Les pages de résultat des coureurs, avec un envoi WhatsApp tout prêt pour chacun. */
export default async function Coureurs() {
  await requireRole('admin');
  const { data, race, now } = await loadPublished();
  const h = await headers();
  const done = race.status === 'finished';
  const stats = new Map(runnerStats(race, data.runners).map((s) => [s.runnerId, s]));
  const minStint = minStintMs(data.settings);
  // Un passage de moins de dix secondes est une erreur de saisie probable : signalé, et hors de la moyenne.
  const real = new Map<string, { n: number; ms: number; glitch: number }>();
  const raceStart = race.startedAt ?? data.settings.startAt;
  // Temps et relais : la course en direct, corrections et annulations comprises, sans attendre la publication.
  const live = computeRace(data.settings, data.teams, data.actions, now);
  for (const T of Object.values(live.teams)) for (const x of T.stints) {
    // Avant le départ de 8 h (choix du premier coureur) : ni relais, ni anomalie.
    if (x.endAt !== null && x.endAt <= raceStart) continue;
    const e = real.get(x.runnerId) ?? { n: 0, ms: 0, glitch: 0 };
    if (x.endAt !== null && x.runMs < GLITCH_MS) e.glitch += 1; else { e.n += 1; e.ms += x.runMs; }
    real.set(x.runnerId, e);
  }
  const teams = data.teams.filter((t) => !t.archived).sort((a, b) => a.treadmill - b.treadmill);
  return (
    <>
      <h1>{S.runnersTitle}</h1>
      <p className="muted">{S.runnersIntro}</p>
      {!done && <p className="flash" data-tone="warn">{S.runnersNotYet}</p>}
      <p className="share-tools">
        <a className="b" href="/dashboard/partage" download="8to8-classement.png">{S.rankingButton}</a>
        <span className="muted">{S.rankingNote}</span>
      </p>
      {minStint > 0 && <p className="muted">{S.avgNote(Math.round(minStint / 60_000))}</p>}
      {teams.map((t) => (
        <section key={t.id} className="card table-wrap">
          <h2><i className="dot" style={{ background: t.color }} /> {fr.common.treadmill} {t.treadmill} · {t.name}</h2>
          <table>
            <thead><tr><th>{S.colRunner}</th><th className="r">{S.colKm}</th><th className="r">{S.colTime}</th><th className="r">{S.colStints}</th><th className="r">{S.colAvg}</th><th /></tr></thead>
            <tbody>
              {data.runners.filter((r) => r.teamId === t.id && !r.archived).sort((a, b) => a.sort - b.sort).map((r) => {
                const st = stats.get(r.id);
                const dam = st?.dam ?? 0;
                const re = real.get(r.id);
                const avg = re && re.n > 0 ? re.ms / re.n : null;
                const short = avg !== null && minStint > 0 && avg < minStint;
                const url = publicUrl(h, `/coureur/${r.id}`) ?? `/coureur/${r.id}`;
                const links = phoneLinks(r.phone, S.message(r.firstName, formatKm(dam), url));
                return (
                  <tr key={r.id}>
                    <td className="strong">{r.firstName} {r.lastName}</td>
                    <td className="r num">{formatKm(dam)} km</td>
                    <td className="r num strong">{re && re.ms > 0 ? formatDuration(re.ms) : '—'}</td>
                    <td className="r num">{re?.n || '—'}{re && re.glitch > 0 && <span className="glitch" title={S.glitchTitle}> ⚑ {S.glitch(re.glitch)}</span>}</td>
                    <td className="r num strong" style={short ? { color: '#c62828' } : undefined} title={short ? S.avgShort : undefined}>{avg === null ? '—' : `${formatDuration(avg)}${short ? ' ⚠' : ''}`}</td>
                    <td className="r share-acts">
                      <a className="b b-line" href={`/dashboard/coureurs/${r.id}`}>{S.open}</a>
                      {links ? <a className="b" href={links.whatsapp} target="_blank" rel="noopener">{S.send}</a> : <span className="muted">{S.noPhone}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
