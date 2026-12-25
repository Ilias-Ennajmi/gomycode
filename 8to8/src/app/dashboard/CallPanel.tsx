import { fr } from '@/core/fr';
import { MANUAL_CALL_DELAY_MS, callsBetween } from '@/core/rounds';
import { formatClock } from '@/core/time';
import type { Settings } from '@/core/types';
import { ConfirmSubmit, SubmitButton } from '../admin/Tools';
import { callNow, setCallEvery } from './actions';

const C = fr.dash.call;
const EVERY = [1, 2, 3, 5, 10, 15, 20, 30];

/** Appel aux arbitres : l'intervalle des appels et un appel tout de suite, avec un message. Sur le tableau de bord et la page Test. */
export function CallPanel({ settings, started, now, back }: { settings: Settings; started: boolean; now: number; back: '/dashboard' | '/admin/test' }) {
  const next = callsBetween(settings, now + 1, settings.endAt)[0] ?? null;
  const manual = settings.call && settings.call.at > now - 60_000 ? settings.call : null;
  const options = EVERY.includes(settings.roundMin) ? EVERY : [...EVERY, settings.roundMin].sort((a, b) => a - b);
  return (
    <section className="card call-panel" id="appel">
      <h2>{C.heading}</h2>
      <p className="call-next">
        <strong>{!started ? C.notStarted : next ? C.next(formatClock(next.at)) : C.none}</strong>
        {manual && <span className="muted"> · {C.manual(formatClock(manual.at), manual.text)}</span>}
      </p>
      <div className="call-forms">
        <form action={setCallEvery} className="call-every">
          <input type="hidden" name="back" value={back} />
          <label>
            {C.every}{' '}
            <select name="roundMin" defaultValue={settings.roundMin}>
              {options.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>{' '}
            {C.everyUnit}
          </label>
          <SubmitButton className="b b-line">{C.everySave}</SubmitButton>
        </form>
        <form action={callNow} className="call-now">
          <input type="hidden" name="back" value={back} />
          <label className="f">{C.text}<input name="text" maxLength={140} placeholder={C.textHint} /></label>
          {!started || now + MANUAL_CALL_DELAY_MS >= settings.endAt
            ? <button className="b b-main" disabled>📣 {C.now}</button>
            : <ConfirmSubmit label={`📣 ${C.now}`} question={C.nowAsk} className="b b-main" />}
          <small className="muted">{C.nowNote}</small>
        </form>
      </div>
      <details className="call-how"><summary>{C.how}</summary><p className="muted">{C.intro}</p></details>
      {back === '/admin/test' && <p className="muted">{C.testNote}</p>}
    </section>
  );
}
