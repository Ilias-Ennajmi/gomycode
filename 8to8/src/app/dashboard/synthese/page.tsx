import { PrintButton } from '@/app/admin/PrintButton';
import { fr } from '@/core/fr';
import { formatHm, formatKm, formatPace } from '@/core/km';
import { requireRole } from '@/core/session';
import { eventSummary } from '@/core/share';
import { loadPublished } from '../../results';
import './synthese.css';

const S = fr.share;

/** Une page A4 de bilan pour les partenaires, à imprimer ou à enregistrer en PDF. */
export default async function Synthese() {
  await requireRole('admin');
  const { data, race, now, date } = await loadPublished();
  const s = eventSummary(race, data.teams, data.runners);
  const team = new Map(data.teams.map((t) => [t.id, t]));
  const runner = new Map(data.runners.map((r) => [r.id, r]));
  const who = (id: string) => {
    const r = runner.get(id);
    return r ? `${r.firstName} ${r.lastName} · ${team.get(r.teamId)?.name ?? ''}` : '—';
  };
  const elapsed = race.startedAt === null ? 0 : Math.min(now, race.endAt) - race.startedAt;
  const final = race.status === 'finished' && race.locked;
  const { longestStint, fastestStint, mostStints } = s.records;
  return (
    <>
      <div className="no-print synth-tools">
        <p className="muted">{S.summaryNote}</p>
        <PrintButton label={S.print} />
      </div>
      <article className="synth">
        <header>
          <div>
            <p className="synth-kicker">{S.summaryKicker} · {date}</p>
            <h1>{data.settings.name}</h1>
            <p className="synth-status">{final ? S.final : S.provisional}</p>
          </div>
          <div className="synth-logos">
            <img src="/brand/asics-navy.png" alt="ASICS" />
            <img src="/brand/planet-sport-black.png" alt="Planet Sport" />
          </div>
        </header>

        <section className="synth-totals">
          <div className="hero"><b>{formatKm(s.totalDam)}</b><span>{S.totals.km}</span></div>
          <div><b>{s.teams}</b><span>{S.totals.teams}</span></div>
          <div><b>{s.runnersRan}</b><span>{S.totals.runners}</span></div>
          <div><b>{s.relays}</b><span>{S.totals.relays}</span></div>
          <div><b>{formatHm(elapsed)}</b><span>{S.totals.hours}</span></div>
        </section>

        <div className="synth-cols">
          <section>
            <h2>{S.podium}</h2>
            <ol className="synth-podium">
              {s.top.slice(0, 3).map((r) => (
                <li key={r.teamId}><em>{r.rank}</em><i style={{ background: team.get(r.teamId)?.color }} /><span>{team.get(r.teamId)?.name}</span><b>{formatKm(r.totalDam)} km</b></li>
              ))}
            </ol>
            <h2>{S.records}</h2>
            <dl className="synth-records">
              <div><dt>{S.longest}</dt><dd>{longestStint ? `${formatKm(longestStint.dam)} km · ${who(longestStint.runnerId)}` : '—'}</dd></div>
              <div><dt>{S.fastest}</dt><dd>{fastestStint ? `${formatPace(100, fastestStint.msPerKm)} · ${who(fastestStint.runnerId)}` : '—'}</dd></div>
              <div><dt>{S.most}</dt><dd>{mostStints ? `${mostStints.n} · ${who(mostStints.runnerId)}` : '—'}</dd></div>
            </dl>
          </section>
          <section>
            <h2>{S.topRunners}</h2>
            <ol className="synth-list">
              {s.topRunners.map((r) => <li key={r.runnerId}><span>{who(r.runnerId)}</span><b>{formatKm(r.dam)} km</b></li>)}
            </ol>
            <h2>{S.ranking}</h2>
            <ol className="synth-list">
              {s.top.map((r) => <li key={r.teamId}><span>{r.rank}. {team.get(r.teamId)?.name}</span><b>{formatKm(r.totalDam)} km</b></li>)}
            </ol>
          </section>
        </div>
      </article>
    </>
  );
}
