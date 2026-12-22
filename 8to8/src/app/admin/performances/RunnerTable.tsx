'use client';

import { useState } from 'react';
import type { Level } from '@/core/performance';

export type Row = {
  id: string;
  name: string;
  bib: string;
  level: Level;
  levelText: string;
  status: string;
  onNow: boolean;
  runMs: number;
  runText: string;
  missingMs: number;
  missingText: string;
  dam: number;
  kmText: string;
  stints: number;
  pace: number | null;
  paceText: string;
  /** Pour le tri : `Infinity` s'il est sur le tapis, `null` s'il n'a jamais couru. */
  lastAt: number | null;
  lastText: string;
};

type Key = 'name' | 'runMs' | 'missingMs' | 'dam' | 'stints' | 'pace' | 'lastAt';
type Labels = Record<'runner' | 'status' | 'time' | 'missing' | 'km' | 'stints' | 'pace' | 'last', string>;

/** Les coureurs d'une équipe. Un clic sur un titre trie la colonne ; un second clic inverse l'ordre. */
export function RunnerTable({ rows, minMs, labels }: { rows: Row[]; minMs: number; labels: Labels }) {
  const [sort, setSort] = useState<{ key: Key | null; dir: 1 | -1 }>({ key: null, dir: 1 });
  const value = (r: Row, k: Key): number | string => {
    const v = r[k];
    // Les valeurs absentes vont toujours en bas, quel que soit le sens.
    if (v === null) return sort.dir === 1 ? Infinity : -Infinity;
    return v;
  };
  const list = sort.key === null ? rows : [...rows].sort((a, b) => {
    const x = value(a, sort.key as Key);
    const y = value(b, sort.key as Key);
    const c = typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y, 'fr') : (x as number) - (y as number);
    return c * sort.dir || a.name.localeCompare(b.name, 'fr');
  });
  const scale = Math.max(minMs * 1.5, ...rows.map((r) => r.runMs), 1);

  const Th = ({ k, label, right }: { k: Key; label: string; right?: boolean }) => {
    const on = sort.key === k;
    return (
      <th className={right ? 'r' : undefined} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
        <button type="button" className="perf-sort" onClick={() => setSort({ key: k, dir: on ? (sort.dir === 1 ? -1 : 1) : k === 'name' ? 1 : -1 })}>
          {label}<span aria-hidden>{on ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span>
        </button>
      </th>
    );
  };

  return (
    <div className="perf-table-wrap">
      <table className="perf-table">
        <thead>
          <tr>
            <Th k="name" label={labels.runner} />
            <th>{labels.status}</th>
            <Th k="runMs" label={labels.time} />
            <Th k="missingMs" label={labels.missing} right />
            <Th k="dam" label={labels.km} right />
            <Th k="stints" label={labels.stints} right />
            <Th k="pace" label={labels.pace} right />
            <Th k="lastAt" label={labels.last} right />
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} data-level={r.level} data-on={r.onNow || undefined}>
              <td>
                <strong>{r.name}</strong>{r.bib && <span className="muted"> #{r.bib}</span>}
                <span className="perf-level" data-level={r.level}>{r.levelText}</span>
              </td>
              <td className="perf-status">{r.status}</td>
              <td className="perf-bar-cell">
                <span className="perf-bars">
                  <i style={{ width: `${Math.min(100, (r.runMs / scale) * 100)}%` }} />
                  {minMs > 0 && <b style={{ left: `${(minMs / scale) * 100}%` }} />}
                </span>
                <span className="num">{r.runText}</span>
              </td>
              <td className="r num">{r.missingText}</td>
              <td className="r num">{r.kmText}</td>
              <td className="r num">{r.stints}</td>
              <td className="r num">{r.paceText}</td>
              <td className="r num">{r.lastText}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Ouvre ou ferme toutes les équipes d'un coup. */
export function ToggleAll({ open, close }: { open: string; close: string }) {
  const set = (v: boolean) => document.querySelectorAll<HTMLDetailsElement>('.perf-team').forEach((d) => { d.open = v; });
  return (
    <div className="perf-toggle">
      <button type="button" className="b b-line" onClick={() => set(true)}>{open}</button>
      <button type="button" className="b b-line" onClick={() => set(false)}>{close}</button>
    </div>
  );
}
