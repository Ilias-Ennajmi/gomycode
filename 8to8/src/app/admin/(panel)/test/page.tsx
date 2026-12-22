import { requireRole } from '@/core/session';
import { headers } from 'next/headers';
import { AutoRefresh } from '@/app/dashboard/AutoRefresh';
import { CallPanel } from '@/app/dashboard/CallPanel';
import { fr } from '@/core/fr';
import { refereeMessage, whatsappShare } from '@/core/hub';
import { formatHm } from '@/core/km';
import { publicUrl } from '@/core/origin';
import { computeRace } from '@/core/race';
import { openSecret } from '@/core/session';
import { getStore } from '@/core/store';
import { TEST_DURATIONS } from '@/core/testrace';
import { formatClock } from '@/core/time';
import { Flash, type FlashParams } from '../../Flash';
import { ConfirmSubmit, CopyButton, QrToggle, SubmitButton } from '../../Tools';
import { restartTest, startRehearsal, startTest, stopTest, wipeRace } from '../repetition/actions';
import '../jour-j/jourj.css';
import './test.css';

const R = fr.rehearsal;
const T = R.test;
const hhmm = (t: number) => formatClock(t).slice(0, 5).replace(':', ' h ');

/** L'outil de test : une course d'essai en un clic, ses liens, ses arbitres, et de quoi la relancer ou l'arrêter. */
export default async function Test({ searchParams }: { searchParams: FlashParams }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const flash = await searchParams;
  const data = await getStore().load();
  const { settings: s, actions } = data;
  const h = await headers();
  const url = (path: string) => publicUrl(h, path) ?? path;
  const blocked = actions.length > 0 && !s.rehearsal;
  const test = s.test ?? null;

  if (!test) {
    return (
      <div className="hub test">
        <h1>{T.title}</h1>
        <Flash {...flash} />
        <p className="muted">{T.intro}</p>
        {s.rehearsal && (
          <section className="card form">
            <h2 className="f-wide">{T.oldTitle}</h2>
            <p className="muted f-wide">{T.oldNote}</p>
            <form action={stopTest}><ConfirmSubmit label={T.stop} question={T.stopConfirm} className="b b-danger" /></form>
          </section>
        )}
        {blocked ? <p className="flash" data-tone="warn">{R.blocked}</p> : !s.rehearsal && (
          <form action={startTest} className="card form test-new">
            <h2 className="f-wide">{T.newTitle}</h2>
            <label className="f">{T.teams}<input name="teams" type="number" inputMode="numeric" min={1} max={12} defaultValue={4} required /></label>
            <label className="f">{T.runners}<input name="runners" type="number" inputMode="numeric" min={1} max={16} defaultValue={6} required /></label>
            <label className="f">{T.referees}<input name="referees" type="number" inputMode="numeric" min={0} max={24} defaultValue={4} required /></label>
            <label className="f">{T.duration}
              <select name="minutes" defaultValue="60">
                {TEST_DURATIONS.map((m) => <option key={m} value={m}>{T.durations[m]}</option>)}
              </select>
            </label>
            <p className="muted f-wide">{T.refereesNote}</p>
            <fieldset className="f-wide test-start">
              <legend>{T.startLabel}</legend>
              <label><input type="radio" name="start" value="now" defaultChecked /> {T.startNow}</label>
              <label><input type="radio" name="start" value="later" /> {T.startLater}</label>
            </fieldset>
            <div className="form-foot f-wide"><SubmitButton className="b b-main">{T.go}</SubmitButton></div>
          </form>
        )}
        {blocked && (
          <form action={wipeRace} className="card form">
            <h2 className="f-wide">{R.wipe}</h2>
            <p className="muted f-wide">{R.wipeIntro(actions.length)}</p>
            <label className="f f-wide">{R.wipeType(s.name)}<input name="confirm" autoComplete="off" required /></label>
            <div className="form-foot f-wide"><button className="b b-danger">{R.wipe}</button></div>
          </form>
        )}
      </div>
    );
  }

  const now = Date.now();
  const race = computeRace(s, data.teams, actions, now);
  const teamById = new Map(data.teams.map((t) => [t.id, t]));
  const refs = data.referees.filter((r) => test.referees.includes(r.id) && r.active).sort((a, b) => a.sort - b.sort);
  const left = Math.max(0, s.endAt - Math.max(now, race.startedAt ?? s.startAt));

  return (
    <div className="hub test">
      <AutoRefresh ms={15_000} every={30_000} />
      <h1>{T.title}</h1>
      <Flash {...flash} />

      <section className="card test-live">
        <div>
          <h2>{T.running} <span className="hub-pill" data-status={race.status}>{fr.dash.status[race.status]}</span></h2>
          <p className="muted">
            {T.summary(test.teams.length, test.runners.length, test.referees.length)} · {T.times(hhmm(s.startAt), hhmm(s.endAt))}
            {race.status !== 'finished' && <> · {T.left(formatHm(left))}</>}
          </p>
        </div>
        <div className="hub-acts">
          <form action={restartTest}><ConfirmSubmit label={T.restart} question={T.restartConfirm} className="b b-line" /></form>
          <form action={stopTest}><ConfirmSubmit label={T.stop} question={T.stopConfirm} className="b b-danger" /></form>
        </div>
      </section>

      <CallPanel settings={s} started={race.startedAt !== null} now={now} back="/admin/test" />

      <h2>{T.linksTitle}</h2>
      <ul className="card test-links">
        {T.links.map(([label, path, note]) => (
          <li key={path}>
            <div><strong>{label}</strong> <span className="muted">{note}</span></div>
            <div className="hub-acts">
              <a className="b b-main" href={path} target="_blank" rel="noreferrer">{T.open} ↗</a>
              <CopyButton text={url(path)} label={fr.hub.copy} done={fr.hub.copied} />
            </div>
          </li>
        ))}
      </ul>

      <h2>{T.refsTitle}</h2>
      <p className="muted">{refs.length === 0 ? T.refsNone : T.refsNote}</p>
      <div className="test-refs">
        {refs.map((r) => {
          const team = teamById.get(r.teamId);
          const code = openSecret(r.codeSeal);
          if (!team || !code) return null;
          const link = url(`/arbitre/login?code=${code}`);
          const message = refereeMessage({ name: r.name, treadmill: team.treadmill, team: team.name, code, link });
          return (
            <article key={r.id} className="card test-ref" style={{ '--team': team.color } as React.CSSProperties}>
              <p className="test-ref-who"><strong>{r.name}</strong> <span className="muted">{fr.common.treadmill} {team.treadmill} · {team.name}</span></p>
              <p className="hub-code"><span className="muted">{T.code}</span> <span className="num">{code.slice(0, 3)} {code.slice(3)}</span></p>
              <p className="hub-url">{link.replace(/^https?:\/\//, '')}</p>
              <div className="hub-acts">
                <CopyButton text={link} label={T.copyLink} done={fr.hub.copied} className="b b-main" />
                <a className="b b-line" href={whatsappShare(message)} target="_blank" rel="noreferrer">{T.whatsapp}</a>
                <QrToggle src={`/qr?arbitre=${code}`} label={T.qr} hide={T.hideQr} alt={`QR ${r.name}`} />
              </div>
            </article>
          );
        })}
      </div>

      <details className="card test-advanced">
        <summary>{T.advanced}</summary>
        <p className="muted">{T.advancedNote}</p>
        <form action={startRehearsal} className="form">
          <label className="f">
            {R.where}
            <select name="point" defaultValue="half">
              {(Object.keys(R.points) as (keyof typeof R.points)[]).map((k) => <option key={k} value={k}>{R.points[k]}</option>)}
            </select>
          </label>
          <button className="b b-line">{T.advance}</button>
        </form>
      </details>
    </div>
  );
}
