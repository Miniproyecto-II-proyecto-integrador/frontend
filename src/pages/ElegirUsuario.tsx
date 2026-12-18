import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { destinoAutenticado } from '../auth/navigation';
import { ApiError, createProfile } from '../auth/users';
import Button from '../components/Button';
import Spinner from '../components/Spinner';
import StatusMessage from '../components/StatusMessage';
import TextField from '../components/TextField';

export default function ElegirUsuario() {
  const { user, loading: checking, setProfileSummary } = useAuth();
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const requested = (location.state as { from?: unknown } | null)?.from;
  const destination = destinoAutenticado(requested);
  useEffect(() => { document.title = 'Elegir nombre de usuario | Study Room'; }, []);
  useEffect(() => {
    if (!success || checking || !user) return;
    const timer = window.setTimeout(() => navigate(destination, { replace: true }), 800);
    return () => window.clearTimeout(timer);
  }, [success, checking, user, destination, navigate]);
  if (checking) return <div role="status" className="p-8"><Spinner /> Verificando tu sesión…</div>;
  if (!user) return <Navigate to="/ingreso" replace state={{ from: requested }} />;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!username.trim()) { setError('Escribe un nombre de usuario.'); fieldRef.current?.focus(); return; }
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username.trim())) { setError('Usa de 3 a 20 caracteres: letras, números o guion bajo (_), sin espacios.'); fieldRef.current?.focus(); return; }
    setLoading(true); setError('');
    try {
      const profile = await createProfile({ username: username.trim() });
      setProfileSummary(profile);
      setSuccess(true);
    }
    catch (err) { setError(err instanceof ApiError ? err.detail.campos?.username ?? err.message : 'No se pudo guardar tu nombre de usuario. Inténtalo de nuevo.'); fieldRef.current?.focus(); }
    finally { setLoading(false); }
  }
  return (
    <section className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-8 font-['Inter',system-ui,sans-serif] sm:py-12">
      <div className="w-full space-y-6 rounded-2xl border border-[#1c2b3c] bg-[#0d1c2d] p-6 shadow-xl sm:p-9">
        <p className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-200">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-blue-400" />
          Paso obligatorio tras autenticación con Google
        </p>
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Elige tu nombre de usuario</h1>
          <p className="mt-2 text-sm leading-6 text-slate-300">Antes de continuar, necesitamos que elijas cómo aparecerás en Study Room.</p>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-[#1c2b3c] bg-[#051424] p-3.5">
          {user.photoURL && <img src={user.photoURL} alt="" className="size-12 shrink-0 rounded-full border border-[#26384b]" />}
          <div className="min-w-0">
            <p className="truncate font-medium text-white">{user.displayName}</p>
            <p className="break-all text-sm text-slate-300">{user.email}</p>
          </div>
        </div>
        <div role="status" aria-live="polite" aria-atomic="true">
          {success && <StatusMessage type="success" live={false}>Tu nombre de usuario se guardó correctamente.</StatusMessage>}
        </div>
        <form onSubmit={submit} noValidate aria-label="Elegir nombre de usuario" className="space-y-5">
          <TextField
            ref={fieldRef}
            className="!rounded-xl"
            label="Nombre de usuario"
            autoComplete="username"
            placeholder="tu_usuario"
            maxLength={20}
            helpText="De 3 a 20 letras, números o guion bajo (_), sin espacios."
            value={username}
            onChange={(event) => { setUsername(event.target.value); setError(''); }}
            error={error}
            disabled={loading || success}
          />
          <Button type="submit" aria-busy={loading} className="w-full !rounded-xl !py-3" disabled={loading || success}>
            {loading && <Spinner />}
            {loading ? 'Guardando…' : 'Continuar'}
          </Button>
        </form>
      </div>
    </section>
  );
}
