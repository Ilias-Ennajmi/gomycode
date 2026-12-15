'use client';

/**
 * Un seul contexte audio pour toute la page. Sur iPhone, un contexte créé hors d'un toucher reste muet :
 * on le crée (ou le réveille) au premier toucher, puis chaque bip le réutilise.
 */
let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    try {
      ctx = new Ctx();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return ctx;
}

let armed = false;
/** À appeler une fois : le premier toucher de l'écran débloque le son pour la suite. */
export function armSound(): void {
  if (armed || typeof window === 'undefined') return;
  armed = true;
  const unlock = () => {
    const c = getCtx();
    if (!c) return;
    // Un son silencieux, joué pendant le toucher : c'est ce qu'iOS exige pour ouvrir le son.
    const o = c.createOscillator();
    const g = c.createGain();
    g.gain.value = 0;
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + 0.01);
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  // Retour sur la page après la veille : le contexte a pu être suspendu.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ctx?.state === 'suspended') void ctx.resume().catch(() => {});
  });
}

/** Le son est-il prêt (contexte réveillé) ? */
export function soundReady(): boolean {
  return ctx?.state === 'running';
}

function tones(notes: readonly (readonly [freq: number, start: number, len: number])[], volume: number): void {
  const c = getCtx();
  if (!c) return;
  const t0 = c.currentTime + 0.02;
  for (const [freq, start, len] of notes) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    // Attaque et fin douces : plus fort sans claquer.
    g.gain.setValueAtTime(0, t0 + start);
    g.gain.linearRampToValueAtTime(volume, t0 + start + 0.01);
    g.gain.setValueAtTime(volume, t0 + start + len - 0.02);
    g.gain.linearRampToValueAtTime(0, t0 + start + len);
    o.connect(g).connect(c.destination);
    o.start(t0 + start);
    o.stop(t0 + start + len + 0.01);
  }
}

/** Bip court du compte à rebours. */
export function tick(freq = 660): void {
  try {
    navigator.vibrate?.(80);
    tones([[freq, 0, 0.15]], 0.5);
  } catch {
    // Pas de son : le compte à rebours reste à l'écran.
  }
}

/** Sonnerie d'appel : trois notes, bien audibles à côté d'un tapis. */
export function ring(): void {
  try {
    navigator.vibrate?.([200, 100, 200, 100, 400]);
    tones(
      [
        [880, 0, 0.22],
        [1175, 0.27, 0.22],
        [880, 0.54, 0.22],
        [1175, 0.81, 0.3],
      ],
      0.8,
    );
  } catch {
    // Pas de son sur cet appareil : le bandeau reste affiché.
  }
}
