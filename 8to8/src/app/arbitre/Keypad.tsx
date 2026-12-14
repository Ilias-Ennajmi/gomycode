'use client';

import { useEffect, useState } from 'react';
import { fr } from '@/core/fr';
import { parseKm } from '@/core/km';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'];

/** Pavé numérique pour saisir une distance en km. Gros boutons, virgule française, clavier physique accepté. */
export function Keypad({ hint, onSubmit, skipLabel, onSkip, locked, submitLabel }: {
  hint: string | null; onSubmit: (dam: number) => void; skipLabel?: string; onSkip?: () => void;
  /** Préparation avant le bip : le clavier est là, mais rien ne se tape ni ne se valide avant le bip. */
  locked?: boolean; submitLabel?: string;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);

  const press = (k: string) => {
    if (locked) return;
    setError(false);
    setValue((v) => {
      if (k === '⌫') return v.slice(0, -1);
      if (k === ',') return v.includes(',') || v === '' ? v : `${v},`;
      const [int, dec] = v.split(',');
      if (dec !== undefined ? dec.length >= 2 : int.length >= 3) return v;
      return v + k;
    });
  };

  const submit = () => {
    if (locked) return;
    const dam = parseKm(value.replace(/,$/, ''));
    if (dam === null) return setError(true);
    onSubmit(dam);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === ',' || e.key === '.') press(',');
      else if (e.key === 'Backspace') press('⌫');
      else if (e.key === 'Enter') submit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="keypad">
      <div className="keypad-display" data-error={error} aria-live="polite">
        <strong className="num">{value || '0'}</strong>
        <span>{fr.common.km}</span>
      </div>
      <p className="keypad-hint">{error ? fr.referee.invalid : (hint ?? ' ')}</p>
      <div className="keypad-keys">
        {KEYS.map((k) => (
          <button key={k} type="button" onClick={() => press(k)} disabled={locked} aria-label={k === '⌫' ? fr.common.delete : k}>{k}</button>
        ))}
      </div>
      <div className="keypad-foot">
        {onSkip && <button type="button" className="btn btn-ghost" onClick={onSkip}>{skipLabel}</button>}
        <button type="button" className="btn btn-accent btn-big" onClick={submit} disabled={locked} aria-disabled={locked || undefined}>{submitLabel ?? fr.common.confirm}</button>
      </div>
    </div>
  );
}
