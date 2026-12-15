import { requireRole } from '@/core/session';
import { covers } from '@/core/referees';
import Link from 'next/link';
import { PrintButton } from '@/app/admin/PrintButton';
import { fr } from '@/core/fr';
import { columns, paperSlots } from '@/core/paper';
import { getStore } from '@/core/store';
import { formatClock, formatLongDate } from '@/core/time';
import './paper.css';

const P = fr.paper;
const RELAY_ROWS = 9;

export default async function PaperSheets({ searchParams }: { searchParams: Promise<{ equipe?: string }> }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const { equipe } = await searchParams;
  const { teams, runners, referees, settings } = await getStore().load();
  // Pendant une répétition, la feuille garde les vrais horaires de la course.
  const times = settings.rehearsal && settings.realTimes ? settings.realTimes : { startAt: settings.startAt, endAt: settings.endAt };
  const slots = paperSlots(times.startAt, times.endAt, settings.roundMin);
  const active = teams.filter((t) => !t.archived).sort((a, b) => a.treadmill - b.treadmill);
  const shown = equipe ? active.filter((t) => t.id === equipe) : active;

  return (
    <>
      <div className="no-print paper-tools">
        <h1>{P.title}</h1>
        <p className="muted">{P.intro}</p>
        {active.length === 0 ? <p className="flash" data-tone="warn">{P.noTeams}</p> : (
          <div className="paper-pick">
            <Link className="b b-line" href="/dashboard/feuilles" aria-current={!equipe || undefined}>{P.all}</Link>
            {active.map((t) => (
              <Link key={t.id} className="b b-line" href={`/dashboard/feuilles?equipe=${t.id}`} aria-current={equipe === t.id || undefined}>
                {fr.common.treadmill} {t.treadmill} · {t.name}
              </Link>
            ))}
            <PrintButton label={equipe ? P.one : P.all} />
          </div>
        )}
      </div>

      {shown.map((t) => {
        const team = runners.filter((r) => r.teamId === t.id && !r.archived).sort((a, b) => a.sort - b.sort);
        const refs = referees.filter((r) => covers(r, t.id) && r.active).map((r) => (r.teamId === t.id ? r.name : `${r.name} (secours)`));
        return (
          <article key={t.id} className="sheet" style={{ '--team': t.color } as React.CSSProperties}>
            <header className="sheet-head">
              <div>
                <p className="sheet-kicker">{settings.name} · {P.heading} · {formatLongDate(times.startAt)}</p>
                <h2><span className="sheet-no">{fr.common.treadmill} {t.treadmill}</span> {t.name}</h2>
              </div>
              <dl>
                <div><dt>{P.referees}</dt><dd>{refs.join(', ') || '—'}</dd></div>
                {t.captain && <div><dt>{P.captain}</dt><dd>{t.captain}</dd></div>}
              </dl>
            </header>

            <section className="sheet-runners" aria-label={P.runners}>
              {team.map((r) => (
                <div key={r.id}><b>{r.bib || '—'}</b> {r.firstName} {r.lastName}</div>
              ))}
            </section>

            <p className="sheet-how">{P.how}</p>

            <h3>{P.rounds}</h3>
            <div className="sheet-cols">
              {columns(slots, 2).map((col, i) => (
                <table key={i} className="sheet-table">
                  <thead><tr><th>{P.time}</th><th>{P.real}</th><th>{P.bib}</th><th>{P.km}</th><th>{P.visa}</th></tr></thead>
                  <tbody>
                    {col.map((at) => (
                      <tr key={at}><td className="sheet-time">{formatClock(at).slice(0, 5)}</td><td /><td /><td /><td /></tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>
            <p className="sheet-note">{P.reset}</p>

            <h3>{P.relays}</h3>
            <div className="sheet-cols">
              {[0, 1].map((i) => (
                <table key={i} className="sheet-table">
                  <thead><tr><th>{P.time}</th><th>{P.out}</th><th>{P.in}</th><th>{P.km}</th><th>{P.visa}</th></tr></thead>
                  <tbody>{Array.from({ length: RELAY_ROWS }, (_, k) => <tr key={k}><td /><td /><td /><td /><td /></tr>)}</tbody>
                </table>
              ))}
            </div>

            <footer className="sheet-foot">
              <span>{P.sign} : ____________ km</span>
              <span>{P.signature} : ______________________</span>
              <span className="sheet-more">{P.more}</span>
            </footer>
          </article>
        );
      })}
    </>
  );
}
