import Link from 'next/link';
import { headers } from 'next/headers';
import { AutoRefresh } from '@/app/dashboard/AutoRefresh';
import { fr } from '@/core/fr';
import { hubChecks, refereeMessage, whatsappShare } from '@/core/hub';
import { publicUrl } from '@/core/origin';
import { computeRace } from '@/core/race';
import { openSecret } from '@/core/session';
import { getStore } from '@/core/store';
import { formatClock, formatLongDate } from '@/core/time';
import { Flash, type FlashParams } from '../../Flash';
import { regenerateCode } from '../arbitres/actions';
import { rememberPassword } from './actions';
import { ConfirmSubmit, CopyButton, QrToggle, RefreshButton, Secret } from './Tools';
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
  const flash = await searchParams;
  const data = await getStore().load();
  const { settings: s } = data;
  const now = Date.now();
  const h = await headers();
  const url = (path: string) => publicUrl(h, path) ?? path;
  const status = computeRace(s, data.teams, data.actions, now).status;
  const password = openSecret(s.vault?.admin);
  const checks = hubChecks(data, { now, adminSaved: password !== null });
  const teams = data.teams.filter((t) => !t.archived).sort((a, b) => a.treadmill - b.treadmill);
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

      <section className="card hub-checks" aria-labelledby="checks">
        <h2 id="checks">{H.checksTitle}</h2>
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
      </section>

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
            <button className="b b-main">{H.passwordSave}</button>
          </form>
        )}
      </section>

      <section id="arbitres">
        <h2>{H.refsTitle}</h2>
        <p className="muted">{H.refsNote}</p>
        <p className="hub-acts">
          <Link className="b b-line" href="/admin/arbitres/cartes">{H.refsCards}</Link>
          <Link className="b b-line" href="/admin/arbitres">{H.refsManage}</Link>
        </p>
        {teams.length === 0 && <p className="flash" data-tone="warn">{H.refsNone}</p>}
        {teams.map((team) => {
          const refs = data.referees.filter((r) => r.teamId === team.id && r.active).sort((a, b) => a.sort - b.sort);
          return (
            <article key={team.id} className="card hub-team" style={{ '--team': team.color } as React.CSSProperties}>
              <h3><span className="team-no">{fr.common.treadmill} {team.treadmill}</span> {team.name}</h3>
              {refs.length === 0 && <p className="chip-warn">{H.noTeamRef}</p>}
              {refs.map((r) => {
                const code = openSecret(r.codeSeal);
                const link = code ? url(`/arbitre/login?code=${code}`) : null;
                const message = code && link ? refereeMessage({ name: r.name, treadmill: team.treadmill, team: team.name, code, link }) : '';
                return (
                  <div key={r.id} id={`arbitre-${r.id}`} className="hub-ref">
                    {code ? <img src={`/qr?arbitre=${code}`} alt={`QR ${r.name}`} width={140} height={140} /> : <div className="hub-noqr" aria-hidden>?</div>}
                    <div className="hub-ref-body">
                      <strong>{r.name}</strong>
                      {code ? (
                        <p className="hub-code"><span className="muted">{H.code}</span> <span className="num">{code.slice(0, 3)} {code.slice(3)}</span></p>
                      ) : (
                        <p><span className="chip-warn">{H.unknown}</span> <span className="muted">{H.unknownNote}</span></p>
                      )}
                      <div className="hub-acts">
                        {code && <a className="b b-main" href={whatsappShare(message)} target="_blank" rel="noreferrer">{H.whatsapp}</a>}
                        {code && <CopyButton text={message} label={H.copyMessage} done={H.copied} />}
                        <form action={regenerateCode}>
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="back" value="jourj" />
                          <ConfirmSubmit label={H.newCode} question={H.newCodeConfirm} className={code ? 'b b-text' : 'b b-line'} />
                        </form>
                      </div>
                    </div>
                  </div>
                );
              })}
            </article>
          );
        })}
      </section>

      <section>
        <h2>{H.duringTitle}</h2>
        <nav className="hub-during">
          <Link className="b b-line" href="/dashboard">{H.during.dashboard}</Link>
          <Link className="b b-line" href="/arbitre">{H.during.referee}</Link>
          <Link className="b b-line" href="/admin/regie">{H.during.regie}</Link>
          <Link className="b b-line" href="/dashboard/feuilles">{H.during.paper}</Link>
          <Link className="b b-line" href="/dashboard/journal">{H.during.journal}</Link>
          <Link className="b b-line" href="/dashboard/resultats">{H.during.results}</Link>
          <Link className="b b-line" href="/dashboard/coureurs">{H.during.runners}</Link>
          <Link className="b b-line" href="/dashboard/synthese">{H.during.summary}</Link>
          <a className="b b-line" href="/dashboard/partage" download="8to8-classement.png">{H.during.ranking}</a>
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
