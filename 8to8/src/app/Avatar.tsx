/** Photo du coureur, ou ses initiales sur la couleur de l'équipe. */
export function Avatar({ photoId, firstName, lastName, color, size }: {
  photoId: string | null; firstName: string; lastName: string; color: string; size: number;
}) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4), background: color };
  if (photoId) return <img className="avatar" src={`/img/${photoId}`} alt="" style={style} loading="lazy" />;
  return (
    <span className="avatar avatar-initials" style={style} aria-hidden>
      {(firstName[0] ?? '').toUpperCase()}
      {(lastName[0] ?? '').toUpperCase()}
    </span>
  );
}

/** Couleur de texte lisible (bleu nuit ou blanc) sur un fond donné. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? '#00003c' : '#ffffff';
}
