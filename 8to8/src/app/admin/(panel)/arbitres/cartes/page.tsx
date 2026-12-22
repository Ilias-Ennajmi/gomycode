import { requireRole } from '@/core/session';
import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { fr } from '@/core/fr';
import { publicUrl } from '@/core/origin';
import { getStore } from '@/core/store';
import { Flash } from '../../../Flash';
import { PrintButton } from '../../../PrintButton';
import { printAllCards } from '../actions';
import './cards.css';

const C = fr.admin.referees.cards;

export default async function Cards({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const q = await searchParams;
  const raw = (await cookies()).get('e8_cards')?.value ?? '';
  const codes = new Map(raw.split(',').map((p) => p.split(':')).filter((p) => p.length === 2 && /^\d{6}$/.test(p[1])) as [string, string][]);
  const { referees, teams } = await getStore().load();
  const site = publicUrl(await headers(), '') ?? '';
  const host = site.replace(/^https?:\/\//, '');
  // Un code dont l'arbitre a changé depuis (code régénéré, désactivé) n'est plus imprimé.
  const cards = referees
    .filter((r) => r.active && codes.has(r.id))
    .map((r) => ({ r, code: codes.get(r.id)!, team: teams.find((t) => t.id === r.teamId) }))
    .sort((a, b) => (a.team?.treadmill ?? 0) - (b.team?.treadmill ?? 0) || a.r.name.localeCompare(b.r.name));

  return (
    <>
      <div className="no-print">
        <h1>{C.title}</h1>
        <Flash err={q.err} />
        {cards.length === 0 ? (
          <section className="card form">
            <p className="f-wide">{C.intro}</p>
            <p className="f-wide flash" data-tone="warn">{C.warn}</p>
            {raw && <p className="f-wide muted">{C.expired}</p>}
            <form action={printAllCards} className="f-wide form">
              <label className="f f-wide check"><input type="checkbox" name="confirm" value="1" required /> {C.confirm}</label>
              <div className="form-foot f-wide">
                <Link className="b b-line" href="/admin/arbitres">{fr.common.back}</Link>
                <button className="b b-main">{C.go}</button>
              </div>
            </form>
          </section>
        ) : (
          <p className="cards-bar"><span className="muted">{C.cut}</span> <PrintButton label={C.print} /></p>
        )}
      </div>
      {cards.length > 0 && (
        <div className="cards">
          {cards.map(({ r, code, team }) => (
            <article key={r.id} className="ref-card" style={{ '--team': team?.color ?? '#00003c' } as React.CSSProperties}>
              <header>
                <span>{C.card} · 8 to 8</span>
                <strong>{fr.common.treadmill} {team?.treadmill}</strong>
              </header>
              <h2>{r.name}</h2>
              <p className="ref-card-team">{team?.name}</p>
              <div className="ref-card-body">
                <img src={`/qr?arbitre=${code}`} alt="" width={150} height={150} />
                <ol>
                  <li>{C.step1}</li>
                  <li>{C.step2(host)} <strong className="ref-card-code">{code.slice(0, 3)} {code.slice(3)}</strong></li>
                  <li>{C.step3}</li>
                </ol>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
