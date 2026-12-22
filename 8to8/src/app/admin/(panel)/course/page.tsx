import Link from 'next/link';
import { Avatar } from '@/app/Avatar';
import { AutoRefresh } from '@/app/dashboard/AutoRefresh';
import { fr } from '@/core/fr';
import { formatKm } from '@/core/km';
import { computeRace } from '@/core/race';
import { requireRole } from '@/core/session';
import { getStore } from '@/core/store';
import { formatClock, formatLongDate } from '@/core/time';
import { Flash, type FlashParams } from '../../Flash';
import { ConfirmSubmit, SubmitButton } from '../../Tools';
import { onDuty } from '@/core/referees';
import { chooseFirst, raceControl, setDuty, startRace } from './actions';
import { Countdown } from './Countdown';
import './course.css';

const C = fr.course;

/** Le poste de pilotage de la course : une seule chose à faire à la fois, selon le moment. */
export default async function Course({ searchParams }: { searchParams: FlashParams }) {
  await requireRole('admin');
  const flash = await searchParams;
  const data = await getStore().load();
  const s = data.settings;
  const now = Date.now();
  const race = computeRace(s, data.teams, data.actions, now);
  const teams = data.teams.filter((t) => !t.archived).sort((a, b) => a.sort - b.sort);
  const runnersOf = (id: string) => data.runners.filter((r) => r.teamId === id && !r.archived).sort((a, b) => a.sort - b.sort);
  const runner = (id: string | null) => data.runners.find((r) => r.id === id);
  const refsOf = (id: string) => data.referees.filter((r) => r.active && (r.teamId === id || r.extraTeamIds?.includes(id)));
  // Qui tient chaque tapis : un nom en gras, les autres (remplaçants) avec un bouton pour les mettre au tapis.
  const Duty = ({ teamId }: { teamId: string }) => {
    const refs = refsOf(teamId).sort((a, b) => Number(!!a.reserve) - Number(!!b.reserve) || a.sort - b.sort);
    if (refs.length === 0) return <p className="course-ref course-warn">{C.noReferee}</p>;
    const holder = onDuty(data.referees, race.effective, teamId);
    return (
      <div className="course-duty">
        {refs.map((r) => (
          <span key={r.id} className="course-duty-ref" data-on={r.id === holder || undefined}>
            <b>{r.name}</b> <small className="muted">{r.id === holder ? C.onDuty : r.reserve ? C.reserve : C.titular}</small>
            {r.id !== holder && (
              <form action={setDuty}>
                <input type="hidden" name="teamId" value={teamId} /><input type="hidden" name="holderId" value={r.id} />
                <SubmitButton className="b b-text b-small">{C.putOn}</SubmitButton>
              </form>
            )}
          </span>
        ))}
      </div>
    );
  };
  const hhmm = (t: number) => formatClock(t).slice(0, 5).replace(':', ' h ');
  const before = race.status === 'before' && !race.locked;
  const afterEnd = now >= s.endAt;
  const ready = teams.filter((t) => race.teams[t.id]?.lastDam != null);
  const missing = teams.filter((t) => race.teams[t.id]?.lastDam == null);
  const finals = teams.filter((t) => (race.teams[t.id]?.lastReadingAt ?? 0) >= s.endAt);
  const phase = race.locked ? 'locked' : before ? 'before' : afterEnd ? 'finished' : race.globalPaused ? 'paused' : 'running';

  return (
    <div className="course" data-phase={phase}>
      <AutoRefresh ms={5_000} every={30_000} />
      <header className="course-head">
        <div>
          <h1>{C.title}</h1>
          <p className="muted">{C.intro}</p>
        </div>
        <div className="course-time card">
          {before ? (
            <>
              <span>{C.startsIn}</span>
              <Countdown to={s.startAt} />
              <small>{C.scheduled(formatLongDate(s.startAt), hhmm(s.startAt))}</small>
            </>
          ) : (
            <>
              <span>{phase === 'running' ? C.remaining : phase === 'paused' ? C.paused : phase === 'locked' ? C.locked : C.finished}</span>
              <Countdown to={s.endAt} frozen={phase !== 'running'} />
              <small>{hhmm(s.startAt)} → {hhmm(s.endAt)}</small>
            </>
          )}
        </div>
      </header>
      <Flash {...flash} />

      {before && (
        <>
          {now > s.startAt && <p className="flash" data-tone="err">{C.late}</p>}
          <section className="course-step">
            <div className="course-step-head">
              <span className="course-num">1</span>
              <div>
                <h2>{C.step1}</h2>
                <p className="muted">{C.step1Note}</p>
              </div>
              <span className="course-progress" data-ok={missing.length === 0}>{C.progress(ready.length, teams.length)}</span>
            </div>
            <div className="course-grid">
              {teams.map((t) => {
                const R = race.teams[t.id];
                const cur = R?.lastDam != null ? runner(R.currentRunnerId) : undefined;
                const pick = (
                  <form action={chooseFirst} className="course-pick">
                    <input type="hidden" name="teamId" value={t.id} />
                    {runnersOf(t.id).map((r) => (
                      <SubmitButton key={r.id} className="course-runner" name="runnerId" value={r.id}>
                        <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={t.color} size={44} />
                        <span><b>{r.firstName}</b> {r.lastName}</span>
                      </SubmitButton>
                    ))}
                  </form>
                );
                return (
                  <article key={t.id} id={`t-${t.id}`} className="card course-team" data-ok={!!cur} style={{ ['--team' as string]: t.color }}>
                    <div className="course-team-head">
                      <span className="muted">{C.tapis(t.treadmill)}</span>
                      <h3>{t.name}</h3>
                      {cur && <span className="course-ok">✓ {C.ready}</span>}
                    </div>
                    <Duty teamId={t.id} />
                    {cur ? (
                      <>
                        <div className="course-chosen">
                          <Avatar photoId={cur.photoId} firstName={cur.firstName} lastName={cur.lastName} color={t.color} size={56} />
                          <div><span className="muted">{C.first}</span><strong>{cur.firstName} {cur.lastName}</strong></div>
                        </div>
                        <details className="course-change">
                          <summary>{C.change}</summary>
                          {pick}
                        </details>
                      </>
                    ) : pick}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="course-step course-go">
            <div className="course-step-head">
              <span className="course-num">2</span>
              <div>
                <h2>{C.step2}</h2>
                {missing.length > 0 && <p className="course-warn">{C.missing(missing.map((t) => t.name).join(', '))}</p>}
              </div>
            </div>
            {missing.length > 0 || teams.length === 0 ? (
              <button className="course-start" disabled>{C.start}</button>
            ) : (
              <form action={startRace}>
                <ConfirmSubmit className="course-start" label={`▶ ${C.start}`} question={C.startAsk} />
              </form>
            )}
          </section>
        </>
      )}

      {!before && (
        <>
          <section className="course-actions">
            {phase === 'paused' && (
              <form action={raceControl}><input type="hidden" name="kind" value="resume" /><SubmitButton className="course-start">▶ {C.resume}</SubmitButton></form>
            )}
            {phase === 'finished' && (
              <div className="card course-final">
                <p>{C.finalNote}</p>
                <p className="course-progress" data-ok={finals.length === teams.length}>{C.finalDone(finals.length, teams.length)}</p>
                <div className="course-row">
                  <a className="b b-line" href="/arbitre" target="_blank" rel="noreferrer">{C.finals} ↗</a>
                  <form action={raceControl}><input type="hidden" name="kind" value="lock" /><ConfirmSubmit className="b b-main" label={`🔒 ${C.lock}`} question={C.lockAsk} /></form>
                </div>
              </div>
            )}
            {phase === 'locked' && <p className="card course-final">{C.lockedNote}</p>}
            <div className="course-row">
              <Link className="b b-main" href="/dashboard">{C.dash}</Link>
              {phase === 'running' && <Link className="b b-line" href="/dashboard#appel">📣 {C.call}</Link>}
              {(phase === 'finished' || phase === 'locked') && <Link className="b b-line" href="/dashboard/resultats">{C.results}</Link>}
            </div>
          </section>

          <section className="course-live">
            {teams.map((t) => {
              const R = race.teams[t.id];
              const cur = runner(R?.currentRunnerId ?? null);
              return (
                <div key={t.id} className="card course-lane" style={{ ['--team' as string]: t.color }}>
                  <span className="muted">{C.tapis(t.treadmill)} · {t.name}</span>
                  <strong>{cur ? `${cur.firstName} ${cur.lastName}` : C.nobody}</strong>
                  <span className="num">{formatKm(R?.totalDam ?? 0)} {fr.common.km}</span>
                  <Duty teamId={t.id} />
                </div>
              );
            })}
          </section>

          {(phase === 'running' || phase === 'locked') && (
            <details className="course-danger">
              <summary>{C.danger}</summary>
              {phase === 'running' && (
                <form action={raceControl}><input type="hidden" name="kind" value="pause" /><ConfirmSubmit className="b b-danger" label={`⏸ ${C.pauseAll}`} question={C.pauseAsk} /></form>
              )}
              {phase === 'locked' && (
                <form action={raceControl}><input type="hidden" name="kind" value="unlock" /><ConfirmSubmit className="b b-line" label={C.unlock} question={C.unlockAsk} /></form>
              )}
            </details>
          )}
        </>
      )}
    </div>
  );
}
