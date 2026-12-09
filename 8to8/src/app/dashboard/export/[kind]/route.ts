import { toCsv } from '@/core/csv';
import { hasRole } from '@/core/session';
import { formatClock } from '@/core/time';
import { loadDashboard } from '../../data';

export const dynamic = 'force-dynamic';

const km = (dam: number) => Math.round(dam) / 100;
const minutes = (ms: number) => Math.round(ms / 600) / 100;

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  if (!(await hasRole('admin'))) return new Response('Non autorisé', { status: 401 });
  const { kind } = await params;
  const d = await loadDashboard();
  const team = (id: string) => d.teamById.get(id)?.name ?? id;
  const runner = (id: string) => {
    const r = d.runnerById.get(id);
    return r ? `${r.firstName} ${r.lastName}` : id;
  };
  let rows: Record<string, string | number>[];

  if (kind === 'teams') {
    rows = d.teams.map((t) => ({
      rang: t.rank, equipe: t.team.name, tapis: t.team.treadmill, distance_km: km(t.totalDam), ecart_km: km(t.gapDam),
      ajustements_km: km(t.race.adjustDam), relais: t.switches, temps_de_course_min: minutes(t.runMs), tapis_en_pause_min: minutes(t.race.pausedMs),
    }));
  } else if (kind === 'runners') {
    rows = d.stats
      .filter((s) => d.teamById.has(s.teamId))
      .sort((a, b) => team(a.teamId).localeCompare(team(b.teamId)) || b.dam - a.dam)
      .map((s) => ({
        equipe: team(s.teamId), coureur: runner(s.runnerId), dossard: d.runnerById.get(s.runnerId)?.bib ?? '',
        distance_km: km(s.dam), temps_min: minutes(s.runMs), relais: s.stints, plus_long_relais_km: km(s.longestStintDam),
        part_distance_pct: Math.round(s.sharePct * 10) / 10, part_temps_pct: Math.round(s.timeSharePct * 10) / 10,
      }));
  } else if (kind === 'stints') {
    rows = d.teams.flatMap((t) =>
      t.race.stints.map((s, i) => ({
        equipe: t.team.name, numero: i + 1, coureur: runner(s.runnerId), debut: formatClock(s.startAt), fin: s.endAt ? formatClock(s.endAt) : '',
        distance_km: km(s.dam), temps_min: minutes(s.runMs),
      })),
    );
  } else if (kind === 'readings') {
    rows = d.race.effective.flatMap((a) =>
      a.kind === 'reading'
        ? [{
            heure: formatClock(a.at), equipe: team(a.teamId), coureur_sur_le_tapis: runner(a.runnerId), affichage_km: km(a.dam) as string | number,
            remise_a_zero: a.reset ? 'oui' : '', annule: a.voided ? 'oui' : '', corrige: a.edited ? 'oui' : '', auteur: a.actor, appareil: a.device,
          }]
        : a.kind === 'switch'
          ? [{
              heure: formatClock(a.at), equipe: team(a.teamId), coureur_sur_le_tapis: runner(a.runnerId), affichage_km: '' as string | number,
              remise_a_zero: '', annule: a.voided ? 'oui' : '', corrige: a.edited ? 'oui' : '', auteur: a.actor, appareil: a.device,
            }]
          : [],
    );
  } else {
    return new Response('Introuvable', { status: 404 });
  }

  return new Response(toCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="8to8-${kind}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
