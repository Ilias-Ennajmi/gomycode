import Link from 'next/link';
import { headers } from 'next/headers';
import { fr } from '@/core/fr';
import { refereeMessage, whatsappShare } from '@/core/hub';
import { publicUrl } from '@/core/origin';
import { openSecret } from '@/core/session';
import { getStore } from '@/core/store';
import type { Referee, Team } from '@/core/types';
import { Flash, type FlashParams } from '../../Flash';
import { ConfirmSubmit, CopyButton } from '../../Tools';
import { createReferee, deleteReferee, regenerateCode, setRefereeActive, updateReferee } from './actions';
import '../jour-j/jourj.css';

const A = fr.admin.referees;
const H = fr.hub;

/** La gestion des arbitres : par tapis, chaque arbitre avec son code, son QR code et son message WhatsApp. */
export default async function Arbitres({ searchParams }: { searchParams: FlashParams }) {
  const flash = await searchParams;
  const { teams, referees, actions } = await getStore().load();
  const list = teams.filter((t) => !t.archived).sort((a, b) => a.treadmill - b.treadmill);
  const used = new Set(actions.map((a) => a.refereeId).filter(Boolean));
  const h = await headers();
  const url = (path: string) => publicUrl(h, path) ?? path;
  const inactive = referees.filter((r) => !r.active).sort((a, b) => a.name.localeCompare(b.name));
  const teamOf = new Map(teams.map((t) => [t.id, t]));

  const Edit = ({ r }: { r: Referee }) => (
    <details className="ref-more">
      <summary>{H.edit}</summary>
      <div className="ref-more-body">
        <form action={updateReferee} className="ref-edit">
          <input type="hidden" name="id" value={r.id} />
          <label className="f">{A.name}<input name="name" defaultValue={r.name} maxLength={40} required /></label>
          <label className="f">
            {fr.common.treadmill}
            <select name="teamId" defaultValue={r.teamId}>
              {list.map((x) => <option key={x.id} value={x.id}>{x.treadmill} · {x.name}</option>)}
            </select>
          </label>
          <button className="b">{fr.common.save}</button>
        </form>
        <div className="ref-tools">
          <form action={setRefereeActive}>
            <input type="hidden" name="id" value={r.id} /><input type="hidden" name="active" value={r.active ? '0' : '1'} />
            <button className="b b-text">{r.active ? A.deactivate : A.activate}</button>
          </form>
          {!used.has(r.id) && <form action={deleteReferee}><input type="hidden" name="id" value={r.id} /><button className="b b-text b-danger-text">{fr.common.delete}</button></form>}
        </div>
      </div>
    </details>
  );

  const Row = ({ r, team }: { r: Referee; team: Team }) => {
    const code = openSecret(r.codeSeal);
    const link = code ? url(`/arbitre/login?code=${code}`) : '';
    const message = code ? refereeMessage({ name: r.name, treadmill: team.treadmill, team: team.name, code, link }) : '';
    return (
      <div id={`arbitre-${r.id}`} className="hub-ref">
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
              <ConfirmSubmit label={H.newCode} question={H.newCodeConfirm} className={code ? 'b b-text' : 'b b-line'} />
            </form>
          </div>
          <Edit r={r} />
        </div>
      </div>
    );
  };

  return (
    <div className="hub">
      <h1>{fr.admin.nav.referees}</h1>
      <p className="muted">{A.intro} {H.refsNote}</p>
      <Flash {...flash} />
      {referees.some((r) => r.active) && <p className="hub-acts"><Link className="b b-line" href="/admin/arbitres/cartes">{H.refsCards}</Link></p>}

      {list.length === 0 && <p className="flash" data-tone="warn">{A.needTeams}</p>}
      {list.map((t) => {
        const mine = referees.filter((r) => r.teamId === t.id && r.active).sort((a, b) => a.sort - b.sort);
        return (
          <section key={t.id} className="card hub-team" style={{ '--team': t.color } as React.CSSProperties}>
            <h2 className="hub-team-title"><span className="team-no">{fr.common.treadmill} {t.treadmill}</span> {t.name}</h2>
            {mine.length === 0 && <p className="chip-warn">{A.none}</p>}
            {mine.map((r) => <Row key={r.id} r={r} team={t} />)}
            <form action={createReferee} className="ref-edit ref-new">
              <input type="hidden" name="teamId" value={t.id} />
              <label className="f">{A.newName}<input name="name" maxLength={40} required placeholder={A.placeholder} /></label>
              <button className="b b-main">{A.add}</button>
            </form>
          </section>
        );
      })}

      {inactive.length > 0 && (
        <section>
          <h2>{H.inactiveTitle}</h2>
          <div className="card">
            {inactive.map((r) => (
              <div key={r.id} id={`arbitre-${r.id}`} className="ref-row" data-off>
                <span><strong>{r.name}</strong> <span className="muted">· {fr.common.treadmill} {teamOf.get(r.teamId)?.treadmill ?? '?'}</span></span>
                <div className="ref-tools">
                  <form action={setRefereeActive}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="active" value="1" />
                    <button className="b b-text">{A.activate}</button>
                  </form>
                  {!used.has(r.id) && <form action={deleteReferee}><input type="hidden" name="id" value={r.id} /><button className="b b-text b-danger-text">{fr.common.delete}</button></form>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      <p className="muted">{A.foot}</p>
    </div>
  );
}
