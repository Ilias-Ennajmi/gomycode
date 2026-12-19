import { requireRole } from '@/core/session';
import Link from 'next/link';
import { headers } from 'next/headers';
import { fr } from '@/core/fr';
import { refereeMessage, whatsappShare } from '@/core/hub';
import { publicUrl } from '@/core/origin';
import { openSecret } from '@/core/session';
import { getStore } from '@/core/store';
import type { Referee, Team } from '@/core/types';
import { Flash, type FlashParams } from '../../Flash';
import { ConfirmSubmit, CopyButton, SubmitButton } from '../../Tools';
import { createReferee, deleteReferee, putOnDuty, regenerateCode, setRefereeActive, swapReferees, updateReferee } from './actions';
import { onDuty, refereeTeamIds } from '@/core/referees';
import { Avatar } from '@/app/Avatar';
import './arbitres.css';
import '../jour-j/jourj.css';

const A = fr.admin.referees;
const H = fr.hub;

/** La gestion des arbitres : par tapis, chaque arbitre avec son code, son QR code et son message WhatsApp. */
export default async function Arbitres({ searchParams }: { searchParams: FlashParams }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const flash = await searchParams;
  const { teams, referees, actions } = await getStore().load();
  const list = teams.filter((t) => !t.archived).sort((a, b) => a.treadmill - b.treadmill);
  const used = new Set(actions.map((a) => a.refereeId).filter(Boolean));
  const h = await headers();
  const url = (path: string) => publicUrl(h, path) ?? path;
  const inactive = referees.filter((r) => !r.active).sort((a, b) => a.name.localeCompare(b.name));
  const teamOf = new Map(teams.map((t) => [t.id, t]));

  /** Fiche modifiable directement : nom, tapis, tapis de secours, code choisi. Un seul bouton Enregistrer. */
  const Edit = ({ r }: { r: Referee }) => (
    <div className="ref-more-body">
      <form action={updateReferee} className="ref-edit ref-form">
        <input type="hidden" name="id" value={r.id} />
        <label className="f">{A.name}<input name="name" defaultValue={r.name} maxLength={40} required /></label>
        <label className="f">
          {fr.common.treadmill}
          <select name="teamId" defaultValue={r.teamId}>
            {list.map((x) => <option key={x.id} value={x.id}>{x.treadmill} · {x.name}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" name="reserve" value="1" defaultChecked={!!r.reserve} /> {A.reserveBox}</label>
        <label className="f">{A.code}<input name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} placeholder={A.codeKeep} autoComplete="off" /></label>
        {list.length > 1 && (
          <fieldset className="ref-extra">
            <legend>{A.extra}</legend>
            {list.filter((x) => x.id !== r.teamId).map((x) => (
              <label key={x.id} className="check"><input type="checkbox" name="extra" value={x.id} defaultChecked={(r.extraTeamIds ?? []).includes(x.id)} /> {fr.common.treadmill} {x.treadmill} · {x.name}</label>
            ))}
            <small className="muted">{A.extraNote}</small>
          </fieldset>
        )}
        <SubmitButton className="b b-main">{fr.common.save}</SubmitButton>
      </form>
      <div className="ref-tools">
        <form action={setRefereeActive}>
          <input type="hidden" name="id" value={r.id} /><input type="hidden" name="active" value={r.active ? '0' : '1'} />
          <button className="b b-text">{r.active ? A.deactivate : A.activate}</button>
        </form>
        {!used.has(r.id) && <form action={deleteReferee}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit label={fr.common.delete} question={fr.common.deleteAsk(r.name)} className="b b-text b-danger-text" /></form>}
      </div>
    </div>
  );

  const holderOf = (teamId: string) => onDuty(referees, actions, teamId);
  const coveredBy = (r: Referee) => refereeTeamIds(r).map((id) => teamOf.get(id)).filter((t): t is Team => !!t && !t.archived);
  const titulars = referees.filter((r) => r.active && !r.reserve);
  const subs = referees.filter((r) => r.active && r.reserve).sort((a, b) => (teamOf.get(a.teamId)?.treadmill ?? 0) - (teamOf.get(b.teamId)?.treadmill ?? 0) || a.sort - b.sort);
  const onDutyCount = list.filter((t) => holderOf(t.id)).length;

  /** Une carte arbitre, comme une carte équipe : logo, tapis, nom, statut, code et actions. */
  const Card = ({ r, team }: { r: Referee; team: Team }) => {
    const code = openSecret(r.codeSeal);
    const link = code ? url(`/arbitre/login?code=${code}`) : '';
    const message = code ? refereeMessage({ name: r.name, treadmill: team.treadmill, team: team.name, code, link }) : '';
    const tapis = coveredBy(r);
    const holding = tapis.filter((t) => holderOf(t.id) === r.id);
    const [first, ...rest] = r.name.split(' ');
    return (
      <article id={`arbitre-${r.id}`} className="refc" data-reserve={!!r.reserve || undefined} style={{ '--team': team.color } as React.CSSProperties}>
        <header className="refc-head">
          <Avatar photoId={null} firstName={first ?? ''} lastName={rest.join(' ')} color={r.reserve ? '#5b5d7c' : team.color} size={48} />
          <div className="refc-id">
            <strong className="refc-name">{r.name}</strong>
            <span className="refc-role">{r.reserve ? `⇄ ${A.reserveTag}` : `★ ${A.titularTag}`}</span>
          </div>
          <span className="refc-state" data-on={holding.length > 0 || undefined}>{holding.length > 0 ? `● ${A.onDuty}` : `◌ ${A.standby}`}</span>
        </header>
        <ul className="refc-tapis">
          {tapis.map((t) => (
            <li key={t.id} style={{ '--team': t.color } as React.CSSProperties} data-held={holderOf(t.id) === r.id || undefined}>
              {t.logoId ? <img src={`/img/${t.logoId}`} alt="" /> : <i aria-hidden>{t.name.slice(0, 1)}</i>}
              <span><b>{fr.common.treadmill} {t.treadmill}</b> {t.name}</span>
              {holderOf(t.id) !== r.id && (
                <form action={putOnDuty}>
                  <input type="hidden" name="teamId" value={t.id} /><input type="hidden" name="holderId" value={r.id} />
                  <ConfirmSubmit label={A.putOn} question={fr.dash.dutyAsk(r.name, t.treadmill, referees.find((x) => x.id === holderOf(t.id))?.name ?? null)} className="b b-text" />
                </form>
              )}
            </li>
          ))}
        </ul>
        <div className="refc-code">
          {code ? <><span className="muted">🔑 {H.code}</span> <span className="num">{code.slice(0, 3)} {code.slice(3)}</span></> : <span className="chip-warn">{H.unknown}</span>}
        </div>
        <div className="hub-acts">
          {code && <a className="b b-main" href={whatsappShare(message)} target="_blank" rel="noreferrer">{H.whatsapp}</a>}
          {code && <CopyButton text={message} label={H.copyMessage} done={H.copied} />}
          <form action={regenerateCode}>
            <input type="hidden" name="id" value={r.id} />
            <ConfirmSubmit label={H.newCode} question={H.newCodeConfirm} className={code ? 'b b-text' : 'b b-line'} />
          </form>
        </div>
        <form action={swapReferees} className="refc-swap">
          <input type="hidden" name="id" value={r.id} />
          <label>
            <span>⇄ {A.swapLabel}</span>
            <select name="withId" required defaultValue="">
              <option value="" disabled>{A.swapPick}</option>
              {referees.filter((x) => x.active && x.id !== r.id).sort((x, y) => Number(!!x.reserve) - Number(!!y.reserve) || (teamOf.get(x.teamId)?.treadmill ?? 0) - (teamOf.get(y.teamId)?.treadmill ?? 0)).map((x) => (
                <option key={x.id} value={x.id}>{x.name} · {fr.common.treadmill} {teamOf.get(x.teamId)?.treadmill ?? '?'}{x.reserve ? ` (${A.reserveTag})` : ''}</option>
              ))}
            </select>
          </label>
          <ConfirmSubmit label={A.swapGo} question={A.swapAsk(r.name)} className="b b-line" />
        </form>
        <div className="refc-more">
          {code && (
            <details className="refc-qrbox">
              <summary className="b b-line">▦ {A.showQr}</summary>
              <img className="refc-qr" src={`/qr?arbitre=${code}`} alt={`QR ${r.name}`} width={240} height={240} loading="lazy" />
              <small className="muted">{A.qrHow}</small>
            </details>
          )}
          <details>
            <summary>{A.edit}</summary>
            <Edit r={r} />
          </details>
        </div>
      </article>
    );
  };

  return (
    <div className="hub refs">
      <h1>{fr.admin.nav.referees}</h1>
      <p className="muted">{A.intro} {H.refsNote}</p>
      <Flash {...flash} />
      <div className="refs-stats">
        <div className="refs-stat"><span>★ {A.statTitular}</span><strong className="num">{list.filter((t) => titulars.some((r) => r.teamId === t.id)).length}/{list.length}</strong></div>
        <div className="refs-stat"><span>⇄ {A.statReserve}</span><strong className="num">{subs.length}</strong></div>
        <div className="refs-stat"><span>● {A.statOnDuty}</span><strong className="num">{onDutyCount}/{list.length}</strong></div>
        {referees.some((r) => r.active) && <Link className="b b-line" href="/admin/arbitres/cartes">{H.refsCards}</Link>}
      </div>

      {list.length === 0 && <p className="flash" data-tone="warn">{A.needTeams}</p>}

      <h2>★ {A.blockTitular}</h2>
      <div className="refc-grid">
        {list.map((t) => {
          const mine = titulars.filter((r) => r.teamId === t.id).sort((a, b) => a.sort - b.sort);
          return mine.length > 0
            ? mine.map((r) => <Card key={r.id} r={r} team={t} />)
            : (
              <article key={t.id} className="refc refc-empty" style={{ '--team': t.color } as React.CSSProperties}>
                <span><b>{fr.common.treadmill} {t.treadmill}</b> {t.name}</span>
                <span className="chip-warn">{A.noTitular}</span>
              </article>
            );
        })}
      </div>

      <h2>⇄ {A.blockReserve}</h2>
      {subs.length === 0 ? <p className="muted">{A.noReserve}</p> : (
        <div className="refc-grid">
          {subs.map((r) => { const t = teamOf.get(r.teamId); return t ? <Card key={r.id} r={r} team={t} /> : null; })}
        </div>
      )}

      {list.length > 0 && (
        <section className="card refs-add">
          <h2>{A.addTitle}</h2>
          <form action={createReferee} className="ref-edit ref-new">
            <label className="f">{A.newName}<input name="name" maxLength={40} required placeholder={A.placeholder} /></label>
            <label className="f">
              {fr.common.treadmill}
              <select name="teamId">{list.map((x) => <option key={x.id} value={x.id}>{x.treadmill} · {x.name}</option>)}</select>
            </label>
            <label className="check"><input type="checkbox" name="reserve" value="1" /> {A.reserveBox}</label>
            <SubmitButton className="b b-main">{A.add}</SubmitButton>
          </form>
          <p className="muted">{A.addNote}</p>
        </section>
      )}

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
                  {!used.has(r.id) && <form action={deleteReferee}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit label={fr.common.delete} question={fr.common.deleteAsk(r.name)} className="b b-text b-danger-text" /></form>}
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
