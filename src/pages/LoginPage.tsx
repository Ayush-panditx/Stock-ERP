import loginVideo from '../../login page video/erp_cinematic_mobile.mp4';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { App } from '../App';
import { auth } from '../lib/auth';

const steps = {
  login: ['Welcome back', 'Sign in to your Stock ERP workspace.', 'Sign in'],
  register: ['Create account', 'Use your own email and mobile number for password recovery. Accounts share this workspace.', 'Register'],
  lookup: ['Forgot password?', 'Enter your registered email to find your account.', 'Continue'],
  choose: ['Get a code', 'Where should we send your six-digit code?', 'Continue'],
  send: ['Confirm your details', 'Enter the full contact shown below.', 'Send OTP'],
  verify: ['Enter OTP', 'Your six-digit code expires in 5 minutes.', 'Verify OTP'],
  reset: ['New password', 'Enter your new password twice.', 'Update password'],
};
type Step = keyof typeof steps;
const field = 'mt-2 mb-5 block h-12 w-full rounded-xl border border-white/60 bg-black/15 placeholder:text-white/70 px-4 font-normal focus:ring-2 focus:ring-[#dcf2bd]';

function LoginVideo() {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const clip = video.current!;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    function syncPlayback() {
      if (motion.matches) clip.pause();
      else void clip.play().catch(() => {});
    }
    syncPlayback();
    motion.addEventListener('change', syncPlayback);
    return () => motion.removeEventListener('change', syncPlayback);
  }, []);

  return (
    <aside className="absolute inset-0 overflow-hidden bg-[var(--login-green)] text-white md:bg-[radial-gradient(ellipse_at_75%_20%,#365c4b,transparent_65%)]">
      <video ref={video} src={loginVideo} muted loop playsInline preload="auto" aria-hidden="true"
        className="absolute inset-0 size-full object-fill md:w-[52%] md:object-cover md:mask-r-from-75% md:mask-r-to-100% blur-[1px]" />
      <div className="relative hidden h-full flex-col justify-center gap-6 px-8 md:flex md:w-[42%]">
        <div className="flex items-center gap-3 text-xl font-bold">
          <img src="/appicon-symbol.png" alt="" className="size-10 rounded-xl bg-white p-1" /> Stock ERP
        </div>
        <p className="text-[30px] font-semibold leading-tight tracking-tight">Stock, invoices and<br/>payments in one place.</p>
      </div>
    </aside>
  );
}

