import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import { Flash, type FlashParams } from '../../Flash';
import { startRehearsal, wipeRace } from './actions';

const R = fr.rehearsal;

export default async function Repetition({ searchParams }: { searchParams: FlashParams }) {
  const flash = await searchParams;
  const { settings, actions } = await getStore().load();
  const blocked = actions.length > 0 && !settings.rehearsal;

  return (
    <>
      <h1>{fr.admin.nav.rehearsal}</h1>
      <p className="muted">{R.intro}</p>
      <Flash {...flash} />
      {settings.rehearsal && <p className="flash" data-tone="warn">{R.on}</p>}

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
      {actions.length === 0 && !settings.rehearsal ? <p className="muted">{R.empty}</p> : (
        <form action={wipeRace} className="card form">
          <p className="muted f-wide">{R.wipeIntro(actions.length)}</p>
          <label className="f f-wide">{R.wipeType(settings.name)}<input name="confirm" autoComplete="off" required /></label>
          <div className="form-foot f-wide"><button className="b b-danger">{R.wipe}</button></div>
        </form>
      )}
    </>
  );
}
