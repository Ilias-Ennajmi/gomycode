import { requireRole } from '@/core/session';
import Link from 'next/link';
import { fr } from '@/core/fr';
import { getStore } from '@/core/store';

const P = fr.print;
const EXPORTS = ['teams', 'runners', 'stints', 'readings'] as const;

/** Tous les documents papier et les fichiers, au même endroit. */
export default async function Imprimer() {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const { teams } = await getStore().load();
  const active = teams.filter((t) => !t.archived).sort((a, b) => a.treadmill - b.treadmill);

  return (
    <>
      <h1>{P.title}</h1>
      <p className="muted">{P.intro}</p>

      <h2>{P.paperTitle}</h2>
      <div className="print-grid">
        <article className="card print-item">
          <h3>{P.paper.title}</h3>
          <p className="muted">{P.paper.note}</p>
          <div className="print-acts">
            <Link className="b b-main" href="/dashboard/feuilles">{P.paper.all}</Link>
            {active.map((t) => (
              <Link key={t.id} className="b b-line" href={`/dashboard/feuilles?equipe=${t.id}`}>{fr.common.treadmill} {t.treadmill} · {t.name}</Link>
            ))}
          </div>
        </article>
        <article className="card print-item">
          <h3>{P.cards.title}</h3>
          <p className="muted">{P.cards.note}</p>
          <div className="print-acts"><Link className="b b-main" href="/admin/arbitres/cartes">{P.open}</Link></div>
        </article>
      </div>

      <h2>{P.afterTitle}</h2>
      <div className="print-grid">
        <article className="card print-item">
          <h3>{P.results.title}</h3>
          <p className="muted">{P.results.note}</p>
          <div className="print-acts"><Link className="b b-main" href="/dashboard/resultats">{P.open}</Link></div>
        </article>
        <article className="card print-item">
          <h3>{P.summary.title}</h3>
          <p className="muted">{P.summary.note}</p>
          <div className="print-acts"><Link className="b b-main" href="/dashboard/synthese">{P.open}</Link></div>
        </article>
        <article className="card print-item">
          <h3>{P.ranking.title}</h3>
          <p className="muted">{P.ranking.note}</p>
          <div className="print-acts"><a className="b b-main" href="/dashboard/partage" download="8to8-classement.png">{P.download}</a></div>
        </article>
      </div>

      <h2>{P.filesTitle}</h2>
      <section className="card">
        <p className="muted">{P.filesNote}</p>
        <div className="print-acts">
          {EXPORTS.map((k) => <a key={k} className="b b-line" href={`/dashboard/export/${k}`}>{fr.dash.export[k]}</a>)}
        </div>
      </section>
    </>
  );
}
