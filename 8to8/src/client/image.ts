/** Taille maximale envoyée au serveur, sous la limite de 400 ko de la base. */
const MAX_BYTES = 360_000;

const bytesOf = (dataUrl: string) => Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);

function load(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image'));
    };
    img.src = url;
  });
}

export type ShrinkMode = 'photo' | 'logo' | 'picture' | 'proof';

/**
 * Réduit une image dans le navigateur avant envoi.
 * photo : carré de 256 px recadré au centre, JPEG. logo : 800 px au plus, PNG (transparence gardée).
 * picture : 1600 px au plus, JPEG. proof : photo justificative, 1024 px au plus, JPEG léger (une centaine de ko).
 */
export async function shrinkImage(file: File, mode: ShrinkMode): Promise<string> {
  const img = await load(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  const draw = (max: number) => {
    if (mode === 'photo') {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      canvas.width = canvas.height = Math.min(max, side);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    } else {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.round(img.naturalWidth * k);
      canvas.height = Math.round(img.naturalHeight * k);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (mode !== 'logo') {
        // Le JPEG n'a pas de transparence : un logo détouré se retrouverait sur fond noir.
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }
  };

  let max = mode === 'photo' ? 256 : mode === 'logo' ? 800 : mode === 'proof' ? 1024 : 1600;
  const limit = mode === 'proof' ? 160_000 : MAX_BYTES;
  for (let i = 0; i < 6; i++) {
    draw(max);
    if (mode === 'logo') {
      const png = canvas.toDataURL('image/png');
      if (bytesOf(png) <= MAX_BYTES) return png;
    } else {
      for (const q of mode === 'proof' ? [0.6, 0.45] : [0.85, 0.7, 0.55]) {
        const jpg = canvas.toDataURL('image/jpeg', q);
        if (bytesOf(jpg) <= limit) return jpg;
      }
    }
    max = Math.round(max * 0.75);
  }
  throw new Error('image');
}
