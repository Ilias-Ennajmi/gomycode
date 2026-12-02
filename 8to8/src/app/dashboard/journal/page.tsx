import { fr } from '@/core/fr';
import { formatKm } from '@/core/km';
import { formatClock } from '@/core/time';
import type { Action } from '@/core/types';
import { loadDashboard } from '../data';

const D = fr.dash;

export default async function Journal() {
  const d = await loadDashboard();
  const eff = new Map(d.race.effective.map((a) => [a.id, a]));
  const byId = new Map(d.data.actions.map((a) => [a.id, a]));
  const team = (id?: string) => (id ? (d.teamById.get(id)?.name ?? '?') : '');
  const runner = (id?: string) => {
    const r = id ? d.runnerById.get(id) : undefined;
    return r ? `${r.firstName} ${r.lastName}` : '?';
  };

  const describe = (a: Action): string => {
    switch (a.kind) {
      case 'start': return D.kinds.start;
      case 'lock': return D.kinds.lock;
      case 'unlock': return D.kinds.unlock;
      case 'pause': return a.teamId ? `${D.kinds.pauseTeam} · ${team(a.teamId)}` : D.kinds.pauseAll;
      case 'resume': return a.teamId ? `${D.kinds.resumeTeam} · ${team(a.teamId)}` : D.kinds.resumeAll;
      case 'reading': {
        const before = a.reset && a.damBeforeReset !== undefined ? ` (avant : ${formatKm(a.damBeforeReset)} km)` : '';
        return `${a.reset ? D.kinds.reset : D.kinds.reading} · ${team(a.teamId)} · ${formatKm(a.dam)} km${before} · ${runner(a.runnerId)}`;
      }
      case 'adjust': return `${D.kinds.adjust} · ${team(a.teamId)} · ${a.dam > 0 ? '+' : ''}${formatKm(a.dam)} km · ${a.reason}`;
      case 'void': {
        const t = byId.get(a.target);
        return `${D.kinds.void} · ${t ? describe(t) : a.target}`;
      }
      case 'edit': {
        const t = byId.get(a.target);
        const parts = [
          a.dam !== undefined ? `${formatKm(a.dam)} km` : null,
          a.runnerId !== undefined ? runner(a.runnerId) : null,
          a.newAt !== undefined ? formatClock(a.newAt) : null,
        ].filter(Boolean).join(', ');
        return `${D.kinds.edit} → ${parts} · ${t ? describe(t) : a.target}`;
      }
    }
  };

  const list = [...d.data.actions].sort((a, b) => b.seq - a.seq);
  return (
    <>
      <h1>{D.nav.journal}</h1>
      <p className="muted">{D.journalIntro}</p>
      {list.length === 0 ? (
        <p className="muted">{D.empty}</p>
      ) : (
        <div className="card table-wrap">
          <table className="journal">
            <thead><tr><th>{D.when}</th><th>{D.what}</th><th>{D.who}</th><th>{D.device}</th></tr></thead>
            <tbody>
              {list.map((a) => {
                const e = eff.get(a.id);
                return (
                  <tr key={a.id} data-voided={e?.voided ?? false}>
                    <td className="num">{formatClock(a.at)}</td>
                    <td>
                      {describe(a)}
                      {e?.voided && <span className="tag">{D.voided}</span>}
                      {e?.edited && <span className="tag">{D.edited}</span>}
                    </td>
                    <td>{D.actor[a.actor]}</td>
                    <td>{a.device}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
