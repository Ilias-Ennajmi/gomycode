'use client';

import { useState } from 'react';
import { fr } from '@/core/fr';
import { formatKm } from '@/core/km';
import { formatClock } from '@/core/time';

type Series = { id: string; name: string; color: string; points: { t: number; dam: number }[] };

const W = 1200;
const H = 380;
const PAD = { l: 64, r: 190, t: 16, b: 36 };

/** Distance cumulée par équipe. Un seul axe, lignes fines, nom au bout de chaque ligne, lecture au survol. */
export function HourlyChart({ series, from, to }: { series: Series[]; from: number; to: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(100, ...series.flatMap((s) => s.points.map((p) => p.dam)));
  const top = Math.ceil(max / 1000) * 1000;
  const x = (t: number) => PAD.l + ((t - from) / Math.max(1, to - from)) * (W - PAD.l - PAD.r);
  const y = (dam: number) => H - PAD.b - (dam / top) * (H - PAD.t - PAD.b);
  const hours = Math.round((to - from) / 3_600_000);
  const valueAt = (s: Series, t: number) => {
    let v = 0;
    for (const p of s.points) if (p.t <= t) v = p.dam;
    return v;
  };

  // Étiquettes de fin de ligne : écartées d'au moins 20 px pour rester lisibles.
  const ends = series
    .map((s) => ({ s, last: s.points[s.points.length - 1] }))
    .filter((e) => e.last)
    .sort((a, b) => b.last.dam - a.last.dam)
    .map((e) => ({ ...e, ly: y(e.last.dam) }));
  for (let i = 1; i < ends.length; i++) ends[i].ly = Math.max(ends[i].ly, ends[i - 1].ly + 20);

  const move = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const t = from + ((px - PAD.l) / (W - PAD.l - PAD.r)) * (to - from);
    setHover(t < from || t > to ? null : t);
  };

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={fr.dash.curve} onMouseMove={move} onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((k) => (
          <g key={k}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(top * k)} y2={y(top * k)} className="chart-grid" />
            <text x={PAD.l - 10} y={y(top * k) + 5} textAnchor="end" className="chart-axis">{Math.round((top * k) / 100)}</text>
          </g>
        ))}
        {Array.from({ length: hours + 1 }, (_, i) => (
          <text key={i} x={x(from + i * 3_600_000)} y={H - 10} textAnchor="middle" className="chart-axis">{i} h</text>
        ))}
        {series.map((s) => (
          <polyline key={s.id} points={s.points.map((p) => `${x(p.t).toFixed(1)},${y(p.dam).toFixed(1)}`).join(' ')} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" />
        ))}
        {ends.map(({ s, last, ly }) => (
          <g key={s.id}>
            <circle cx={x(last.t)} cy={y(last.dam)} r={5} fill={s.color} stroke="var(--navy-deep)" strokeWidth={2} />
            <rect x={x(last.t) + 12} y={ly - 5} width={10} height={10} rx={2} fill={s.color} />
            <text x={x(last.t) + 28} y={ly + 5} className="chart-label">{s.name}</text>
          </g>
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} className="chart-cross" />}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
          <strong>{formatClock(hover).slice(0, 5)}</strong>
          {[...series].sort((a, b) => valueAt(b, hover) - valueAt(a, hover)).map((s) => (
            <span key={s.id}><i style={{ background: s.color }} />{s.name}<b className="num">{formatKm(valueAt(s, hover))}</b></span>
          ))}
        </div>
      )}
      <figcaption className="chart-legend">
        {series.map((s) => <span key={s.id}><i style={{ background: s.color }} />{s.name}</span>)}
        <span className="chart-unit">{fr.common.km}</span>
      </figcaption>
    </figure>
  );
}