export function LoginPage() {
  const [entered, setEntered] = useState(false);
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState<Step>('login');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [contacts, setContacts] = useState({ email: '', phone: '' });
  const [channel, setChannel] = useState<'email' | 'phone'>('email');
  const [ticket, setTicket] = useState('');
  const login = step === 'login';

  function go(next: Step, message = '') {
    setStep(next);
    setVisible(false);
    setError('');
    setNotice(message);
    if (next === 'login') setTicket('');
  }

  function logout() {
    void auth('logout').catch(() => {});
    sessionStorage.removeItem('stock.session');
    window.history.replaceState(null, '', '#home');
    setEmail('');
    go('login');
    setEntered(false);
  }

  useEffect(() => {
    function expire() {
      sessionStorage.removeItem('stock.session');
      setEntered(false);
      go('login', 'Your session ended. Please sign in again.');
    }
    async function check() {
      const current = sessionStorage.getItem('stock.session');
      if (!current) return;
      try {
        const result = await auth('session');
        if (sessionStorage.getItem('stock.session') !== current) return;
        if (result.active) setEntered(true);
        else expire();
      } catch { /* Retry when the connection returns. */ }
    }
    void check();
    const timer = setInterval(check, 30000);
    window.addEventListener('focus', check);
    window.addEventListener('stock-expired', expire);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('stock-expired', expire);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step === 'choose') return go('send');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (step === 'reset' && data.password !== data.confirm) return setError('Passwords do not match.');
    setBusy(true);
    setError('');
    try {
      const result = await auth(step, { email, channel, ticket, ...data });
      switch (step) {
        case 'login':
          sessionStorage.setItem('stock.session', result.session);
          setEntered(true);
          break;
        case 'register': go('login', 'Account created. Sign in to continue.'); break;
        case 'lookup': setContacts(result); setChannel('email'); go('choose'); break;
        case 'send': setTicket(result.ticket); go('verify'); break;
        case 'verify': setTicket(result.ticket); go('reset'); break;
        case 'reset':
          localStorage.removeItem('stock.account.' + email.trim().toLowerCase());
          go('login', 'Password updated. Sign in with your new password.');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (entered) return <App onLogout={logout} />;

  return (
    <main className="grid min-h-dvh place-items-center bg-[var(--login-green)] text-[#19392f] md:bg-[#dae4dc] md:p-8">
      <div className="relative grid min-h-dvh w-full max-w-[900px] items-center overflow-hidden bg-[var(--login-green)] px-4 py-[16dvh] md:min-h-[610px] md:grid-cols-[42%_58%] md:rounded-[28px] md:p-0 md:shadow-[0_24px_80px_-30px_#17392d60]">
        <LoginVideo />
        <form key={step} className="relative -translate-y-4 mx-auto flex w-full min-w-0 max-w-[440px] flex-col justify-center rounded-3xl border border-white/20 bg-transparent text-white backdrop-blur-[4px] px-6 py-6 md:col-start-2 md:my-8 md:w-[calc(100%-3rem)] md:px-8 md:py-9 lg:px-10" onChange={() => setError('')} onSubmit={submit}>
          <div className="mb-4 flex items-center gap-3 text-xl font-bold md:hidden">
            <img src="/appicon-symbol.png" alt="" className="size-10 rounded-xl" /> Stock ERP
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{steps[step][0]}</h1>
          <p role="status" className="mt-2 mb-6 text-sm text-white/90">{notice || steps[step][1]}</p>
          {(login || step === 'register' || step === 'lookup') && (
            <label className="text-sm font-semibold">Email address
              <input className={field} type="email" required autoComplete="username" value={email} disabled={busy} onChange={e => setEmail(e.target.value)} />
            </label>
          )}
          {step === 'register' && <label className="text-sm font-semibold">Phone with country code
            <input className={field} name="phone" type="tel" autoComplete="tel" placeholder="+91 98765 43210" required />
          </label>}
          {step === 'choose' && (['email', 'phone'] as const).filter(option => contacts[option]).map(option => (
            <label key={option} className="mb-3 flex cursor-pointer items-center gap-3 rounded-xl border border-white/60 bg-black/15 placeholder:text-white/70 p-4 has-checked:border-white has-checked:bg-white/15">
              <input type="radio" name="method" checked={channel === option} onChange={() => setChannel(option)} className="accent-[#205440]" />
              <span className="break-all text-sm"><strong className="block">{option === 'email' ? 'Email' : 'Phone'}</strong>{contacts[option]}</span>
            </label>
          ))}
          {step === 'send' && <label className="break-all text-sm font-semibold">
            {channel === 'email' ? 'Email address' : 'Phone with country code'} &middot; {contacts[channel]}
            <input className={field} name="contact" type={channel === 'email' ? 'email' : 'tel'} autoComplete="off" required />
          </label>}
          {step === 'verify' && <label className="break-all text-sm font-semibold">Code sent to {contacts[channel]}
            <input className={field + ' text-center text-xl tracking-[0.4em]'} name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
          </label>}
          {(login || step === 'register' || step === 'reset') && <>
          <label htmlFor="password" className="text-sm font-semibold">{step === 'reset' ? 'New password' : 'Password'}</label>
          <div className="mt-2 flex items-center gap-3 rounded-xl border border-white/60 bg-black/15 placeholder:text-white/70 pl-4 focus-within:ring-2 focus-within:ring-[#dcf2bd]">
            <input id="password" name="password" type={visible ? 'text' : 'password'} required minLength={login ? undefined : 8} placeholder={login ? undefined : 'At least 8 characters'} autoComplete={login ? 'current-password' : 'new-password'} className="h-12 min-w-0 flex-1 bg-transparent outline-none" />
            <button type="button" className="grid size-12 place-items-center" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff size={18}/> : <Eye size={18}/>}
            </button>
          </div>
          </>}
          {step === 'reset' && <label className="mt-5 text-sm font-semibold">Confirm new password
            <input className={field} type="password" name="confirm" autoComplete="new-password" required />
          </label>}
          {login && <button type="button" disabled={busy} className="mt-3 self-end text-sm font-semibold hover:underline" onClick={() => go('lookup')}>Forgot password?</button>}
          {error && <p role="alert" className="mt-3 text-sm text-red-100">{error}</p>}
          <button disabled={busy} className="mt-7 flex h-13 items-center justify-center gap-3 rounded-xl bg-[#dcf2bd] font-semibold text-[#163d32] hover:bg-[#ecf9d9] disabled:opacity-60">
            {busy ? 'Please wait...' : steps[step][2]} <ArrowRight size={18}/>
          </button>
          {(step === 'send' || step === 'verify') && <button type="button" disabled={busy} className="mt-4 text-sm font-semibold hover:underline" onClick={() => go('choose')}>
            {step === 'send' ? 'Change delivery method' : 'Request another code'}
          </button>}
          <p className="mt-5 text-center text-sm text-white/90">
            {login && "Don't have an account? "}
            <button type="button" disabled={busy} className="font-semibold text-white hover:underline" onClick={() => go(login ? 'register' : 'login')}>
              {login ? 'Register' : 'Back to sign in'}
            </button>
          </p>
        </form>
      </div>
    </main>
  );
}
