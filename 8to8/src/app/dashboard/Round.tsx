import { fr } from '@/core/fr';
import { formatHm, formatKm } from '@/core/km';
import { HELD, IDLE_ALERT_MS, roundAt } from '@/core/rounds';
import { formatClock } from '@/core/time';
import { ConfirmSubmit, SubmitButton } from '../admin/Tools';
import { nudgeTeam, publishTeams } from './actions';
import type { DashboardData } from './data';

const R = fr.dash.round;
const hm = (at: number) => formatClock(at).slice(0, 5);

/**
 * Le tour de contrôle : pour chaque tapis, ce que l'arbitre a saisi depuis la dernière publication, et le
 * bouton qui le fait passer à l'écran public. Chaque bouton porte le numéro d'ordre vu par l'organisateur :
 * une saisie arrivée entre l'affichage et le clic attend la publication suivante.
 */
export function Round({ d }: { d: DashboardData }) {
  const { data, now, race, round } = d;
  if (race.startedAt === null || round.k === null) return <p className="muted">{R.notStarted}</p>;
  const s = data.settings;
  const at = roundAt(s, round.k);
  const next = roundAt(s, round.k + 1);
  const autoAt = s.autoPublishMin > 0 ? at + s.autoPublishMin * 60_000 : null;
  const withPending = round.rows.filter((r) => r.pendingCount > 0);
  const held = (r: (typeof round.rows)[number]) => r.reassigned || r.anomalies.some((k) => HELD.includes(k));
  const ready = withPending.filter((r) => !held(r));
  const missing = round.rows.filter((r) => !r.filled);
  const cut = (rows: typeof round.rows) => rows.map((r) => `${r.teamId}:${r.maxSeq}`).join(',');
  const proofs = new Set(data.proofs.map((p) => p.actionId));
  const refName = (a: { refereeId?: string | null; actor: 'admin' | 'referee' }) => data.referees.find((x) => x.id === a.refereeId)?.name ?? fr.dash.actor[a.actor];

  return (
    <section className="round">
      <div className="round-head">
        <div>
          <strong>{R.title(hm(at))}</strong>
          <span className="muted"> · {R.next(hm(next))}</span>
          <p className="muted">
            {R.filled(round.rows.length - missing.length, round.rows.length)}
            {autoAt !== null && withPending.length > 0 && (now < autoAt ? ` · ${R.autoAt(hm(autoAt))}` : ` · ${R.autoDone}`)}
            {data.settings.autoPublishMin === 0 && ` · ${R.autoOff}`}
          </p>
        </div>
        <div className="round-tools">
          <form action={publishTeams}>
            <input type="hidden" name="cut" value={cut(ready)} />
            {ready.length === 0 ? <button className="b b-main" disabled>{R.publishReady(0)}</button> : <SubmitButton className="b b-main">{R.publishReady(ready.length)}</SubmitButton>}
          </form>
          {withPending.length > ready.length && (
            <form action={publishTeams}>
              <input type="hidden" name="cut" value={cut(withPending)} />
              <ConfirmSubmit label={R.publishAll} question={R.publishAllAsk} className="b" />
            </form>
          )}
        </div>
      </div>

      <div className="card table-wrap">
        <table className="grid round-table">
          <thead>
            <tr><th>{fr.common.treadmill}</th><th>{R.state}</th><th>{R.last}</th><th className="r">{R.public}</th><th className="r">{R.pending}</th><th>{R.check}</th><th /></tr>
          </thead>
          <tbody>
            {round.rows.map((r) => {
              const t = d.teamById.get(r.teamId)!;
              const refs = data.referees.filter((x) => x.teamId === r.teamId && x.active);
              const idle = r.idleMs !== null && r.idleMs >= IDLE_ALERT_MS && now < race.endAt;
              const last = r.lastReading;
              return (
                <tr key={r.teamId} data-state={r.filled ? 'ok' : 'wait'}>
                  <td>
                    <i className="dot" style={{ background: t.color }} /><b>{t.treadmill}</b> · {t.name}
                    <small className="muted round-refs">{refs.length ? refs.map((x) => x.name).join(', ') : R.noReferee}</small>
                  </td>
                  <td>
                    <span className="round-pill" data-ok={r.filled}>{r.filled ? R.done : R.waiting}</span>
                    {idle && <span className="chip-warn">{R.idle(formatHm(r.idleMs as number))}</span>}
                  </td>
                  <td>
                    {last ? (
                      <>
                        <span className="num">{hm(last.at)} · {formatKm(last.dam)} {fr.common.km}</span>
                        <small className="muted"> {refName(last)}</small>
                        {proofs.has(last.id) && <a className="tag" href={`/preuve/${last.id}`} target="_blank" rel="noreferrer">{R.photo}</a>}
                      </>
                    ) : '—'}
                  </td>
                  <td className="r num">{formatKm(d.published.teams[r.teamId]?.totalDam ?? 0)}</td>
                  <td className="r num strong">{r.pendingCount > 0 ? `${r.deltaDam >= 0 ? '+' : ''}${formatKm(r.deltaDam)}` : '—'}</td>
                  <td>
                    {r.anomalies.map((k) => <span key={k} className="chip-warn">{fr.referee.anomaly[k]}</span>)}
                    {r.reassigned && <span className="chip-warn">{R.reassigned}</span>}
                    {r.pendingCount > 0 && !held(r) && r.anomalies.length === 0 && <span className="muted">{R.clean}</span>}
                  </td>
                  <td className="round-act">
                    {r.pendingCount > 0 && (
                      <form action={publishTeams}>
                        <input type="hidden" name="cut" value={`${r.teamId}:${r.maxSeq}`} />
                        {held(r) ? <ConfirmSubmit label={R.publishAnyway} question={R.publishAnywayAsk(t.name)} className="b" /> : <SubmitButton className="b b-main">{R.publish}</SubmitButton>}
                      </form>
                    )}
                    <a className="b b-text" href={`/arbitre?tapis=${r.teamId}`} target="_blank" rel="noreferrer">{R.fix}</a>
                    {!r.filled && (
                      <form action={nudgeTeam} className="round-nudge">
                        <input type="hidden" name="teamId" value={r.teamId} />
                        <select name="text" aria-label={R.nudgeAny} defaultValue="">
                          <option value="">{R.nudgeAny}</option>
                          {R.nudgePresets.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                        <SubmitButton className="b b-text">{R.nudge}</SubmitButton>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {d.lastPublishAt !== null && <p className="muted">{R.lastPublish(hm(d.lastPublishAt))}</p>}
    </section>
  );
}
