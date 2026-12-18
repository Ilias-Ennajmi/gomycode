'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fr } from '@/core/fr';
import { requireRole, sealSecret } from '@/core/session';
import { getStore } from '@/core/store';
import type { Id, Media } from '@/core/types';
import { planImport } from '@/core/importer';
import { validateRunner, validateSettings, validateTeam } from '@/core/validate';
import { TEAM_COLORS } from './colors';

const E = fr.admin;
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

function back(path: string, flag: 'ok' | 'err', message: string): never {
  revalidatePath('/admin', 'layout');
  redirect(`${path}?${flag}=${encodeURIComponent(message)}`);
}

/** Champ image : « keep » garde l'actuelle, vide la retire, sinon c'est une nouvelle image à enregistrer. */
async function imageFrom(f: FormData, key: string, current: Id | null): Promise<Id | null | { error: string }> {
  const v = str(f, key);
  if (v === 'keep') return current;
  if (v === '') return null;
  try {
    return await getStore().putImage(v);
  } catch {
    return { error: E.errImage };
  }
}

export async function saveTeam(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const id = str(form, 'id') || randomUUID();
  const existing = data.teams.find((t) => t.id === id);
  const path = existing ? `/admin/equipes/${id}` : '/admin';
  const logoId = await imageFrom(form, 'logo', existing?.logoId ?? null);
  if (logoId && typeof logoId === 'object') back(path, 'err', logoId.error);
  const team = validateTeam({
    id, name: form.get('name'), color: form.get('color'), treadmill: form.get('treadmill'), captain: form.get('captain'),
    logoId: logoId as Id | null, sort: existing?.sort ?? data.teams.length,
  });
  if ('error' in team) back(path, 'err', team.error);
  await store.saveTeam({ ...team, archived: existing?.archived ?? false });
  back(`/admin/equipes/${id}`, 'ok', E.saved);
}

export async function deleteTeam(form: FormData) {
  await requireRole('admin');
  await getStore().remove('team', str(form, 'id'));
  back('/admin', 'ok', E.saved);
}

export async function saveRunner(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const teamId = str(form, 'teamId');
  const path = `/admin/equipes/${teamId}`;
  if (!data.teams.some((t) => t.id === teamId)) back('/admin', 'err', E.errName);
  const id = str(form, 'id') || randomUUID();
  const existing = data.runners.find((r) => r.id === id);
  const photoId = await imageFrom(form, 'photo', existing?.photoId ?? null);
  if (photoId && typeof photoId === 'object') back(path, 'err', photoId.error);
  const runner = validateRunner(
    {
      id, teamId, firstName: form.get('firstName'), lastName: form.get('lastName'), bib: form.get('bib'), phone: form.get('phone'),
      size: form.get('size'), photoId: photoId as Id | null,
      sort: existing?.sort ?? data.runners.filter((r) => r.teamId === teamId).reduce((n, r) => Math.max(n, r.sort + 1), 0),
    },
    data.runners, data.settings,
  );
  if ('error' in runner) back(path, 'err', runner.error);
  await store.saveRunner({ ...runner, archived: existing?.archived ?? false });
  back(path, 'ok', E.saved);
}

export async function deleteRunner(form: FormData) {
  await requireRole('admin');
  await getStore().remove('runner', str(form, 'id'));
  back(`/admin/equipes/${str(form, 'teamId')}`, 'ok', E.saved);
}

/** Monte ou descend un coureur dans l'ordre de son équipe. */
export async function moveRunner(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const teamId = str(form, 'teamId');
  const list = data.runners.filter((r) => r.teamId === teamId && !r.archived).sort((a, b) => a.sort - b.sort);
  const i = list.findIndex((r) => r.id === str(form, 'id'));
  const j = i + (str(form, 'dir') === 'up' ? -1 : 1);
  if (i >= 0 && j >= 0 && j < list.length) {
    [list[i], list[j]] = [list[j], list[i]];
    for (const [k, r] of list.entries()) if (r.sort !== k) await store.saveRunner({ ...r, sort: k });
  }
  back(`/admin/equipes/${teamId}`, 'ok', E.saved);
}

