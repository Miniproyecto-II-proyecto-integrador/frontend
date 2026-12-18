import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useMatch } from 'react-router-dom';
import Spinner from '../components/Spinner';
import { useAuth } from './AuthContext';
import { destinoAutenticado, rutaCompletarPerfil } from './navigation';

export function VerificarSesion({ error = false }: { error?: boolean }) {
  const { retryProfile } = useAuth();
  if (!error) {
    return <div role="status" className="flex items-center justify-center gap-3 p-12"><Spinner /> Verificando tu sesión…</div>;
  }
  return <div className="p-8"><p role="alert">No pudimos verificar tu perfil.</p><button type="button" className="mt-3 inline-flex min-h-10 items-center rounded-md px-3 py-2 text-blue-300 underline hover:text-white focus-visible:outline-2" onClick={retryProfile}>Reintentar</button></div>;
}

export default function PrivateRoute() {
  const { user, loading, signingOut, profileStatus } = useAuth();
  const location = useLocation();
  const from = location.pathname + location.search + location.hash;
  if (loading || (user && profileStatus === 'loading') || (!user && signingOut)) return <VerificarSesion />;
  if (!user) return <Navigate to="/ingreso" replace state={{ from }} />;
  if (profileStatus === 'error') return <VerificarSesion error />;
  if (profileStatus === 'missing') return <Navigate to={rutaCompletarPerfil(user)} replace state={{ from }} />;
  return <Outlet />;
}

export function PublicRoute() {
  const { user, loading, signingOut, finishSignOut, profileStatus } = useAuth();
  const { state } = useLocation();
  const ingreso = useMatch('/ingreso');
  const { from, deletedUid } = (state as { from?: unknown; deletedUid?: string } | null) ?? {};
  // La redirección del guard privado cede hasta que se monta el destino del cierre explícito.
  useEffect(() => {
    if (signingOut && !user) finishSignOut();
  }, [signingOut, user, finishSignOut]);
  if (loading) return <VerificarSesion />;
  if (!user || (ingreso && deletedUid === user.uid)) return <Outlet />;
  if (profileStatus === 'loading') return <VerificarSesion />;
  if (profileStatus === 'error') return <VerificarSesion error />;
  if (profileStatus === 'complete') return <Navigate to={destinoAutenticado(ingreso ? from : undefined)} replace />;
  if (ingreso) return <Navigate to={rutaCompletarPerfil(user)} replace state={{ from }} />;
  return <Outlet />;
}
