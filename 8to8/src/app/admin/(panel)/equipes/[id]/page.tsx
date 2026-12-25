import { requireRole } from '@/core/session';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import type { Runner } from '@/core/types';
import { Avatar } from '../../../../Avatar';
import { deleteRunner, deleteTeam, moveRunner, saveRunner } from '../../../actions';
import { Flash, type FlashParams } from '../../../Flash';
import { ImageField } from '../../../ImageField';
import { TeamForm } from '../../../TeamForm';
import { ConfirmSubmit, SubmitButton } from '../../../Tools';

const T = fr.admin.teams;

function RunnerForm({ teamId, runner }: { teamId: string; runner?: Runner }) {
  return (
    <form action={saveRunner} className="form">
      <input type="hidden" name="teamId" value={teamId} />
      {runner && <input type="hidden" name="id" value={runner.id} />}
      <label className="f">{T.firstName}<input name="firstName" defaultValue={runner?.firstName} maxLength={30} required /></label>
      <label className="f">{T.lastName}<input name="lastName" defaultValue={runner?.lastName} maxLength={30} required /></label>
      <label className="f">{T.bib}<input name="bib" defaultValue={runner?.bib} maxLength={4} inputMode="numeric" /></label>
      <label className="f">{T.phone}<input name="phone" defaultValue={runner?.phone} maxLength={20} inputMode="tel" /></label>
      <label className="f">
        {T.size}
        <select name="size" defaultValue={runner?.size ?? ''}>
          {['', 'XS', 'S', 'M', 'L', 'XL', 'XXL'].map((s) => <option key={s} value={s}>{s || '—'}</option>)}
        </select>
      </label>
      <div className="f-wide"><ImageField name="photo" currentId={runner?.photoId ?? null} mode="photo" label={T.photo} /></div>
      <div className="form-foot f-wide"><SubmitButton className="b b-main">{runner ? fr.common.save : T.addRunner}</SubmitButton></div>
    </form>
  );
}

export default async function TeamPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: FlashParams }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const { id } = await params;
  const flash = await searchParams;
  const { teams, runners, settings } = await getStore().load();
  const team = teams.find((t) => t.id === id);
  if (!team) notFound();
  const list = runners.filter((r) => r.teamId === id && !r.archived).sort((a, b) => a.sort - b.sort);
  const archived = runners.filter((r) => r.teamId === id && r.archived);
  const active = teams.filter((t) => !t.archived && t.id !== id);

  return (
    <>
      <p><Link href="/admin">← {fr.admin.nav.teams}</Link></p>
      <h1 style={{ borderLeft: `12px solid ${team.color}`, paddingLeft: 14 }}>{team.name}</h1>
      <Flash {...flash} />
      <TeamForm team={team} nextTreadmill={team.treadmill} usedColors={active.map((t) => t.color)} />

      <h2>{T.runners} <span className="muted">({list.length} / {settings.maxTeamSize})</span></h2>
      {(list.length < settings.minTeamSize || list.length > settings.maxTeamSize) && (
        <p className="flash" data-tone="warn">{T.sizeWarn(settings.minTeamSize, settings.maxTeamSize)}</p>
      )}
      <ul className="runner-list">
        {list.map((r, i) => (
          <li key={r.id} className="card">
            <details>
              <summary>
                <Avatar photoId={r.photoId} firstName={r.firstName} lastName={r.lastName} color={team.color} size={44} />
                <strong>{r.firstName} {r.lastName}</strong>
                {r.bib && <span className="muted">n° {r.bib}</span>}
              </summary>
              <RunnerForm teamId={id} runner={r} />
            </details>
            <div className="runner-tools">
              <form action={moveRunner}>
                <input type="hidden" name="teamId" value={id} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="dir" value="up" />
                <button className="b b-line b-icon" disabled={i === 0} aria-label={T.up}>↑</button>
              </form>
              <form action={moveRunner}>
                <input type="hidden" name="teamId" value={id} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="dir" value="down" />
                <button className="b b-line b-icon" disabled={i === list.length - 1} aria-label={T.down}>↓</button>
              </form>
              <form action={deleteRunner}>
                <input type="hidden" name="teamId" value={id} /><input type="hidden" name="id" value={r.id} />
                <ConfirmSubmit label={T.deleteRunner} question={fr.common.deleteAsk(`${r.firstName} ${r.lastName}`)} />
              </form>
            </div>
          </li>
        ))}
      </ul>
      {archived.length > 0 && <p className="muted">{T.archived} : {archived.map((r) => `${r.firstName} ${r.lastName}`).join(', ')}</p>}

      {list.length < settings.maxTeamSize && (
        <>
          <h2>{T.addRunner}</h2>
          <div className="card"><RunnerForm teamId={id} /></div>
        </>
      )}

      <form action={deleteTeam} className="danger-zone">
        <input type="hidden" name="id" value={id} />
        <p className="muted">{T.deleteNote}</p>
        <ConfirmSubmit label={T.deleteTeam} question={fr.common.deleteAsk(team.name)} className="b b-danger" />
      </form>
    </>
  );
}
