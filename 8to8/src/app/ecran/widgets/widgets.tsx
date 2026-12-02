import { fr } from '@/core/fr';
import { formatKm, formatPace } from '@/core/km';
import { comparison } from '@/core/routes';
import type { PublicSnapshot, SnapRunner, SnapTeam } from '@/core/snapshot';
import type { Media } from '@/core/types';
import { Avatar } from '../../Avatar';

const W = fr.screen.w;
type P = { snapshot: PublicSnapshot };

const teamOf = (s: PublicSnapshot, r?: SnapRunner): SnapTeam | undefined => s.teams.find((t) => t.id === r?.teamId);

function RunnerLine({ s, r, value, sub }: { s: PublicSnapshot; r: SnapRunner; value: string; sub?: string }) {
  const t = teamOf(s, r);
  return (
    <li className="w-runner" style={{ '--team': t?.color ?? '#fff' } as React.CSSProperties}>
      <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={t?.color ?? '#14148a'} size={72} />
      <div>
        <b>{r.firstName} {r.lastName}</b>
        <span>{sub ?? t?.name}</span>
      </div>
      <strong className="num">{value}</strong>
    </li>
  );
}

export function TopRunners({ snapshot }: P) {
  const top = [...snapshot.runners].filter((r) => r.dam > 0).sort((a, b) => b.dam - a.dam).slice(0, 5);
  return (
    <section className="w">
      <h3>{W.topRunners}</h3>
      {top.length === 0 ? <p className="w-empty">{W.soon}</p> : (
        <ol className="w-list">{top.map((r) => <RunnerLine key={r.id} s={snapshot} r={r} value={`${formatKm(r.dam)} km`} />)}</ol>
      )}
    </section>
  );
}

export function Records({ snapshot }: P) {
  const by = (id?: string) => snapshot.runners.find((r) => r.id === id);
  const { longestStint, fastestStint, mostStints } = snapshot.records;
  const rows: { label: string; r: SnapRunner; value: string }[] = [];
  const add = (label: string, id: string, value: string) => {
    const r = by(id);
    if (r) rows.push({ label, r, value });
  };
  if (longestStint) add(W.longest, longestStint.runnerId, `${formatKm(longestStint.dam)} km`);
  if (fastestStint) add(W.fastest, fastestStint.runnerId, formatPace(100, fastestStint.msPerKm));
  if (mostStints) add(W.most, mostStints.runnerId, W.stints(mostStints.n));
  return (
    <section className="w">
      <h3>{W.records}</h3>
      {rows.length === 0 ? <p className="w-empty">{W.soon}</p> : (
        <ol className="w-list w-list-roomy">
          {rows.map((x) => <RunnerLine key={x.label} s={snapshot} r={x.r} value={x.value} sub={`${x.label} · ${teamOf(snapshot, x.r)?.name ?? ''}`} />)}
        </ol>
      )}
    </section>
  );
}

export function Combined({ snapshot }: P) {
  const c = comparison(snapshot.combinedDam);
  return (
    <section className="w w-combined">
      <h3>{W.combined}</h3>
      <p className="w-big num">{formatKm(snapshot.combinedDam)}</p>
      <p className="w-unit">{W.combinedUnit}</p>
      {c && (
        <p className="w-route">
          <span>{W.equals}</span>
          <b>{c.from} <i aria-hidden>→</i> {c.to}</b>
          <span>{W.about(c.km)}</span>
        </p>
      )}
    </section>
  );
}

