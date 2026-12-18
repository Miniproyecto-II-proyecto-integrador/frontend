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
            className="inline-flex min-h-8 items-center gap-1 py-1 text-sm font-medium text-blue-300 underline-offset-4 hover:text-white hover:underline"
          >
            ← {etiquetaRegreso}
          </Link>
        </div>

        <header className="border-b border-[#1c2b3c] pb-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
            ACCESIBILIDAD WEB
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Declaración de accesibilidad
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            En Study Room trabajamos para que cualquier estudiante pueda crear
            salas, estudiar en equipo y colaborar sin barreras. La plataforma
            toma como referencia las Pautas de Accesibilidad para el Contenido
            Web <strong className="text-white">WCAG 2.2 Nivel AA</strong>.
          </p>
        </header>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-slate-300">
          <section aria-labelledby="alcance-accesibilidad" className="space-y-2">
            <h2
              id="alcance-accesibilidad"
              className="text-lg font-semibold text-white"
            >
              Alcance de la plataforma
            </h2>
            <p>
              Esta declaración cubre la aplicación web de Study Room y sus
              experiencias principales de estudio colaborativo:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong className="text-white">Cuenta y salas de estudio:</strong>{" "}
                registro, inicio de sesión, edición de perfil, creación y
                administración de salas e ingreso mediante ID de invitación.
              </li>
              <li>
                <strong className="text-white">
                  Chat en tiempo real e historial:
                </strong>{" "}
                envío y lectura de mensajes instantáneos, consulta de mensajes
                anteriores y recuperación automática tras cortes de conexión.
              </li>
              <li>
                <strong className="text-white">Audio y video:</strong>{" "}
                control independiente de cámara y micrófono con estados visibles
                y accesibles para todos los participantes.
              </li>
              <li>
                <strong className="text-white">Compartir pantalla:</strong>{" "}
                inicio, visualización y detención de presentaciones con avisos
                claros para quien presenta y para el resto de la sala.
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
                acceso completo a formularios, menús, salas, chat y controles
                multimedia sin necesidad de ratón, enlace «Saltar al contenido»
                visible al recibir foco, indicador de foco de alto contraste y
                diálogos con cierre mediante{" "}
                <kbd className="rounded border border-[#26384b] bg-[#051424] px-1.5 py-0.5 font-mono text-xs text-slate-200">
                  Escape
                </kbd>{" "}
                y retorno de foco al elemento de origen.
              </li>
              <li>
                <strong className="text-white">
                  Compatibilidad con lectores de pantalla (NVDA y VoiceOver):
                </strong>{" "}
                idioma declarado en español (<code className="font-mono text-xs text-blue-200">lang="es"</code>),
                títulos descriptivos por página, estructura semántica de
                encabezados y regiones, controles de audio/video con nombre y
                estado accesible, y anuncios automáticos para mensajes nuevos,
                entradas o salidas de participantes, cambios de micrófono o
                cámara y estado de presentaciones sin desplazar el foco.
              </li>
              <li>
                <strong className="text-white">
                  Contraste, legibilidad y formularios:
                </strong>{" "}
                paleta oscura diseñada para lectura prolongada con contraste AA,
                etiquetas vinculadas a cada campo, mensajes de error claros y
                formularios compatibles con gestores de contraseñas.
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
              Study Room está optimizado para navegadores web modernos
              actualizados (Chrome, Edge y Firefox) en combinación con lectores
              de pantalla como <strong className="text-white">NVDA</strong> en
              Windows y <strong className="text-white">VoiceOver</strong> en
              macOS. La opción de compartir pantalla depende del soporte de
              captura de pantalla del navegador; en dispositivos o navegadores
              no compatibles, el botón permanece deshabilitado con una
              explicación clara mientras el audio, la cámara y el chat siguen
              funcionando con normalidad.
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
              Si detectas alguna barrera de accesibilidad o tienes dificultades
              para utilizar Study Room con teclado o lector de pantalla, puedes
              reportar la incidencia al equipo de soporte de Study Room a través
              de nuestros canales oficiales de soporte o el repositorio del
              proyecto, indicando la sección donde ocurrió, el navegador y la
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
