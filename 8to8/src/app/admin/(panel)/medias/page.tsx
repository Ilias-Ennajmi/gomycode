import { fr } from '@/core/fr';
import { getStore } from '@/core/store';
import { addMedia, deleteMedia } from '../../actions';
import { Flash, type FlashParams } from '../../Flash';
import { ImageField } from '../../ImageField';

const T = fr.admin.media;

export default async function Medias({ searchParams }: { searchParams: FlashParams }) {
  const flash = await searchParams;
  const { media } = await getStore().load();
  const list = [...media].sort((a, b) => a.sort - b.sort);

  return (
    <>
      <h1>{fr.admin.nav.media}</h1>
      <p className="muted">{T.intro}</p>
      <Flash {...flash} />
      {list.length === 0 && <p className="muted">{T.none}</p>}
      <ul className="media-list">
        {list.map((m) => (
          <li key={m.id} className="card">
            {m.imageId ? <img src={`/img/${m.imageId}`} alt="" /> : <span className="media-video">▶</span>}
            <div>
              <strong>{m.title || T[m.kind]}</strong>
              <span className="muted">{T[m.kind]}{m.url ? ` · ${m.url}` : ''}</span>
            </div>
            <form action={deleteMedia}><input type="hidden" name="id" value={m.id} /><button className="b b-text">{fr.common.delete}</button></form>
          </li>
        ))}
      </ul>

      <h2>{T.add}</h2>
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
        <div className="form-foot f-wide"><button className="b b-main">{T.add}</button></div>
      </form>
    </>
  );
}
