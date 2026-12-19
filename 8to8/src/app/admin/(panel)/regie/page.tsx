import { AutoSubmit } from '../../AutoSubmit';
import { requireRole } from '@/core/session';
import Link from 'next/link';
import { fr } from '@/core/fr';
import { Flash, type FlashParams } from '../../Flash';
import { podiumPhase, type PodiumPhase } from '@/core/podium';
import { computeRace } from '@/core/race';
import { getStore } from '@/core/store';
import { backToLive, clearBanner, forceMedia, forceWidget, saveRotation, sendBanner, jumpPodium, startPodium, stopPodium } from './actions';
import { SubmitButton } from '../../Tools';

const R = fr.regie;
const W = fr.screen.w;

export default async function Regie({ searchParams }: { searchParams: FlashParams }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin', '/admin/regie');
  const flash = await searchParams;
  const data = await getStore().load();
  const s = data.settings.screen;
  const now = Date.now();
  const finished = computeRace(data.settings, data.teams, data.actions, now).status === 'finished';
  const media = [...data.media].sort((a, b) => a.sort - b.sort);
  const bannerOn = s.banner && s.banner.until > now;

  return (
    <>
      <h1>{fr.admin.nav.director}</h1>
      <Flash {...flash} />
      <p className="muted">{R.intro}</p>
      <p className="card regie-remote"><span className="muted">{R.remoteNote}</span> <Link className="b b-line" href="/admin/telecommande">{R.remoteLink}</Link></p>

      {s.forced && (
        <form action={backToLive} className="flash" data-tone="warn">
          {R.forced} : <strong>{s.forced.kind === 'widget' ? W[s.forced.key] : (media.find((m) => m.id === (s.forced as { id: string }).id)?.title || fr.admin.nav.media)}</strong>{' '}
          <SubmitButton className="b b-main">{R.live}</SubmitButton>
        </form>
      )}

      <h2>{R.rotation}</h2>
      <div className="card">
        <ul className="regie-rows">
          {s.widgets.map((w) => (
            <li key={w.key}>
              <label className="check"><input form="rotation" type="checkbox" name={`on-${w.key}`} defaultChecked={w.on} /> {W[w.key]}</label>
              <label className="inline"><input form="rotation" name={`sec-${w.key}`} defaultValue={w.seconds} inputMode="numeric" size={3} aria-label={`${W[w.key]} : ${R.seconds}`} /> {R.seconds}</label>
              <form action={forceWidget}><input type="hidden" name="key" value={w.key} /><button className="b b-line" data-key={w.key}>{R.force}</button></form>
            </li>
          ))}
        </ul>
        <form id="rotation" action={saveRotation} className="form-foot"><SubmitButton className="b b-main">{fr.common.save}</SubmitButton><AutoSubmit formId="rotation" /></form>
      </div>

      <h2>{fr.admin.nav.media}</h2>
      {media.length === 0 ? <p className="muted">{R.mediaNone}</p> : (
        <ul className="media-list">
          {media.map((m) => (
            <li key={m.id} className="card">
              {m.imageId ? <img src={`/img/${m.imageId}`} alt="" /> : <span className="media-video">▶</span>}
              <div><strong>{m.title || fr.admin.media[m.kind]}</strong><span className="muted">{fr.admin.media[m.kind]}</span></div>
              <form action={forceMedia}><input type="hidden" name="id" value={m.id} /><button className="b b-line">{R.fullMedia}</button></form>
            </li>
          ))}
        </ul>
      )}
      <p><Link className="b b-text" href="/admin/medias">{R.mediaManage}</Link></p>

      <h2>{R.banner}</h2>
      {bannerOn && (
        <form action={clearBanner} className="flash" data-tone="warn">{R.bannerCurrent} <strong>{s.banner?.text}</strong> <SubmitButton className="b b-main">{R.bannerClear}</SubmitButton></form>
      )}
      <form action={sendBanner} className="card form">
        <label className="f f-wide">{R.bannerText}<input name="text" maxLength={80} required /></label>
        <label className="f">{R.bannerMinutes}<input name="minutes" defaultValue={2} inputMode="numeric" /></label>
        <div className="form-foot"><SubmitButton className="b b-main">{R.bannerSend}</SubmitButton></div>
      </form>

      <h2>{R.podium}</h2>
      <div className="card">
        <p className="muted">{s.podiumAt ? R.podiumOn : R.podiumNote}</p>
        {s.podiumAt
          ? (
            <div className="podium-jump">
              {(['podium', 'winner', 'ranking'] as PodiumPhase[]).map((ph) => (
                <form key={ph} action={jumpPodium}><input type="hidden" name="phase" value={ph} /><button className={podiumPhase(s.podiumAt, now) === ph ? 'b b-main' : 'b b-line'}>{R.podiumJump[ph]}</button></form>
              ))}
              <form action={stopPodium}><button className="b b-text">{R.podiumStop}</button></form>
            </div>
          )
          : <form action={startPodium}><button className="b b-main" disabled={!finished}>{R.podiumStart}</button></form>}
      </div>
    </>
  );
}
