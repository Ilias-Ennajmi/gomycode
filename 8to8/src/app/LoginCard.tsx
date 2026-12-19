import { fr } from '@/core/fr';
import './login.css';

export function LoginCard({ title, label, pin, action, err, value, next }: {
  title: string; label: string; pin?: boolean; action: (f: FormData) => Promise<void>; err?: string; value?: string; next?: string;
}) {
  const message = err === 'rate' ? fr.login.rate : err === 'bad' ? fr.login.bad : null;
  return (
    <main className="login">
      <form className="login-card" action={action}>
        {next && <input type="hidden" name="next" value={next} />}
        <div className="login-brand">
          <img src="/brand/asics-white.png" alt="ASICS" />
          <span className="login-title">{fr.title}</span>
          <img src="/brand/planet-sport-white.png" alt="Planet Sport" />
        </div>
        <h1>{title}</h1>
        <label>
          {label}
          <input
            name="secret" type={pin ? 'text' : 'password'} required autoFocus defaultValue={value}
            inputMode={pin ? 'numeric' : undefined} pattern={pin ? '[0-9]*' : undefined}
            autoComplete={pin ? 'one-time-code' : 'current-password'}
          />
        </label>
        {message && <p className="login-err" role="alert">{message}</p>}
        <button>{fr.login.submit}</button>
      </form>
    </main>
  );
}
