'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useFormStatus } from 'react-dom';

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Pas d'accès au presse-papiers (page non sécurisée, navigateur ancien) : on passe par une zone de texte.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

export function CopyButton({ text, label, done, className = 'b b-line' }: { text: string; label: string; done: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        if (await writeClipboard(text)) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }
      }}
    >
      <span aria-live="polite">{copied ? `✓ ${done}` : label}</span>
    </button>
  );
}

/** Un secret masqué par défaut : on l'affiche d'un geste, on le copie sans même l'afficher. */
export function Secret({ value, show, hide, copy, copied }: { value: string; show: string; hide: string; copy: string; copied: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="hub-secret">
      <code className="num">{shown ? value : '•'.repeat(Math.min(Math.max(value.length, 6), 14))}</code>
      <button type="button" className="b b-line" onClick={() => setShown((s) => !s)}>{shown ? hide : show}</button>
      <CopyButton text={value} label={copy} done={copied} />
    </div>
  );
}

/** Un QR code qu'on déplie au besoin, pour ne pas charger toute la page d'images. */
export function QrToggle({ src, label, hide, alt }: { src: string; label: string; hide: string; alt: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="b b-line" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? hide : label}</button>
      {open && <div className="hub-qr-box"><img className="hub-qr" src={src} alt={alt} width={200} height={200} /></div>}
    </>
  );
}

export function RefreshButton({ label }: { label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="b b-line" disabled={pending} onClick={() => start(() => router.refresh())}>
      {pending ? '…' : `↻ ${label}`}
    </button>
  );
}

/** Bouton d'envoi d'un formulaire qui demande confirmation avant, et ne part qu'une fois. */
export function ConfirmSubmit({ label, question, className = 'b b-text' }: { label: string; question: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending} aria-busy={pending} onClick={(e) => { if (!window.confirm(question)) e.preventDefault(); }}>
      {pending ? '…' : label}
    </button>
  );
}

/** Bouton d'envoi qui se grise pendant l'enregistrement : un double clic ne crée pas deux fois la même chose. */
export function SubmitButton({ children, className = 'b b-primary', name, value }: { children: React.ReactNode; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending} aria-busy={pending} name={name} value={value}>
      {pending ? '…' : children}
    </button>
  );
}
