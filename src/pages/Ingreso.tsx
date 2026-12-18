import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import { Link, useLocation } from 'react-router-dom';
import { auth, googleProvider } from '../auth/firebase';
import Button from '../components/Button';
import Spinner from '../components/Spinner';
import StatusMessage from '../components/StatusMessage';
import TextField from '../components/TextField';
import GoogleIcon from '../components/GoogleIcon';

export default function Ingreso() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState<'manual' | 'google' | null>(null);
  const [success, setSuccess] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const location = useLocation();
  const locationState = location.state as
    | { from?: string; cuentaEliminada?: boolean; errorCierreSesion?: boolean }
    | null;
  const requested = locationState?.from;
  useEffect(() => { document.title = 'Iniciar sesión | Study Room'; }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading || success) return;
    const nextErrors = { email: email.trim() ? undefined : 'Escribe tu correo electrónico.', password: password ? undefined : 'Escribe tu contraseña.' };
    setErrors(nextErrors); setMessage('');
    if (nextErrors.email || nextErrors.password) { (nextErrors.email ? emailRef : passwordRef).current?.focus(); return; }
    if (!auth) { setMessage('El inicio de sesión no está configurado. Inténtalo más tarde.'); return; }
    setLoading('manual');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setSuccess(true);
    } catch (error) {
      const code = (error as { code?: string }).code;
      setMessage(['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(code ?? '') ? 'Correo o contraseña incorrectos' : 'No se pudo iniciar sesión. Inténtalo de nuevo.');
    } finally { setLoading(null); }
  }

  async function google() {
    setMessage('');
    if (!auth) { setMessage('El inicio de sesión no está configurado. Inténtalo más tarde.'); return; }
    setLoading('google');
    try {
      await signInWithPopup(auth, googleProvider);
      setSuccess(true);
    } catch { setMessage('No se pudo completar el ingreso con Google. Inténtalo de nuevo.'); }
    finally { setLoading(null); }
  }

  return (
    <section className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-8 sm:py-12">
      <div className="w-full rounded-2xl border border-[#1c2b3c] bg-[#0d1c2d] p-6 shadow-xl sm:p-9">
        <Link to="/" className="inline-flex min-h-8 items-center py-1 text-sm text-blue-300 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">← Volver al inicio</Link>
        <p className="mt-7 text-xs font-semibold uppercase tracking-widest text-blue-300">Acceso para estudiantes</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">Ingreso a Study Room</h1>
        <p className="mt-2 text-sm text-slate-300">Bienvenido de nuevo. Ingresa a tus salas de estudio.</p>
        {requested && <p className="mt-4 text-sm text-slate-300">Inicia sesión para continuar.</p>}
        <div className="mt-7 space-y-5">
          {locationState?.cuentaEliminada && <StatusMessage type="success">Tu cuenta se eliminó con éxito.</StatusMessage>}
          {locationState?.errorCierreSesion && <StatusMessage type="error">La cuenta se eliminó, pero no se pudo cerrar la sesión anterior.</StatusMessage>}
          <div id="ingreso-error" role="alert" aria-live="assertive" aria-atomic="true">
            {message && <StatusMessage type="error" live={false}>{message}</StatusMessage>}
          </div>
          <div role="status" aria-live="polite" aria-atomic="true">
            {success && <StatusMessage type="success" live={false}>Sesión iniciada correctamente.</StatusMessage>}
          </div>
          <Button variant="secondary" className="w-full !rounded-xl !py-3" onClick={google} disabled={Boolean(loading) || success}>{loading === 'google' ? <><Spinner /> Conectando con Google…</> : <><GoogleIcon /> Continuar con Google</>}</Button>
          <div className="flex items-center gap-3 text-xs text-slate-300"><span aria-hidden="true" className="h-px flex-1 bg-slate-700" />o con tu correo de estudio<span aria-hidden="true" className="h-px flex-1 bg-slate-700" /></div>
          <form onSubmit={submit} noValidate aria-label="Inicio de sesión" className="space-y-5">
            <TextField ref={emailRef} className="!rounded-xl" label="Correo electrónico" type="email" autoComplete="email" placeholder="estudiante@universidad.edu" aria-describedby={message ? 'ingreso-error' : undefined} value={email} onChange={(e) => { setEmail(e.target.value); setErrors((old) => ({ ...old, email: undefined })); }} error={errors.email} readOnly={Boolean(loading) || success} disabled={success} />
            <TextField ref={passwordRef} className="!rounded-xl" label="Contraseña" type="password" autoComplete="current-password" placeholder="Escribe tu contraseña" aria-describedby={message ? 'ingreso-error' : undefined} value={password} onChange={(e) => { setPassword(e.target.value); setErrors((old) => ({ ...old, password: undefined })); }} error={errors.password} announceError={!errors.email} readOnly={Boolean(loading) || success} disabled={success} />
            <Button type="submit" aria-busy={loading === 'manual'} aria-disabled={Boolean(loading) || success || undefined} className={`w-full !rounded-xl !py-3 ${loading ? 'cursor-not-allowed opacity-60' : ''}`} disabled={success}>{loading === 'manual' && <Spinner />}{loading === 'manual' ? 'Iniciando sesión…' : 'Iniciar sesión'}</Button>
          </form>
          <p className="pt-5 text-center text-sm text-slate-300">¿No tienes cuenta? <Link className="text-blue-300 underline focus-visible:outline-2 focus-visible:outline-offset-2" to="/registro" state={{ from: requested }}>Registrarse</Link></p>
        </div>
      </div>
    </section>
  );
}
