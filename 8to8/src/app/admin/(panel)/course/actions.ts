'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { postActions } from '@/core/api';
import type { ActionPayload } from '@/core/types';
import { fr } from '@/core/fr';
import { computeRace } from '@/core/race';
import { requireRole } from '@/core/session';
import { getStore } from '@/core/store';

const C = fr.course;
const back = (kind: 'ok' | 'err', msg: string, hash = ''): never => redirect(`/admin/course?${kind}=${encodeURIComponent(msg)}${hash}`);

/** Envoie des actions de l'organisateur, dans l'ordre, comme le ferait la tablette « Départ & saisies ». */
async function send(list: ActionPayload[]): Promise<boolean> {
  const store = getStore();
  const { settings } = await store.load();
  const now = Date.now();
  const res = await postActions(
    store, { role: 'admin' },
    { epoch: settings.epoch ?? 0, actions: list.map((p, i) => ({ ...p, id: randomUUID(), at: now + i, device: 'course' })) },
    now,
  );
  revalidatePath('/admin/course');
  return res.status === 200;
}

/**
 * Premier coureur d'un tapis, avant le départ : seulement le nom, le tapis part de 0,00 km.
 * Changer d'avis remplace le choix précédent (l'ancien relevé de départ est annulé, pas effacé).
 */
export async function chooseFirst(form: FormData) {
  await requireRole('admin');
  const teamId = String(form.get('teamId') ?? '');
  const runnerId = String(form.get('runnerId') ?? '');
  const data = await getStore().load();
  const runner = data.runners.find((r) => r.id === runnerId && r.teamId === teamId);
  if (!runner) back('err', C.bad);
  const race = computeRace(data.settings, data.teams, data.actions, Date.now());
  if (race.status !== 'before' || race.locked) back('err', C.firstBad);
  const old = race.effective.filter((a) => a.kind === 'reading' && a.teamId === teamId && !a.voided);
  const ok = await send([
    ...old.map((a) => ({ kind: 'void' as const, target: a.id })),
    { kind: 'reading', teamId, runnerId, dam: 0 },
  ]);
  ok ? back('ok', C.firstSet(`${runner!.firstName} ${runner!.lastName}`), `#t-${teamId}`) : back('err', C.bad);
}

export async function startRace() {
  await requireRole('admin');
  const data = await getStore().load();
  const race = computeRace(data.settings, data.teams, data.actions, Date.now());
  const missing = data.teams.filter((t) => !t.archived && race.teams[t.id]?.lastDam == null);
  if (race.status !== 'before') back('err', C.bad);
  if (missing.length > 0) back('err', C.missing(missing.map((t) => t.name).join(', ')));
  (await send([{ kind: 'start' }])) ? back('ok', C.started) : back('err', C.bad);
}

/** Pause générale, reprise, verrou : une action simple de l'organisateur. */
export async function raceControl(form: FormData) {
  await requireRole('admin');
  const kind = String(form.get('kind') ?? '');
  if (kind !== 'pause' && kind !== 'resume' && kind !== 'lock' && kind !== 'unlock') back('err', C.bad);
  (await send([{ kind } as ActionPayload])) ? back('ok', C.done) : back('err', C.bad);
}

/** Met un arbitre au tapis : c'est son téléphone qui sonne et ouvre le clavier, les autres passent en veille. */
export async function setDuty(form: FormData) {
  await requireRole('admin');
  const teamId = String(form.get('teamId') ?? '');
  const holderId = String(form.get('holderId') ?? '');
  const ref = (await getStore().load()).referees.find((r) => r.id === holderId);
  (await send([{ kind: 'duty', teamId, holderId }])) ? back('ok', C.dutySet(ref?.name ?? ''), `#t-${teamId}`) : back('err', C.bad);
}
