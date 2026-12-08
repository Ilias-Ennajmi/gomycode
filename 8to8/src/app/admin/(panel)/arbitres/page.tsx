import Link from 'next/link';
import { cookies } from 'next/headers';
import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import { Flash } from '../../Flash';
import { createReferee, deleteReferee, regenerateCode, setRefereeActive, updateReferee } from './actions';

const A = fr.admin.referees;

export default async function Arbitres({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; shown?: string }> }) {
  const q = await searchParams;
  const { teams, referees, actions } = await getStore().load();
  const list = teams.filter((t) => !t.archived).sort((a, b) => a.sort - b.sort);
  const [shownId, code] = (q.shown ? ((await cookies()).get('e8_code')?.value ?? '') : '').split(':');
  const shown = /^\d{6}$/.test(code ?? '') ? referees.find((r) => r.id === shownId) : undefined;
  const used = new Set(actions.map((a) => a.refereeId).filter(Boolean));

  return (
    <>
      <h1>{fr.admin.nav.referees}</h1>
      <p className="muted">{A.intro}</p>
      <Flash ok={q.ok} err={q.err} />
      {referees.some((r) => r.active) && <p><Link className="b b-line" href="/admin/arbitres/cartes">{A.cards.open}</Link></p>}

      {shown && (
        <section className="card code-card" role="status">
          <div>
            <h2>{A.codeFor(shown.name)}</h2>
            <p className="code-big num">{code}</p>
            <p className="muted">{A.codeNote}</p>
          </div>
          <img src={`/qr?arbitre=${code}`} alt={A.qrAlt} width={180} height={180} />
        </section>
      )}

      {list.length === 0 && <p className="flash" data-tone="warn">{A.needTeams}</p>}
      {list.map((t) => {
        const mine = referees.filter((r) => r.teamId === t.id).sort((a, b) => a.sort - b.sort);
        return (
          <section key={t.id} className="card ref-team" style={{ '--team': t.color } as React.CSSProperties}>
            <h2><span className="team-no">{fr.common.treadmill} {t.treadmill}</span> {t.name}</h2>
            {mine.length === 0 && <p className="chip-warn">{A.none}</p>}
            {mine.map((r) => (
              <div key={r.id} className="ref-row" data-off={!r.active}>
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
                  {!r.active && <span className="chip-warn">{A.off}</span>}
                  <form action={regenerateCode}><input type="hidden" name="id" value={r.id} /><button className="b b-text">{A.regenerate}</button></form>
                  <form action={setRefereeActive}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="active" value={r.active ? '0' : '1'} />
                    <button className="b b-text">{r.active ? A.deactivate : A.activate}</button>
                  </form>
                  {!used.has(r.id) && <form action={deleteReferee}><input type="hidden" name="id" value={r.id} /><button className="b b-text b-danger-text">{fr.common.delete}</button></form>}
                </div>
              </div>
            ))}
            <form action={createReferee} className="ref-edit ref-new">
              <input type="hidden" name="teamId" value={t.id} />
              <label className="f">{A.newName}<input name="name" maxLength={40} required placeholder={A.placeholder} /></label>
              <button className="b b-main">{A.add}</button>
            </form>
          </section>
        );
      })}
      <p className="muted">{A.foot}</p>
    </>
  );
}
