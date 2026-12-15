import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

export default function DeclaracionAccesibilidad() {
  const { user } = useAuth();
  const destinoRegreso = user ? "/panel" : "/";
  const etiquetaRegreso = user ? "Volver al panel" : "Volver al inicio";

  useEffect(() => {
    document.title = "Declaración de accesibilidad | Study Room";
  }, []);

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <div className="rounded-xl border border-[#1c2b3c] bg-[#0d1c2d] p-6 shadow-xl sm:p-8">
        <div className="mb-6">
          <Link
            to={destinoRegreso}
            className="inline-flex items-center gap-1 text-sm font-medium text-blue-300 underline-offset-4 hover:text-white hover:underline"
          >
            ← {etiquetaRegreso}
          </Link>
        </div>

        <header className="border-b border-[#1c2b3c] pb-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
            Compromiso de accesibilidad · US-15
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Declaración de accesibilidad
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Study Room busca garantizar el acceso equitativo a sus funcionalidades
            de estudio colaborativo en tiempo real, tomando como referencia las
            Pautas de Accesibilidad para el Contenido Web{" "}
            <strong className="text-white">WCAG 2.2 Nivel AA</strong>.
          </p>
        </header>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-slate-300">
          <section aria-labelledby="alcance-accesibilidad" className="space-y-2">
            <h2
              id="alcance-accesibilidad"
              className="text-lg font-semibold text-white"
            >
              Alcance cubierto (T1–T4)
            </h2>
            <p>
              Esta declaración aplica a la aplicación web publicada de Study Room y
              sus cuatro flujos principales:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong className="text-white">T1 — Identidad y salas:</strong>{" "}
                registro, inicio de sesión, gestión de perfil, creación, edición,
                eliminación e ingreso a salas por ID.
              </li>
              <li>
                <strong className="text-white">
                  T2 — Chat en tiempo real e historial:
                </strong>{" "}
                envío y lectura de mensajes instantáneos, consulta paginada del
                historial y recuperación tras desconexiones.
              </li>
              <li>
                <strong className="text-white">T3 — Interacción de audio y video:</strong>{" "}
                activación y apagado independiente de cámara y micrófono, estados
                visibles y accesibles para participantes locales y remotos.
              </li>
              <li>
                <strong className="text-white">T4 — Compartir pantalla:</strong>{" "}
                inicio, visualización y detención de presentaciones con anuncio de
                estado para toda la sala.
              </li>
            </ul>
          </section>

          <section aria-labelledby="medidas-accesibilidad" className="space-y-2">
            <h2
              id="medidas-accesibilidad"
              className="text-lg font-semibold text-white"
            >
              Medidas de accesibilidad implementadas
            </h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong className="text-white">Navegación por teclado:</strong>{" "}
                acceso completo a los controles de T1–T4 con teclado, enlace
                «Saltar al contenido» visible al recibir foco, indicador de foco
                visible de alto contraste y diálogos modales con cierre mediante{" "}
                <kbd className="rounded border border-[#26384b] bg-[#051424] px-1.5 py-0.5 font-mono text-xs text-slate-200">
                  Escape
                </kbd>{" "}
                y retorno de foco al control de origen.
              </li>
              <li>
                <strong className="text-white">
                  Soporte para lectores de pantalla:
                </strong>{" "}
                idioma declarado en español (<code className="font-mono text-xs text-blue-200">lang="es"</code>),
                títulos únicos por vista, regiones semánticas, controles multimedia
                con nombre y estado accesible (<code className="font-mono text-xs text-blue-200">aria-pressed</code>,{" "}
                <code className="font-mono text-xs text-blue-200">aria-expanded</code>),
                y anuncios mediante regiones vivas (<code className="font-mono text-xs text-blue-200">aria-live</code>)
                para mensajes nuevos del chat, entradas/salidas, cambios de cámara o
                micrófono y estado de pantalla compartida sin mover el foco.
              </li>
              <li>
                <strong className="text-white">
                  Legibilidad y formularios accesibles:
                </strong>{" "}
                contraste de texto adecuado sobre fondos oscuros, etiquetas
                asociadas explícitamente a cada campo, mensajes de error claros
                anunciados automáticamente y autenticación compatible con
                gestores de contraseñas.
              </li>
            </ul>
          </section>

          <section aria-labelledby="compatibilidad-accesibilidad" className="space-y-2">
            <h2
              id="compatibilidad-accesibilidad"
              className="text-lg font-semibold text-white"
            >
              Compatibilidad y consideraciones técnicas
            </h2>
            <p>
              Study Room está diseñado para funcionar con navegadores web modernos
              actualizados (Chrome, Edge, Firefox) junto con lectores de pantalla
              como <strong className="text-white">NVDA</strong> (Windows) y{" "}
              <strong className="text-white">VoiceOver</strong> (macOS). La
              compartición de pantalla (T4) depende del soporte de{" "}
              <code className="font-mono text-xs text-blue-200">getDisplayMedia</code>{" "}
              en el navegador del usuario; cuando no está disponible, la interfaz
              deshabilita el control con una explicación clara y mantiene activos
              audio, cámara y chat.
            </p>
          </section>

          <section aria-labelledby="contacto-accesibilidad" className="space-y-2">
            <h2
              id="contacto-accesibilidad"
              className="text-lg font-semibold text-white"
            >
              Reporte de incidencias y contacto
            </h2>
            <p>
              Si encuentras una barrera de accesibilidad o tienes dificultades para
              usar alguna función de Study Room con teclado o lector de pantalla,
              puedes reportarla al equipo de desarrollo del proyecto{" "}
              <strong className="text-white">
                Study Room (MiniProyecto II · Ingeniería de Software, Universidad
                del Valle)
              </strong>{" "}
              a través del repositorio oficial del proyecto en GitHub o los canales
              académicos del equipo, indicando la pantalla, el navegador y la
              tecnología de apoyo utilizada.
            </p>
            <div className="pt-2">
              <Link
                to="/ayuda"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#26384b] bg-[#051424] px-4 py-2 text-sm font-medium text-blue-300 transition-colors hover:bg-[#162536] hover:text-white"
              >
                Ir a la sección de Ayuda
              </Link>
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
