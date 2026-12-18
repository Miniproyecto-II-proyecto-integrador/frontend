import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { createUserWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { auth, googleProvider } from '../auth/firebase';
import { useAuth } from '../auth/AuthContext';
import { destinoAutenticado, rutaCompletarPerfil } from '../auth/navigation';
import { VerificarSesion } from '../auth/PrivateRoute';
import { ApiError, checkUsername, createProfile } from '../auth/users';
import Button from '../components/Button';
import Spinner from '../components/Spinner';
import StatusMessage from '../components/StatusMessage';
import TextField from '../components/TextField';
import GoogleIcon from '../components/GoogleIcon';
import Avatar from '../components/Avatar';
import { avatarOptions } from '../components/avatarOptions';

type Fields = { nombres: string; apellidos: string; username: string; avatar: string; correo: string; contrasena: string };
const initial: Fields = { nombres: '', apellidos: '', username: '', avatar: 'avatar-1', correo: '', contrasena: '' };
export default function Registro() {
  const { user, loading: checking, profileStatus, setProfileSummary, retryProfile } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: unknown } | null)?.from;
  const destination = destinoAutenticado(from);
  const [form, setForm] = useState<Fields>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  const [general, setGeneral] = useState('');
  const [createdAccount, setCreatedAccount] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();
  const pendingProfile = createdAccount || Boolean(user && profileStatus === 'missing');
  const correo = pendingProfile && !createdAccount ? user?.email ?? '' : form.correo;
  useEffect(() => { document.title = 'Registro | Study Room'; }, []);
  useEffect(() => {
    if (!success || checking || !user) return;
    const timer = window.setTimeout(() => navigate(destination, { replace: true }), 800);
    return () => window.clearTimeout(timer);
  }, [success, checking, user, destination, navigate]);

  // Crear la cuenta de correo activa Firebase antes de que termine el guardado del perfil.
  const checkingProfile = user && !loading && !createdAccount && !success;
  if (checking || (checkingProfile && profileStatus === 'loading')) return <VerificarSesion />;
  if (checkingProfile && profileStatus === 'error') return <VerificarSesion error />;
  if (user && profileStatus === 'complete' && !success && !loading) return <Navigate to={destination} replace />;
  if (user && profileStatus === 'missing' && !loading && rutaCompletarPerfil(user) === '/nombre-de-usuario') {
    return <Navigate to="/nombre-de-usuario" replace state={{ from }} />;
  }

  function change(field: keyof Fields, value: string) { setForm((old) => ({ ...old, [field]: value })); setErrors((old) => ({ ...old, [field]: undefined })); }
  async function google() {
    if (!auth) { setGeneral('El ingreso con Google no está configurado.'); return; }
    setLoading(true); setGeneral('');
    try { await signInWithPopup(auth, googleProvider); }
    catch { setGeneral('No se pudo completar el ingreso con Google. Inténtalo de nuevo.'); }
    finally { setLoading(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!form.nombres.trim()) next.nombres = 'Escribe tus nombres.';
    else if (form.nombres.trim().length > 60) next.nombres = 'Usa hasta 60 caracteres.';
    if (!form.apellidos.trim()) next.apellidos = 'Escribe tus apellidos.';
    else if (form.apellidos.trim().length > 60) next.apellidos = 'Usa hasta 60 caracteres.';
    if (!/^[A-Za-z0-9_]{3,20}$/.test(form.username.trim())) next.username = 'Usa de 3 a 20 caracteres: letras, números o guion bajo (_), sin espacios.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) next.correo = 'Escribe un correo válido.';
    if (!pendingProfile && form.contrasena.length < 6) next.contrasena = 'Usa al menos 6 caracteres.';
    setErrors(next); setGeneral('');
    const first = Object.keys(next)[0];
    if (first) { document.getElementById(`registro-${first}`)?.focus(); return; }
    if (!auth) { setGeneral('El registro no está configurado. Inténtalo más tarde.'); return; }
    setLoading(true);
    try {
      const availability = await checkUsername(form.username);
      if (!availability.disponible) { setErrors({ username: 'Ese nombre de usuario ya está en uso. Prueba con otro.' }); document.getElementById('registro-username')?.focus(); return; }
      if (!pendingProfile) { await createUserWithEmailAndPassword(auth, correo.trim(), form.contrasena); setCreatedAccount(true); }
      else if (!auth.currentUser || auth.currentUser.email?.toLowerCase() !== correo.trim().toLowerCase()) throw new Error('La sesión cambió. Inicia sesión de nuevo para completar el perfil.');
      const profile = await createProfile({ nombres: form.nombres.trim(), apellidos: form.apellidos.trim(), username: form.username.trim(), avatar: form.avatar });
      setProfileSummary(profile);
      setSuccess(true);
    } catch (error) {
      if (error instanceof ApiError && error.detail.codigo === 'PERFIL_YA_EXISTE') { retryProfile(); setSuccess(true); }
      else if (error instanceof ApiError && error.detail.campos) { setErrors(error.detail.campos); const key = Object.keys(error.detail.campos)[0]; window.setTimeout(() => document.getElementById(`registro-${key}`)?.focus(), 0); }
      else if ((error as { code?: string }).code === 'auth/email-already-in-use') { setErrors({ correo: 'Este correo ya está registrado. Puedes iniciar sesión.' }); window.setTimeout(() => document.getElementById('registro-correo')?.focus(), 0); }
      else setGeneral(error instanceof Error ? error.message : 'No pudimos crear tu cuenta. Inténtalo de nuevo.');
    } finally { setLoading(false); }
  }
  const primerError = (['nombres', 'apellidos', 'username', 'correo', 'contrasena'] as const).find((campo) => Boolean(errors[campo]));
  return <section className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-12"><div className="rounded-2xl border border-[#1c2b3c] bg-[#0d1c2d] p-6 shadow-xl sm:p-10">
    <Link to="/" className="inline-flex min-h-8 items-center py-1 text-sm text-blue-300 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">← Volver al inicio</Link>
    <h1 className="mt-7 text-3xl font-bold tracking-tight text-white">Crear tu cuenta</h1><p className="mt-2 text-sm leading-6 text-slate-300">Únete a Study Room y colabora en tiempo real en salas de estudio y proyectos en equipo.</p>
    <div className="mt-6 space-y-5"><div role="alert" aria-live="assertive" aria-atomic="true">{general && <StatusMessage type="error" live={false}>{general}</StatusMessage>}</div><div role="status" aria-live="polite" aria-atomic="true">{success && <StatusMessage type="success" live={false}>Tu cuenta se creó correctamente.</StatusMessage>}</div>
    {!pendingProfile && <><Button variant="secondary" className="w-full !rounded-xl !py-3" onClick={google} disabled={loading || success}><GoogleIcon /> {loading ? 'Conectando…' : 'Continuar con Google'}</Button><div className="flex items-center gap-3 text-xs text-slate-300"><span aria-hidden="true" className="h-px flex-1 bg-slate-700" />o regístrate con tu correo<span aria-hidden="true" className="h-px flex-1 bg-slate-700" /></div></>}
    <form onSubmit={submit} noValidate aria-label="Crear cuenta" className="space-y-4"><div className="grid gap-4 sm:grid-cols-2">{(['nombres', 'apellidos'] as const).map((key) => <TextField key={key} id={`registro-${key}`} className="!rounded-xl" label={key === 'nombres' ? 'Nombres' : 'Apellidos'} placeholder={key === 'nombres' ? 'Ej. Mateo' : 'Ej. Salazar'} value={form[key]} onChange={(event) => change(key, event.target.value)} error={errors[key]} announceError={primerError === key} disabled={loading || success} />)}</div>
    <div className="grid gap-4 sm:grid-cols-[11rem_1fr]"><fieldset disabled={loading || success}><legend className="mb-2 text-sm font-medium text-slate-300">Elige un avatar</legend><div className="flex flex-wrap gap-2">{avatarOptions.map((avatar) => <label key={avatar.id} className={`flex size-12 cursor-pointer items-center justify-center rounded-full border-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-300 ${form.avatar === avatar.id ? 'border-blue-300' : 'border-transparent'}`}><input className="sr-only" aria-label={`Avatar: ${avatar.label}`} type="radio" name="avatar" value={avatar.id} checked={form.avatar === avatar.id} onChange={() => change('avatar', avatar.id)} /><Avatar value={avatar.id} className="size-10" /></label>)}</div></fieldset><TextField id="registro-username" className="!rounded-xl" label="Nombre de usuario" placeholder="mateo_dev" helpText="De 3 a 20 letras, números o guion bajo (_), sin espacios." value={form.username} onChange={(event) => change('username', event.target.value)} error={errors.username} announceError={primerError === 'username'} disabled={loading || success} /></div>
    <TextField id="registro-correo" className="!rounded-xl" label="Correo electrónico institucional o personal" type="email" autoComplete="email" placeholder="mateo.salazar@universidad.edu" value={correo} onChange={(event) => change('correo', event.target.value)} error={errors.correo} announceError={primerError === 'correo'} disabled={loading || success || pendingProfile} />
    <TextField id="registro-contrasena" className="!rounded-xl" label="Contraseña" type="password" autoComplete="new-password" placeholder="Escribe tu contraseña" helpText="Tu contraseña debe tener al menos 6 caracteres." value={form.contrasena} onChange={(event) => change('contrasena', event.target.value)} error={errors.contrasena} announceError={primerError === 'contrasena'} disabled={loading || success || pendingProfile} />
    <Button type="submit" aria-busy={loading} className="w-full !rounded-xl !py-3" disabled={loading || success}>{loading && <Spinner />}{loading ? 'Creando tu cuenta…' : pendingProfile ? 'Reintentar' : 'Registrarse en Study Room'}</Button><p className="pt-3 text-center text-sm text-slate-300">¿Ya tienes cuenta? <Link to="/ingreso" state={{ from }} className="text-blue-300 underline focus-visible:outline-2 focus-visible:outline-offset-2">Iniciar sesión</Link></p></form></div></div></section>;
}
