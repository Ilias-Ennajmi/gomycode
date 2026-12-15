import { requireRole } from '@/core/session';
import Link from 'next/link';
import { headers } from 'next/headers';
import { AutoRefresh } from '@/app/dashboard/AutoRefresh';
import { fr } from '@/core/fr';
import { hubChecks, whatsappShare } from '@/core/hub';
import { publicUrl } from '@/core/origin';
import { computeRace } from '@/core/race';
import { openSecret } from '@/core/session';
import { getStore } from '@/core/store';
import { formatClock, formatLongDate } from '@/core/time';
import { Flash, type FlashParams } from '../../Flash';
import { rememberPassword } from './actions';
import { CopyButton, QrToggle, RefreshButton, Secret, SubmitButton } from '../../Tools';
import './jourj.css';

const H = fr.hub;
const LINKS = [
  { key: 'dashboard', path: '/dashboard', qr: false },
  { key: 'ecran', path: '/ecran', qr: true },
  { key: 'telecommande', path: '/admin/telecommande', qr: true },
  { key: 'arbitre', path: '/arbitre/login', qr: true },
  { key: 'suivi', path: '/suivi', qr: true },
  { key: 'admin', path: '/admin', qr: false },
] as const;

/** Le poste de pilotage du jour J : liens, mot de passe, codes et QR des arbitres, sur une seule page. */
export default async function JourJ({ searchParams }: { searchParams: FlashParams }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const flash = await searchParams;
  const data = await getStore().load();
  const { settings: s } = data;
  const now = Date.now();
  const h = await headers();
  const url = (path: string) => publicUrl(h, path) ?? path;
  const status = computeRace(s, data.teams, data.actions, now).status;
  const password = openSecret(s.vault?.admin);
  const checks = hubChecks(data, { now, adminSaved: password !== null });
  const live = new Set(data.teams.filter((t) => !t.archived).map((t) => t.id));
  const refs = data.referees.filter((r) => r.active && live.has(r.teamId));
  const ready = refs.filter((r) => openSecret(r.codeSeal) !== null).length;
  const todo = checks.filter((c) => !c.ok).length;
  const hhmm = (t: number) => formatClock(t).slice(0, 5).replace(':', ' h ');

  return (
    <div className="hub">
      <AutoRefresh ms={15_000} every={60_000} />
      <header className="hub-head">
        <div>
          <h1>{H.title}</h1>
          <p className="muted">{H.intro}</p>
        </div>
        <div className="hub-status">
          <span className="hub-pill" data-status={status}>{fr.dash.status[status]}</span>
          <span className="muted">{H.startsAt(formatLongDate(s.startAt), hhmm(s.startAt), hhmm(s.endAt))}</span>
          <RefreshButton label={H.refresh} />
        </div>
      </header>
      <Flash {...flash} />

      <details className="card hub-checks" open={todo > 0}>
        <summary>
          <span className="hub-checks-title">{H.checksTitle}</span>
          <span className="hub-checks-sum" data-ok={todo === 0}>{todo === 0 ? H.checksAllOk : H.checksTodo(todo)}</span>
        </summary>
        <ul>
          {checks.map((c) => {
            const t = H.checks[c.key];
            return (
              <li key={c.key} data-ok={c.ok}>
                <span className="hub-mark" aria-hidden>{c.ok ? '✓' : '!'}</span>
                <span>{c.ok ? t.ok : t.ko}</span>
                {!c.ok && <a className="b b-text" href={t.href}>{t.fix}</a>}
              </li>
            );
          })}
        </ul>
      </details>

      <h2>{H.linksTitle}</h2>
      <div className="hub-grid">
        {LINKS.map((l) => {
          const t = H.links[l.key];
          const full = url(l.path);
          return (
            <article key={l.key} className="card hub-link">
              <h3>{t.title}</h3>
              <p className="muted">{t.note}</p>
              <p className="hub-url">{full.replace(/^https?:\/\//, '')}</p>
              <div className="hub-acts">
                <a className="b b-main" href={l.path} target="_blank" rel="noreferrer">{H.open}</a>
                <CopyButton text={full} label={H.copy} done={H.copied} />
                <a className="b b-line" href={whatsappShare(H.shareText(t.title, full))} target="_blank" rel="noreferrer">{H.whatsapp}</a>
                {l.qr && <QrToggle src={`/qr?page=${l.key}`} label={H.showQr} hide={H.hideQr} alt={t.title} />}
              </div>
            </article>
          );
        })}
      </div>

      <section className="card hub-password" id="mot-de-passe">
        <h2>{H.passwordTitle}</h2>
        <p className="muted">{H.passwordNote}</p>
        {password !== null ? (
          <>
            <Secret value={password} show={H.show} hide={H.hide} copy={H.copy} copied={H.copied} />
            <p><Link className="b b-text" href="/admin/reglages">{H.passwordChange}</Link></p>
          </>
        ) : (
          <form action={rememberPassword} className="form">
            <p className="f-wide">{s.vault?.admin ? H.passwordLost : H.passwordMissing}</p>
            <label className="f">{H.passwordLabel}<input name="password" type="password" autoComplete="current-password" required /></label>
            <SubmitButton className="b b-main">{H.passwordSave}</SubmitButton>
          </form>
        )}
      </section>

      <section id="arbitres" className="card hub-refs-sum">
        <div>
          <h2>{H.refsTitle}</h2>
          <p className="muted">{refs.length === 0 ? H.refsNone : H.refsSummary(refs.length, ready)}</p>
        </div>
        <div className="hub-acts">
          <Link className="b b-main" href="/admin/arbitres">{H.refsOpen}</Link>
          {refs.length > 0 && <Link className="b b-line" href="/admin/arbitres/cartes">{H.refsCards}</Link>}
        </div>
      </section>

      <section>
        <h2>{H.duringTitle}</h2>
        <nav className="hub-during">
          <Link className="b b-line" href="/dashboard">{H.during.dashboard}</Link>
          <a className="b b-line" href="/admin/performances" target="_blank" rel="noreferrer">{H.during.perf} ↗</a>
          <a className="b b-line" href="/arbitre" target="_blank" rel="noreferrer">{H.during.referee} ↗</a>
          <a className="b b-line" href="/admin/regie" target="_blank" rel="noreferrer">{H.during.regie} ↗</a>
          <Link className="b b-line" href="/dashboard/journal">{H.during.journal}</Link>
          <Link className="b b-line" href="/dashboard/coureurs">{H.during.runners}</Link>
          <Link className="b b-line" href="/admin/imprimer">{H.during.print}</Link>
        </nav>
      </section>

      <section className="card hub-help">
        <h2>{H.helpTitle}</h2>
        <dl>
          {H.help.map(([q, a]) => (
            <div key={q}><dt>{q}</dt><dd>{a}</dd></div>
          ))}
        </dl>
      </section>
    </div>
  );
}
