import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fr } from '@/core/fr';
import { formatKm } from '@/core/km';
import { runnerResult } from '@/core/share';
import { RUNNER_ID, loadPublished } from '../../results';
import '../coureur.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '8 to 8 · Résultat', robots: { index: false, follow: false } };

const S = fr.share;

/** La page de résultat d'un coureur : un lien à lui envoyer après la course. */
export default async function Coureur({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!RUNNER_ID.test(id)) notFound();
  const { data, race, date } = await loadPublished();
  const r = runnerResult(race, data.teams, data.runners, id);
  if (!r) notFound();
  const done = race.status === 'finished';
  return (
    <main className="coureur">
      <header>
        <img src="/brand/asics-white.png" alt="ASICS" />
        <img src="/brand/planet-sport-white.png" alt="Planet Sport" />
      </header>
      <p className="kicker">{data.settings.name} · {date}</p>
      <h1>{r.firstName} <span>{r.lastName}</span></h1>
      <p className="team"><i style={{ background: r.teamColor }} />{r.teamName}</p>
      {!done ? <p className="note">{S.notYet}</p> : r.stints === 0 ? <p className="note">{S.notRan}</p> : (
        <>
          <p className="muted">{formatKm(r.dam)} km · {r.rankInTeam !== null && S.rankInTeam(r.rankInTeam, r.teamRunners)} · {S.stints(r.stints)}</p>
          <img className="card" src={`/coureur/${r.runnerId}/image`} alt={S.pageTitle(r.firstName)} width={1080} height={1350} />
          <a className="btn" href={`/coureur/${r.runnerId}/image`} download>{S.download}</a>
          <p className="thanks">{S.thanks}</p>
        </>
      )}
    </main>
  );
}
