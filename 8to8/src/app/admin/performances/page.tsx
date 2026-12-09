import Link from 'next/link';
import { AutoRefresh } from '@/app/dashboard/AutoRefresh';
import { loadDashboard } from '@/app/dashboard/data';
import { fr } from '@/core/fr';
import { formatDuration, formatHm, formatKm, formatPace } from '@/core/km';
import { performanceBoard, type PerfTeam } from '@/core/performance';
import { formatClock } from '@/core/time';
import { RunnerTable, ToggleAll, type Row } from './RunnerTable';
import './perf.css';

const P = fr.perf;
const C = P.cols;
const clock = (t: number) => formatClock(t).slice(0, 5).replace(':', ' h ');

/** Les performances de chaque équipe et de chaque coureur, face à la règle du temps minimum. */
export default async function Performances() {
  const d = await loadDashboard();
  const { race, data, now } = d;
  const b = performanceBoard(data.settings, race, data.teams, data.runners, d.flags, now);
  const name = (id: string | null) => {
    const r = id ? d.runnerById.get(id) : undefined;
    return r ? `${r.firstName} ${r.lastName}` : P.nobody;
  };
  const minLabel = formatHm(data.settings.balance.minRunMin * 60_000);
  const ruleOn = data.settings.balance.minRunMin > 0;
  const combined = b.teams.reduce((n, t) => n + Math.max(0, t.totalDam), 0);
  const leader = b.teams[0] && b.teams[0].totalDam > 0 ? d.teamById.get(b.teams[0].teamId)?.name ?? '—' : '—';

  // Une ligne par équipe et par type d'alerte, pour que la liste reste lisible même quand beaucoup de coureurs sont concernés.
  const alerts = b.teams.flatMap((t) => {
    const team = d.teamById.get(t.teamId)?.name ?? '';
    const groups = { late: [] as string[], warn: [] as string[], notRun: [] as string[] };
    for (const r of t.runners) {
      if (r.level === 'late') groups.late.push(P.alert.missing(name(r.runnerId), formatHm(r.missingMs)));
      else if (r.level === 'warn' && r.flags.includes('endShort')) groups.warn.push(P.alert.missing(name(r.runnerId), formatHm(r.missingMs)));
      else if (r.level === 'warn') groups.notRun.push(name(r.runnerId));
    }
    return (['late', 'warn', 'notRun'] as const).filter((k) => groups[k].length > 0).map((k) => ({
      key: `${t.teamId}-${k}`, level: k === 'late' ? 'late' : 'warn', team, label: P.alert[k], names: groups[k].join(' · '),
    }));
  });

  const rowsOf = (t: PerfTeam): Row[] => t.runners.map((r) => {
    const runner = d.runnerById.get(r.runnerId);
    return {
      id: r.runnerId,
      name: runner ? `${runner.firstName} ${runner.lastName}` : '—',
      bib: runner?.bib ?? '',
      level: r.level,
      levelText: P.level[r.level],
      status: r.onNow ? (t.paused ? P.paused : P.on(formatHm(now - (r.sinceAt ?? now)))) : r.sinceAt !== null ? P.rest(formatHm(now - r.sinceAt)) : P.never,
      onNow: r.onNow,
      runMs: r.runMs, runText: formatHm(r.runMs),
      missingMs: r.missingMs, missingText: !ruleOn ? '—' : r.missingMs > 0 ? formatHm(r.missingMs) : P.reached,
      dam: r.dam, kmText: formatKm(r.dam),
      stints: r.stints,
      pace: r.paceMsPerKm, paceText: formatPace(r.dam, r.runMs),
      lastAt: r.onNow ? Infinity : r.lastOffAt,
      lastText: r.onNow ? P.now : r.lastOffAt !== null ? clock(r.lastOffAt) : '—',
    };
  });

  return (
    <div className="perf">
      <AutoRefresh ms={5000} every={30_000} />
      <h1>{P.title}</h1>
      <p className="muted">{P.intro}</p>
      <p className="perf-rule">
        {ruleOn ? P.rule(minLabel, b.warnAt !== null ? clock(b.warnAt) : null) : P.ruleOff}{' '}
        <Link className="b b-text" href="/admin/reglages">{P.ruleChange}</Link>
      </p>
      {race.status === 'before' && <p className="flash" data-tone="info">{P.before}</p>}

      <section className="card perf-alerts" data-empty={alerts.length === 0 || undefined} aria-live="polite">
        <h2>{P.alertsTitle}</h2>
        {alerts.length === 0 ? <p className="muted">{P.noAlerts}</p> : (
          <ul>{alerts.map((a) => <li key={a.key} data-level={a.level}><strong>{a.team}</strong> — {a.label} : <span>{a.names}</span></li>)}</ul>
        )}
      </section>

      <details className="card perf-overview" open>
        <summary><h2>{P.overview}</h2></summary>
        <div className="perf-tiles">
          <div className="perf-tile"><span>{P.tiles.remaining}</span><strong className="num">{formatDuration(Math.max(0, race.endAt - now))}</strong></div>
          <div className="perf-tile"><span>{P.tiles.reached}</span><strong className="num">{b.reached} / {b.runners}</strong></div>
          <div className="perf-tile"><span>{P.tiles.notRun}</span><strong className="num">{b.notRun}</strong></div>
          <div className="perf-tile" data-alert={b.alerts > 0 || undefined}><span>{P.tiles.alerts}</span><strong className="num">{b.alerts}</strong></div>
          <div className="perf-tile">
            <span>{P.tiles.reminder}</span>
            <strong className="num">{b.warnAt !== null ? clock(b.warnAt) : P.tiles.reminderOff}</strong>
            {b.warnAt !== null && race.status !== 'finished' && <small className="muted">{now >= b.warnAt ? P.tiles.reminderNow : P.tiles.reminderIn(formatHm(b.warnAt - now))}</small>}
          </div>
          <div className="perf-tile"><span>{P.tiles.combined}</span><strong className="num">{formatKm(combined)}</strong></div>
          <div className="perf-tile"><span>{P.tiles.leader}</span><strong>{leader}</strong></div>
        </div>
      </details>

      <div className="perf-head-row">
        <ToggleAll open={P.openAll} close={P.closeAll} />
      </div>
      <div className="perf-cols" aria-hidden>
        <span>{C.rank}</span><span>{C.team}</span><span className="r">{C.km}</span><span>{C.atMin}</span><span>{C.onTreadmill}</span><span className="r">{C.need}</span><span>{C.state}</span>
      </div>
      <div className="perf-teams">
        {b.teams.map((t) => {
          const team = d.teamById.get(t.teamId);
          if (!team) return null;
          return (
            <details key={t.teamId} className="perf-team" open={t.level === 'warn' || t.level === 'late'} style={{ '--team': team.color } as React.CSSProperties}>
              <summary>
                <span className="perf-rank num">{t.rank}</span>
                <span className="perf-name"><strong>{team.name}</strong><small className="muted">{fr.common.treadmill} {team.treadmill}</small></span>
                <span className="r num perf-km">{formatKm(t.totalDam)}</span>
                <span className="perf-atmin">
                  <span className="perf-mini"><i style={{ width: `${t.count ? (t.reached / t.count) * 100 : 0}%` }} /></span>
                  <span className="num">{t.reached} / {t.count}</span>
                </span>
                <span className="perf-current">{t.paused ? P.paused : t.currentRunnerId ? `${name(t.currentRunnerId)} · ${formatHm(now - (t.currentSince ?? now))}` : P.nobody}</span>
                <span className="r num">{ruleOn && t.needMs > 0 ? formatHm(t.needMs) : '—'}</span>
                <span className="perf-level" data-level={t.level}>{P.teamLevel[t.level]}</span>
              </summary>
              {!t.feasible && <p className="flash" data-tone="warn">{P.unfeasible(formatHm(t.needMs), formatHm(b.remainingMs))}</p>}
              <RunnerTable
                rows={rowsOf(t)} minMs={t.minMs}
                labels={{ runner: C.runner, status: C.status, time: C.time, missing: C.missing, km: C.km, stints: C.stints, pace: C.pace, last: C.last }}
              />
            </details>
          );
        })}
      </div>
    </div>
  );
}
