/** Message de retour après un enregistrement, lu depuis l'adresse (?ok=… ou ?err=…). */
export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (err) return <p className="flash" data-tone="err" role="alert">{err}</p>;
  if (ok) return <p className="flash" data-tone="ok" role="status">{ok}</p>;
  return null;
}

export type FlashParams = Promise<{ ok?: string; err?: string }>;
