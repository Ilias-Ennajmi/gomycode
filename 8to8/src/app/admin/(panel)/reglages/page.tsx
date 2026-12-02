import { fr } from '@/core/fr';
import { formatKm } from '@/core/km';
import { getStore } from '@/core/store';
import { epochToWall, formatClock, offsetLabel } from '@/core/time';
import { saveBrand, saveSecrets, saveSettings } from '../../actions';
import { Flash, type FlashParams } from '../../Flash';
import { ImageField } from '../../ImageField';

const T = fr.admin.settings;

export default async function Reglages({ searchParams }: { searchParams: FlashParams }) {
  const flash = await searchParams;
  const { settings: s } = await getStore().load();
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

        <h2 className="f-wide">{T.balance}</h2>
        <label className="f">{T.maxShare}<input name="maxSharePct" inputMode="numeric" defaultValue={s.balance.maxSharePct} required /></label>
        <label className="f">{T.notRunAfter}<input name="notRunAfterMin" inputMode="numeric" defaultValue={s.balance.notRunAfterMin} required /></label>
        <label className="f">{T.minKm}<input name="minKm" inputMode="decimal" defaultValue={km(s.balance.minDam)} required /></label>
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
        <label className="f">{T.refereePin}<input name="referee" type="password" inputMode="numeric" autoComplete="new-password" minLength={4} /></label>
        <label className="f">{T.adminPassword}<input name="admin" type="password" autoComplete="new-password" minLength={4} /></label>
        <div className="form-foot f-wide"><button className="b b-main">{fr.common.save}</button></div>
      </form>
    </>
  );
}
