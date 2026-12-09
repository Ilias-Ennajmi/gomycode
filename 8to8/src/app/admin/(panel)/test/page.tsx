import Link from 'next/link';
import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import { Flash, type FlashParams } from '../../Flash';
import { startRehearsal, wipeRace } from '../repetition/actions';

const R = fr.rehearsal;

/** Le banc d'essai : remplir la course avec des relevés fictifs, essayer chaque écran, puis tout vider. */
export default async function Test({ searchParams }: { searchParams: FlashParams }) {
  const flash = await searchParams;
  const { settings: s, actions } = await getStore().load();
  const blocked = actions.length > 0 && !s.rehearsal;

  return (
    <>
      <h1>{R.title}</h1>
      <Flash {...flash} />
      <p className="muted">{R.intro}</p>
      {s.rehearsal && <p className="flash" data-tone="warn">{R.on}</p>}
      <h2>{R.fill}</h2>
      {blocked ? <p className="flash" data-tone="warn">{R.blocked}</p> : (
        <form action={startRehearsal} className="card form">
          <label className="f f-wide">
            {R.where}
            <select name="point" defaultValue="h3">
              {(Object.keys(R.points) as (keyof typeof R.points)[]).map((k) => <option key={k} value={k}>{R.points[k]}</option>)}
            </select>
          </label>
          <div className="form-foot f-wide"><button className="b b-main">{R.start}</button></div>
        </form>
      )}
      <h2>{R.wipe}</h2>
      {actions.length === 0 && !s.rehearsal ? <p className="muted">{R.empty}</p> : (
        <form action={wipeRace} className="card form">
          <p className="muted f-wide">{R.wipeIntro(actions.length)}</p>
          <label className="f f-wide">{R.wipeType(s.name)}<input name="confirm" autoComplete="off" required /></label>
          <div className="form-foot f-wide"><button className="b b-danger">{R.wipe}</button></div>
        </form>
      )}

      {s.rehearsal && (
        <>
          <h2>{R.tryTitle}</h2>
          <ul className="card test-try">
            {R.tryList.map(([label, href, note]) => (
              <li key={href}><Link className="b b-line" href={href} target={href === '/ecran' ? '_blank' : undefined}>{label}</Link> <span className="muted">{note}</span></li>
            ))}
          </ul>
          <p className="muted">{R.after}</p>
        </>
      )}
    </>
  );
}
