import { requireRole } from '@/core/session';
import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import { addMedia, deleteMedia } from '../../actions';
import { Flash, type FlashParams } from '../../Flash';
import { ImageField } from '../../ImageField';
import { ConfirmSubmit, SubmitButton } from '../../Tools';

const T = fr.admin.media;

export default async function Medias({ searchParams }: { searchParams: FlashParams }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin');
  const flash = await searchParams;
  const { media, teams, runners } = await getStore().load();
  const list = [...media].sort((a, b) => a.sort - b.sort);
  const active = teams.filter((t) => !t.archived).sort((a, b) => a.sort - b.sort);
  const people = runners.filter((r) => !r.archived);
  const group = (title: string, note: string, items: typeof list) => (
    <section>
      <h2>{title} <small className="muted">{items.length}</small></h2>
      <p className="muted">{note}</p>
      {items.length === 0 && <p className="muted">{T.none}</p>}
      <ul className="media-list">
        {items.map((m) => (
          <li key={m.id} className="card">
            {m.imageId ? <img src={`/img/${m.imageId}`} alt="" /> : <span className="media-video">▶</span>}
            <div>
              <strong>{m.title || T[m.kind]}</strong>
              <span className="muted">{T[m.kind]}{m.url ? ` · ${m.url}` : ''}</span>
            </div>
            <form action={deleteMedia}><input type="hidden" name="id" value={m.id} /><ConfirmSubmit label={fr.common.delete} question={fr.common.deleteAsk(m.title || T[m.kind])} /></form>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <>
      <h1>{fr.admin.nav.media}</h1>
      <p className="muted">{T.intro}</p>
      <Flash {...flash} />
      <nav className="dash-filter">
        <a href="#partenaires">{T.partners}</a><a href="#equipes">{T.teamLogos}</a><a href="#participants">{T.people}</a><a href="#ecran">{T.screen}</a><a href="#ajouter">{T.add}</a>
      </nav>

      <div id="partenaires">{group(T.partners, T.partnersNote, list.filter((m) => m.kind === 'sponsor'))}</div>

      <section id="equipes">
        <h2>{T.teamLogos} <small className="muted">{active.filter((t) => t.logoId).length}/{active.length}</small></h2>
        <p className="muted">{T.teamLogosNote}</p>
        <div className="media-grid">
          {active.map((t) => (
            <a key={t.id} href={`/admin/equipes/${t.id}`} className="card media-tile" data-missing={!t.logoId}>
              {t.logoId ? <img src={`/img/${t.logoId}`} alt="" /> : <span className="media-empty" style={{ background: t.color }}>{t.name.slice(0, 1)}</span>}
              <strong>{t.name}</strong>
              <span className="muted">{t.logoId ? T.change : T.missing}</span>
            </a>
          ))}
        </div>
      </section>

      <section id="participants">
        <h2>{T.people} <small className="muted">{people.filter((r) => r.photoId).length}/{people.length}</small></h2>
        <p className="muted">{T.peopleNote}</p>
        {active.map((t) => {
          const own = people.filter((r) => r.teamId === t.id).sort((a, b) => a.sort - b.sort);
          return (
            <div key={t.id} className="media-team">
              <h3><a href={`/admin/equipes/${t.id}`}>{t.name}</a> <small className="muted">{own.filter((r) => r.photoId).length}/{own.length}</small></h3>
              <div className="media-grid media-faces">
                {own.map((r) => (
                  <a key={r.id} href={`/admin/equipes/${t.id}`} className="media-tile" data-missing={!r.photoId}>
                    {r.photoId ? <img src={`/img/${r.photoId}`} alt="" /> : <span className="media-empty" style={{ background: t.color }}>{r.firstName.slice(0, 1)}{r.lastName.slice(0, 1)}</span>}
                    <span>{r.firstName} {r.lastName}</span>
                  </a>
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <div id="ecran">{group(T.screen, T.screenNote, list.filter((m) => m.kind !== 'sponsor'))}</div>

      <h2 id="ajouter">{T.add}</h2>
      <form action={addMedia} className="card form">
        <label className="f">
          {T.kind}
          <select name="kind" defaultValue="sponsor">
            <option value="sponsor">{T.sponsor}</option>
            <option value="image">{T.image}</option>
            <option value="video">{T.video}</option>
          </select>
        </label>
        <label className="f">{T.title}<input name="title" maxLength={60} /></label>
        <div className="f-wide"><ImageField name="image" currentId={null} mode="picture" label={T.file} /></div>
        <label className="f f-wide">{T.url}<input name="url" type="url" placeholder="https://" /></label>
        <div className="form-foot f-wide"><SubmitButton className="b b-main">{T.add}</SubmitButton></div>
      </form>
    </>
  );
}
