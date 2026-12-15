import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export default function NoEncontrada() {
  const { user } = useAuth();
  const destino = user ? '/panel' : '/';
  const etiqueta = user ? 'Volver al panel' : 'Volver al inicio';

  useEffect(() => {
    document.title = 'Página no encontrada | Study Room';
  }, []);

  return (
    <section className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-12">
      <div className="w-full rounded-xl border border-[#1c2b3c] bg-[#0d1c2d] p-6 text-center shadow-xl sm:p-8">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-blue-300">
          Error 404
        </p>
        <h1 className="mt-2 text-2xl font-bold text-white">
          Página no encontrada
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          La dirección que buscas no existe o fue movida.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            to={destino}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1d4ed8]"
          >
            {etiqueta}
          </Link>
          {user && (
            <Link
              to="/"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#26384b] bg-[#162536] px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-[#1e293b] hover:text-white"
            >
              Ir al inicio
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

