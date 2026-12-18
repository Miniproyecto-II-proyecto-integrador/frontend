import { useEffect } from 'react';
import { Link } from 'react-router-dom';

export default function Ayuda() {
  useEffect(() => {
    document.title = 'Ayuda | Study Room';
  }, []);

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <div className="rounded-xl border border-[#1c2b3c] bg-[#0d1c2d] p-6 shadow-xl sm:p-8">
        <h1 className="text-2xl font-bold text-white">Ayuda</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          Orientación de uso y preguntas frecuentes sobre la plataforma.
        </p>
        <div className="mt-6 border-t border-[#1c2b3c] pt-4">
          <Link
            to="/declaracion-accesibilidad"
            className="inline-flex min-h-8 items-center py-1 text-sm font-medium text-blue-300 underline underline-offset-4 hover:text-white"
          >
            Declaración de accesibilidad (WCAG 2.2 AA)
          </Link>
        </div>
      </div>
    </section>
  );
}

