import { fr } from '@/core/fr';
import type { Team } from '@/core/types';
import { saveTeam } from './actions';
import { TEAM_COLORS } from './colors';
import { ImageField } from './ImageField';
import { SubmitButton } from './Tools';

const T = fr.admin.teams;

export function TeamForm({ team, nextTreadmill, usedColors }: { team?: Team; nextTreadmill: number; usedColors: string[] }) {
  const color = team?.color ?? TEAM_COLORS.find((c) => !usedColors.includes(c)) ?? TEAM_COLORS[0];
  return (
    <form action={saveTeam} className="card form">
      {team && <input type="hidden" name="id" value={team.id} />}
      <label className="f f-wide">
        {T.name}
        <input name="name" defaultValue={team?.name} maxLength={40} required />
      </label>
      <label className="f">
        {T.treadmill}
        <input name="treadmill" inputMode="numeric" defaultValue={team?.treadmill ?? nextTreadmill} required />
      </label>
      <label className="f">
        {T.captain}
        <input name="captain" defaultValue={team?.captain} maxLength={60} />
      </label>
      <fieldset className="f f-wide swatches">
        <legend>{T.color}</legend>
        {TEAM_COLORS.map((c) => (
          <label key={c} style={{ background: c }} title={c}>
            <input type="radio" name="color" value={c} defaultChecked={c === color} />
          </label>
        ))}
        {!TEAM_COLORS.includes(color) && (
          <label style={{ background: color }} title={color}>
            <input type="radio" name="color" value={color} defaultChecked />
          </label>
        )}
      </fieldset>
      <div className="f-wide">
        <ImageField name="logo" currentId={team?.logoId ?? null} mode="logo" label={T.logo} />
      </div>
      <div className="form-foot f-wide">
        <SubmitButton className="b b-main">{team ? fr.common.save : T.add}</SubmitButton>
      </div>
    </form>
  );
}
