import { fr } from '@/core/fr';
import { formatDuration, formatKm } from '@/core/km';
import { minRunMs } from '@/core/stats';
import { getStore } from '@/core/store';
import { epochToWall, formatClock, offsetLabel } from '@/core/time';
import { saveBrand, saveSecrets, saveSettings } from '../../actions';
import { Flash, type FlashParams } from '../../Flash';
import { startRehearsal, wipeRace } from '../repetition/actions';
import { ImageField } from '../../ImageField';

const T = fr.admin.settings;
const R = fr.rehearsal;

export default async function Reglages({ searchParams }: { searchParams: FlashParams }) {
  const flash = await searchParams;
  const { settings: s, actions } = await getStore().load();
  const blocked = actions.length > 0 && !s.rehearsal;
  const share = (n: number) => formatDuration(minRunMs(s, n)).replace(/:\d\d$/, '');
  const start = epochToWall(s.startAt);
  const end = epochToWall(s.endAt);
  const km = (dam: number) => formatKm(dam).replace(/,00$/, '');

  return (
    <>
      <h1>{fr.admin.nav.settings}</h1>
      <Flash {...flash} />
      <form action={saveSettings} className="card form">
        <h2 className="f-wide">{T.event}</h2>
        <label className="f f-wide">{T.name}<input name="name" defaultValue={s.name} maxLength={40} required /></label>
        <p className="muted f-wide">{T.nowIs(formatClock(Date.now()).slice(0, 5), offsetLabel())}</p>
        <label className="f">{T.date}<input type="date" name="date" defaultValue={start.date} required /></label>
        <label className="f">{T.start} <small>({T.tz})</small><input type="time" name="start" defaultValue={start.time} required /></label>
        <label className="f">{T.end} <small>({T.tz})</small><input type="time" name="end" defaultValue={end.time} required /></label>

        <h2 className="f-wide">{T.limits}</h2>
        <label className="f">{T.minTeam}<input name="minTeamSize" inputMode="numeric" defaultValue={s.minTeamSize} required /></label>
        <label className="f">{T.maxTeam}<input name="maxTeamSize" inputMode="numeric" defaultValue={s.maxTeamSize} required /></label>
        <label className="f">{T.maxSpeed}<input name="maxSpeedKmh" inputMode="numeric" defaultValue={s.maxSpeedKmh} required /></label>
        <label className="f">{T.maxJump}<input name="maxJumpKm" inputMode="decimal" defaultValue={km(s.maxJumpDam)} required /></label>
        <label className="f">{T.milestone}<input name="milestoneKm" inputMode="decimal" defaultValue={km(s.milestoneDam)} required /></label>

        <h2 className="f-wide">{T.rounds}</h2>
        <label className="f">{T.roundMin}<input name="roundMin" inputMode="numeric" defaultValue={s.roundMin} required /></label>
        <label className="f">{T.autoPublish}<input name="autoPublishMin" inputMode="numeric" defaultValue={s.autoPublishMin} required /></label>
        <label className="f">
          {T.proof}
          <select name="proof" defaultValue={s.proof}>
            <option value="asked">{T.proofAsked}</option>
            <option value="required">{T.proofRequired}</option>
            <option value="off">{T.proofOff}</option>
          </select>
        </label>

        <h2 className="f-wide">{T.balance}</h2>
        <label className="f">{T.minShare}<input name="minSharePct" inputMode="numeric" defaultValue={s.balance.minSharePct} required /></label>
        <label className="f">{T.notRunAfter}<input name="notRunAfterMin" inputMode="numeric" defaultValue={s.balance.notRunAfterMin} required /></label>
        <p className="muted f-wide">{T.minShareNote(s.balance.minSharePct, share(6), share(7), share(8))}</p>
        <div className="form-foot f-wide"><button className="b b-main">{fr.common.save}</button></div>
      </form>

      <form action={saveBrand} className="card form">
        <h2 className="f-wide">{T.brand}</h2>
        <p className="muted f-wide">{T.brandNote}</p>
        <ImageField name="asics" currentId={s.brand.asicsId} mode="logo" label={T.asics} fallback="/brand/asics-navy.png" />
        <ImageField name="planet" currentId={s.brand.planetId} mode="logo" label={T.planet} fallback="/brand/planet-sport-black.png" />
        <div className="form-foot f-wide"><button className="b b-main">{fr.common.save}</button></div>
      </form>

      <form action={saveSecrets} className="card form">
        <h2 className="f-wide">{T.access}</h2>
        <p className="muted f-wide">{T.keep}</p>
        <p className="muted f-wide">{T.refereeCodes}</p>
        <label className="f">{T.adminPassword}<input name="admin" type="password" autoComplete="new-password" minLength={4} /></label>
        <div className="form-foot f-wide"><button className="b b-main">{fr.common.save}</button></div>
      </form>

      <h1 id="test">{R.title}</h1>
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
    </>
  );
}
