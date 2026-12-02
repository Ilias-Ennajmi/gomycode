'use client';

import { useState } from 'react';
import { shrinkImage, type ShrinkMode } from '@/client/image';
import { fr } from '@/core/fr';

/**
 * Champ image. Envoie dans le formulaire : l'image réduite (data URL) si elle a changé,
 * « keep » pour garder l'actuelle, rien pour la retirer.
 */
export function ImageField({ name, currentId, mode, label, fallback }: {
  name: string; currentId: string | null; mode: ShrinkMode; label: string; fallback?: string;
}) {
  const [value, setValue] = useState(currentId ? 'keep' : '');
  const [preview, setPreview] = useState<string | null>(currentId ? `/img/${currentId}` : null);
  const [error, setError] = useState(false);
  const T = fr.admin.image;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const url = await shrinkImage(file, mode);
      setValue(url);
      setPreview(url);
      setError(false);
    } catch {
      setError(true);
    }
  };

  const shown = preview ?? fallback ?? null;
  return (
    <div className="imgf" data-mode={mode}>
      <span className="imgf-label">{label}</span>
      <div className="imgf-row">
        <span className="imgf-preview">{shown && <img src={shown} alt="" />}</span>
        <label className="b b-line">
          {preview ? T.change : T.choose}
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        {preview && (
          <button type="button" className="b b-text" onClick={() => { setValue(''); setPreview(null); }}>{T.remove}</button>
        )}
      </div>
      {error && <p className="flash" data-tone="err">{fr.admin.errImage}</p>}
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
