import { requireRole } from '@/core/session';
import { fr } from '@/core/fr';
import { Flash, type FlashParams } from '../../Flash';
import { podiumPhase, type PodiumPhase } from '@/core/podium';
import { computeRace } from '@/core/race';
import { getStore } from '@/core/store';
import { backToLive, clearBanner, forceMedia, forceWidget, sendBanner, jumpPodium, startPodium, stopPodium } from '../regie/actions';

const R = fr.regie;
const W = fr.screen.w;

const Back = () => <input type="hidden" name="back" value="remote" />;

/** La régie de l'écran, pensée pour un téléphone tenu d'une main : de gros boutons, rien à saisir sauf une annonce. */
export default async function Telecommande({ searchParams }: { searchParams: FlashParams }) {
  // Chaque page vérifie elle-même : le contrôle du gabarit ne protège pas toutes les requêtes.
  await requireRole('admin', '/admin/telecommande');
  const flash = await searchParams;
  const data = await getStore().load();
  const s = data.settings.screen;
  const now = Date.now();
  const finished = computeRace(data.settings, data.teams, data.actions, now).status === 'finished';
  const media = [...data.media].sort((a, b) => a.sort - b.sort);
  const forcedKey = s.forced?.kind === 'widget' ? s.forced.key : null;
  const forcedMedia = s.forced?.kind === 'media' ? s.forced.id : null;
  const bannerOn = s.banner !== null && s.banner.until > now;
  const showing = forcedKey ? W[forcedKey] : forcedMedia ? (media.find((m) => m.id === forcedMedia)?.title || fr.admin.nav.media) : R.rotationNow;

  return (
    <div className="remote">
      <h1>{R.remote}</h1>
      <Flash {...flash} />
      <p className="muted">{R.remoteIntro}</p>
      <p className="remote-now">{R.showing} <strong>{s.podiumAt ? R.podium : showing}</strong></p>

      <form action={backToLive}><Back /><button className="remote-btn" data-on={!s.forced && !s.podiumAt}>{R.rotationNow}</button></form>

      <div className="remote-grid">
        {s.widgets.map((w) => (
          <form key={w.key} action={forceWidget}>
            <Back /><input type="hidden" name="key" value={w.key} />
            <button className="remote-btn" data-on={forcedKey === w.key}>{W[w.key]}</button>
          </form>
        ))}
      </div>

      {media.length > 0 && (
        <>
          <h2>{fr.admin.nav.media}</h2>
          <div className="remote-grid">
            {media.map((m) => (
              <form key={m.id} action={forceMedia}>
                <Back /><input type="hidden" name="id" value={m.id} />
                <button className="remote-btn remote-media" data-on={forcedMedia === m.id}>
                  {m.imageId ? <img src={`/img/${m.imageId}`} alt="" /> : <span>▶</span>}
                  {m.title || fr.admin.media[m.kind]}
                </button>
              </form>
            ))}
          </div>
        </>
      )}

      <h2>{R.banner}</h2>
      {bannerOn && (
        <form action={clearBanner}><Back /><button className="remote-btn" data-on="true">{R.bannerClear} : « {s.banner?.text} »</button></form>
      )}
      <div className="remote-grid">
        {R.quick.map((text) => (
          <form key={text} action={sendBanner}>
            <Back /><input type="hidden" name="text" value={text} /><input type="hidden" name="minutes" value="3" />
            <button className="remote-btn">{text}</button>
          </form>
        ))}
      </div>
      <form action={sendBanner} className="remote-banner">
        <Back /><input type="hidden" name="minutes" value="3" />
        <input name="text" maxLength={80} required placeholder={R.bannerText} aria-label={R.bannerText} />
        <button className="remote-btn" data-on="true">{R.bannerSend}</button>
      </form>

      <h2>{R.podium}</h2>
      {s.podiumAt
        ? (
          <>
            {(['podium', 'winner', 'ranking'] as PodiumPhase[]).map((ph) => (
              <form key={ph} action={jumpPodium}><Back /><input type="hidden" name="phase" value={ph} /><button className="remote-btn" data-on={podiumPhase(s.podiumAt, now) === ph}>{R.podiumJump[ph]}</button></form>
            ))}
            <form action={stopPodium}><Back /><button className="remote-btn">{R.podiumStop}</button></form>
          </>
        )
        : <form action={startPodium}><Back /><button className="remote-btn" data-on="true" disabled={!finished}>{R.podiumStart}</button></form>}
      {!finished && !s.podiumAt && <p className="muted">{R.podiumNote}</p>}
    </div>
  );
}
