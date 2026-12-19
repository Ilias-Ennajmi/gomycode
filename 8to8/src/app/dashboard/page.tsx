import { AdjustSubmit } from './AdjustSubmit';
import { fr } from '@/core/fr';
import { formatDuration, formatHm, formatKm, formatPace } from '@/core/km';
import { Flash, type FlashParams } from '../admin/Flash';
import { addAdjustment, setDutyFromDashboard } from './actions';
import { ConfirmSubmit } from '../admin/Tools';
import { podiumPhase, type PodiumPhase } from '@/core/podium';
import { pendingActions } from '@/core/publish';
import { covers, onDuty } from '@/core/referees';
import { jumpPodium, startPodium, stopPodium } from '../admin/(panel)/regie/actions';
import { Alarm } from './Alarm';
import { AutoRefresh } from './AutoRefresh';
import { Balance } from './Balance';
import { CallPanel } from './CallPanel';
import { loadDashboard } from './data';
import { Round } from './Round';
import { HourlyChart } from './HourlyChart';
import { Timeline } from './Timeline';

const D = fr.dash;

export default async function Dashboard({ searchParams }: { searchParams: FlashParams }) {
  const flash = await searchParams;
  const d = await loadDashboard();
  const { race, data, now } = d;
  const from = race.startedAt ?? data.settings.startAt;
  const elapsed = race.startedAt === null ? 0 : Math.min(now, race.endAt) - race.startedAt;
  const combined = d.teams.reduce((n, t) => n + Math.max(0, t.totalDam), 0);
  const pending = Object.values(pendingActions(data.actions)).reduce((n, l) => n + l.length, 0);
  const podiumAt = data.settings.screen.podiumAt;
  const name = (id: string | null) => {
    const r = id ? d.runnerById.get(id) : undefined;
    return r ? `${r.firstName} ${r.lastName}` : '—';
  };

  /** Qui tient le tapis, et un clic pour mettre un autre arbitre de ce tapis à sa place. */
  const Duty = ({ teamId, treadmill }: { teamId: string; treadmill: number }) => {
    const holderId = onDuty(data.referees, race.effective, teamId);
    const holder = data.referees.find((r) => r.id === holderId);
    const others = data.referees
      .filter((r) => r.active && r.id !== holderId && covers(r, teamId))
      .sort((a, b) => Number(!b.reserve) - Number(!a.reserve) || a.sort - b.sort);
    return (
      <div className="dash-duty">
        <span className="strong">{holder?.name ?? D.dutyNobody}</span>
        {others.length > 0 && (
          <details className="dash-duty-swap">
            <summary className="b b-line" title={D.dutySwap}>⇄</summary>
            <div className="dash-duty-list">
              {others.map((r) => (
                <form key={r.id} action={setDutyFromDashboard}>
                  <input type="hidden" name="teamId" value={teamId} /><input type="hidden" name="holderId" value={r.id} />
                  <ConfirmSubmit label={`${r.name} · ${r.teamId === teamId && !r.reserve ? D.dutyTitular : D.dutyReserve}`} question={D.dutyAsk(r.name, treadmill, holder?.name ?? null)} className="b b-text" />
                </form>
              ))}
            </div>
          </details>
        )}
      </div>
    );
  };

  return (
    <>
      <AutoRefresh ms={5000} every={15_000} />
      <h1>{D.title}</h1>
      <Flash {...flash} />
      <Alarm items={d.alarms} />
      {race.status === 'finished' && (
        <section className="card end-panel" id="fin">
          <h2>{D.end.heading}</h2>
          <ol>
            <li data-done={pending === 0}>{pending === 0 ? D.end.published : D.end.pending(pending)}</li>
            <li data-done={podiumAt !== null}>{podiumAt === null ? D.end.screenWaiting : D.end.screenOn}</li>
          </ol>
          {podiumAt === null
            ? <form action={startPodium}><input type="hidden" name="back" value="dash" />{pending > 0 ? <button className="b b-main" disabled>{fr.regie.podiumStart}</button> : <ConfirmSubmit label={fr.regie.podiumStart} question={D.end.ask(d.teams[0]?.team.name ?? '—')} className="b b-main" />}</form>
            : (
              <div className="podium-jump">
                {(['podium', 'winner', 'ranking'] as PodiumPhase[]).map((ph) => (
                  <form key={ph} action={jumpPodium}><input type="hidden" name="back" value="dash" /><input type="hidden" name="phase" value={ph} /><button className={podiumPhase(podiumAt, now) === ph ? 'b b-main' : 'b b-line'}>{fr.regie.podiumJump[ph]}</button></form>
                ))}
                <form action={stopPodium}><input type="hidden" name="back" value="dash" /><button className="b b-text">{fr.regie.podiumStop}</button></form>
              </div>
            )}
        </section>
      )}
      <CallPanel settings={data.settings} started={race.startedAt !== null} now={now} back="/dashboard" />

      <div className="tiles">
        <div className="tile" data-status={race.status}>
          <span>{data.settings.name}</span>
          <strong>{D.status[race.status]}{race.locked ? ` · ${D.locked}` : ''}</strong>
        </div>
        <div className="tile"><span>{D.elapsed}</span><strong className="num">{formatDuration(elapsed)}</strong></div>
        <div className="tile"><span>{D.remaining}</span><strong className="num">{formatDuration(race.endAt - now)}</strong></div>
        <div className="tile"><span>{D.combined}</span><strong className="num">{formatKm(combined)} {fr.common.km}</strong></div>
      </div>

      <h2>{D.round.heading}</h2>
      <Round d={d} />

      <h2>{D.teams}</h2>
      <p className="muted">{D.round.fullNote}</p>
      <div className="card table-wrap">
        <table className="grid teams-table">
          <thead>
            <tr>
              <th>{D.rank}</th><th>{D.team}</th><th className="r">{D.distance}</th><th className="r">{D.gap}</th><th className="r">{D.pace}</th>
              <th className="r">{D.switches}</th><th className="r">{D.pausedTime}</th><th className="r">{D.adjustments}</th><th>{D.current}</th><th>{D.referee}</th><th>{D.alerts}</th>
            </tr>
          </thead>
          <tbody>
            {d.teams.map((t) => (
              <tr key={t.teamId} id={`t-${t.teamId}`}>
                <td className="num">{t.rank}</td>
                <td><i className="dot" style={{ background: t.team.color }} />{t.team.name}</td>
                <td className="r num strong">{formatKm(t.totalDam)}</td>
                <td className="r num">{t.gapDam ? formatKm(t.gapDam) : '—'}</td>
                <td className="r num">{formatPace(t.runDam, t.runMs)}</td>
                <td className="r num">{t.switches}</td>
                <td className="r num">{t.race.pausedMs ? formatDuration(t.race.pausedMs) : '—'}</td>
                <td className="r num">{t.race.adjustDam ? formatKm(t.race.adjustDam) : '—'}</td>
                <td>{t.race.paused ? fr.referee.teamPaused : name(t.race.currentRunnerId)}</td>
                <td><Duty teamId={t.teamId} treadmill={t.team.treadmill} /></td>
                <td>{t.race.anomalies.length > 0 ? [...new Set(t.race.anomalies.map((a) => fr.referee.anomaly[a.kind]))].join(', ') : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details className="dash-stats">
      <summary>{D.stats}</summary>
      <h2>{D.curve}</h2>
      <HourlyChart from={from} to={race.endAt} series={d.teams.map((t) => ({ id: t.teamId, name: t.team.name, color: t.team.color, points: d.curves.find((c) => c.teamId === t.teamId)?.points ?? [] }))} />

      <h2>{D.balance}</h2>
      <p className="muted">{D.balanceNote(formatHm(data.settings.balance.minRunMin * 60_000))}</p>
      <Balance d={d} />

      <h2>{D.timeline}</h2>
      <Timeline d={d} />

      </details>

      <h2 id="ajustement">{D.adjust}</h2>
      <form action={addAdjustment} className="card form">
        <label className="f">
          {D.team}
          <select name="teamId" required defaultValue="">
            <option value="" disabled>—</option>
            {d.teams.map((t) => <option key={t.teamId} value={t.teamId}>{t.team.name}</option>)}
          </select>
        </label>
        <label className="f">{D.adjustKm}<input name="km" required inputMode="text" /></label>
        <label className="f f-wide">{D.adjustReason}<input name="reason" required maxLength={200} /></label>
        <div className="form-foot f-wide"><AdjustSubmit /></div>
      </form>
    </>
  );
}
