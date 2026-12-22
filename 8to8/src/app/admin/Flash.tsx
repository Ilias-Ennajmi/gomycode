import { FlashClean } from './FlashClean';

/** Message de retour après un enregistrement, lu depuis l'adresse (?ok=… ou ?err=…). */
export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (err) return <p className="flash" data-tone="err" role="alert">{err}<FlashClean /></p>;
  if (ok) return <p className="flash" data-tone="ok" role="status">{ok}<FlashClean /></p>;
  return null;
}

export type FlashParams = Promise<{ ok?: string; err?: string }>;