export function Hourly({ snapshot }: P) {
  const w = 560;
  const h = 420;
  const from = snapshot.startedAt ?? snapshot.settings.startAt;
  const to = Math.max(from + 1, Math.min(snapshot.serverNow, snapshot.settings.endAt));
  const max = Math.max(100, ...snapshot.hourly.flatMap((s) => s.points.map((p) => p.dam)));
  const x = (t: number) => ((t - from) / (to - from)) * (w - 70);
  const y = (d: number) => h - 30 - (d / max) * (h - 50);
  const series = snapshot.hourly.filter((s) => s.points.length > 1);
  return (
    <section className="w">
      <h3>{W.hourly}</h3>
      {series.length === 0 ? <p className="w-empty">{W.soon}</p> : (
        <>
          <svg viewBox={`0 0 ${w} ${h}`} className="w-chart" aria-hidden>
            {[0.5, 1].map((k) => (
              <g key={k}>
                <line x1={0} x2={w - 70} y1={y(max * k)} y2={y(max * k)} stroke="rgb(255 255 255 / 0.18)" />
                <text x={w - 62} y={y(max * k) + 8} fill="#c9cbe8" fontSize={24} fontFamily="var(--display)" fontWeight={600}>{Math.round((max * k) / 100)} km</text>
              </g>
            ))}
            {series.map((s) => {
              const t = snapshot.teams.find((x) => x.id === s.teamId);
              return <polyline key={s.teamId} points={s.points.map((p) => `${x(p.t).toFixed(1)},${y(p.dam).toFixed(1)}`).join(' ')} fill="none" stroke={t?.color ?? '#fff'} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />;
            })}
          </svg>
          <ul className="w-legend">
            {snapshot.teams.map((t) => <li key={t.id}><i style={{ background: t.color }} />{t.name}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}

export function Spotlight({ snapshot, turn }: P & { turn: number }) {
  if (snapshot.teams.length === 0) return null;
  const ordered = [...snapshot.teams].sort((a, b) => a.treadmill - b.treadmill);
  const t = ordered[turn % ordered.length];
  const members = snapshot.runners.filter((r) => r.teamId === t.id).sort((a, b) => b.dam - a.dam);
  return (
    <section className="w" style={{ '--team': t.color } as React.CSSProperties}>
      <h3>{W.spotlight}</h3>
      <p className="w-team"><b>{t.name}</b><span className="num">{formatKm(t.totalDam)} km</span></p>
      <ul className="w-members">
        {members.map((r) => (
          <li key={r.id} data-on={r.id === t.currentRunnerId}>
            <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={t.color} size={44} />
            <b>{r.firstName} {r.lastName}</b>
            <span className="num">{formatKm(r.dam)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MediaSlot({ media, turn }: { media: Media[]; turn: number }) {
  const sponsors = media.filter((m) => m.kind === 'sponsor' && m.imageId);
  const images = media.filter((m) => m.kind === 'image' && m.imageId);
  // Les logos partenaires ensemble ; sinon une image à la fois.
  if (sponsors.length > 0 && (images.length === 0 || turn % 2 === 0)) {
    return (
      <section className="w">
        <h3>{W.media}</h3>
        <div className="w-sponsors" data-count={Math.min(sponsors.length, 6)}>
          {sponsors.slice(0, 6).map((m) => <span key={m.id}><img src={`/img/${m.imageId}`} alt={m.title} /></span>)}
        </div>
      </section>
    );
  }
  const m = images[Math.floor(turn / 2) % Math.max(1, images.length)];
  return m ? <section className="w w-image"><img src={`/img/${m.imageId}`} alt={m.title} /></section> : null;
}

export function QrCard() {
  return (
    <section className="w w-qr">
      <h3>{W.qr}</h3>
      <img src="/qr" alt="" />
      <p>{W.qrText}</p>
    </section>
  );
}

/** Le sprint de l'heure : qui a le plus couru depuis le début de l'heure en cours, et qui a gagné les précédentes. */
export function HourRace({ snapshot }: P) {
  const { current, wins } = snapshot.hours;
  const team = (id: string) => snapshot.teams.find((t) => t.id === id);
  const top = Math.max(1, ...(current?.rows.map((r) => r.dam) ?? []));
  const winners = Object.entries(wins).sort((a, b) => b[1] - a[1]);
  return (
    <section className="w">
      <h3>{W.hourRace}</h3>
      {!current ? <p className="w-empty">{W.soon}</p> : (
        <>
          <p className="w-hour">{W.hourNow(current.hour)}</p>
          <ol className="w-sprint">
            {current.rows.map((r) => (
              <li key={r.teamId} style={{ '--team': team(r.teamId)?.color ?? '#fff', '--share': r.dam / top } as React.CSSProperties}>
                <b>{team(r.teamId)?.name}</b>
                <span className="num">{formatKm(r.dam)}</span>
                <i />
              </li>
            ))}
          </ol>
          {winners.length > 0 && (
            <p className="w-wins">
              <span>{W.hourWins}</span>
              {winners.map(([id, n]) => <em key={id} style={{ background: team(id)?.color }} className="num">{team(id)?.name} · {n}</em>)}
            </p>
          )}
        </>
      )}
    </section>
  );
}