export async function saveSettings(form: FormData) {
  await requireRole('admin');
  const patch = validateSettings({
    name: form.get('name'), date: form.get('date'), start: form.get('start'), end: form.get('end'),
    minTeamSize: form.get('minTeamSize'), maxTeamSize: form.get('maxTeamSize'), maxSpeedKmh: form.get('maxSpeedKmh'),
    maxJumpKm: form.get('maxJumpKm'), milestoneKm: form.get('milestoneKm'), minRunMin: form.get('minRunMin'), warnBeforeMin: form.get('warnBeforeMin'), minStintMin: form.get('minStintMin'),
    notRunAfterMin: form.get('notRunAfterMin'), roundMin: form.get('roundMin'), autoPublishMin: form.get('autoPublishMin'), proof: form.get('proof'),
  });
  if ('error' in patch) back('/admin/reglages', 'err', patch.error);
  // Pendant une répétition les horaires affichés sont fictifs : on ne les enregistre pas comme les vrais.
  const rehearsal = (await getStore().load()).settings.rehearsal;
  if (rehearsal) {
    delete patch.startAt;
    delete patch.endAt;
  }
  await getStore().saveSettings(patch);
  back('/admin/reglages', 'ok', rehearsal ? E.savedNoTimes : E.saved);
}

export async function saveBrand(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const { brand } = (await store.load()).settings;
  const asicsId = await imageFrom(form, 'asics', brand.asicsId);
  const planetId = await imageFrom(form, 'planet', brand.planetId);
  for (const v of [asicsId, planetId]) if (v && typeof v === 'object') back('/admin/reglages', 'err', v.error);
  await store.saveSettings({ brand: { asicsId: asicsId as Id | null, planetId: planetId as Id | null } });
  back('/admin/reglages', 'ok', E.saved);
}

export async function saveSecrets(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  for (const kind of ['admin'] as const) {
    const v = str(form, kind);
    if (v === '') continue;
    if (v.length < 4 || v.length > 100) back('/admin/reglages', 'err', E.errSecret);
    await store.setSecret(kind, v);
    await store.saveSettings({ vault: { admin: sealSecret(v) } });
  }
  back('/admin/reglages', 'ok', E.saved);
}

export async function addMedia(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const kind = str(form, 'kind') as Media['kind'];
  if (!['sponsor', 'image', 'video'].includes(kind)) back('/admin/medias', 'err', E.errNumber);
  let imageId: Id | null = null;
  let url = '';
  if (kind === 'video') {
    url = str(form, 'url');
    if (!/^https:\/\/[^\s"'<>]{4,500}$/.test(url)) back('/admin/medias', 'err', E.errUrl);
  } else {
    const img = await imageFrom(form, 'image', null);
    if (!img || typeof img === 'object') back('/admin/medias', 'err', E.errImage);
    imageId = img as Id;
  }
  const sort = (await store.load()).media.reduce((n, m) => Math.max(n, m.sort + 1), 0);
  await store.saveMedia({ id: randomUUID(), kind, title: str(form, 'title').slice(0, 60), imageId, url, sort });
  back('/admin/medias', 'ok', E.saved);
}

export async function deleteMedia(form: FormData) {
  await requireRole('admin');
  await getStore().remove('media', str(form, 'id'));
  back('/admin/medias', 'ok', E.saved);
}

/** Import d'un tableur : tout est revérifié ici contre la base à jour. Une seule erreur, et rien n'est écrit. */
export async function importRoster(form: FormData) {
  await requireRole('admin');
  const store = getStore();
  const data = await store.load();
  const text = String(form.get('text') ?? '').slice(0, 200_000);
  const plan = planImport(text, data, randomUUID, TEAM_COLORS);
  if (plan.issues.length > 0) {
    const i = plan.issues[0];
    back('/admin/import', 'err', `${i.line ? `${fr.importer.line} ${i.line} : ` : ''}${i.message}`);
  }
  if (plan.teams.length + plan.runners.length === 0) back('/admin/import', 'err', fr.importer.nothing);
  for (const t of plan.teams) await store.saveTeam(t);
  for (const r of plan.runners) await store.saveRunner(r);
  back('/admin', 'ok', fr.importer.done(plan.counts.newRunners, plan.counts.updatedRunners, plan.counts.newTeams));
}
