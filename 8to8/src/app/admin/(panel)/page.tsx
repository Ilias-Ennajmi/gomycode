import { requireRole } from '@/core/session';
import Link from 'next/link';
import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import { Flash, type FlashParams } from '../Flash';
import { TeamForm } from '../TeamForm';

const T = fr.admin.teams;

export default async function Teams({ searchParams }: { searchParams: FlashParams }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const flash = await searchParams;
  const { teams, runners, settings } = await getStore().load();
  const list = [...teams].sort((a, b) => a.sort - b.sort);
  const count = (id: string) => runners.filter((r) => r.teamId === id && !r.archived).length;
  const active = list.filter((t) => !t.archived);

  return (
    <>
      <h1>{fr.admin.nav.teams}</h1>
      <Flash {...flash} />
      {list.length === 0 && <p className="muted">{T.none}</p>}
      <ul className="team-list">
        {list.map((t) => {
          const n = count(t.id);
          const bad = !t.archived && (n < settings.minTeamSize || n > settings.maxTeamSize);
          return (
            <li key={t.id} data-archived={t.archived}>
              <Link href={`/admin/equipes/${t.id}`} style={{ '--team': t.color } as React.CSSProperties}>
                <span className="team-no">{fr.common.treadmill} {t.treadmill}</span>
                <strong>{t.name}</strong>
                <span className="muted">{T.members(n)}{t.archived ? ` · ${T.archived}` : ''}</span>
                {bad && <span className="chip-warn">{T.sizeWarn(settings.minTeamSize, settings.maxTeamSize)}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <p><Link className="b b-line" href="/admin/import">{fr.importer.title}</Link></p>
      <h2>{T.newTeam}</h2>
      <TeamForm nextTreadmill={active.reduce((n, t) => Math.max(n, t.treadmill), 0) + 1} usedColors={active.map((t) => t.color)} />
    </>
  );
}
