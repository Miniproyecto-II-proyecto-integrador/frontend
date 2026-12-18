import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Sala } from "../types/sala";
import { IconoEntrar, IconoParticipantes, IconoVolver } from "./icons";

const formatoFecha = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium" });

export default function SalaCard({
  sala,
  onCopiar,
  onEditar,
  onEliminar,
  rol = "anfitrion",
}: {
  sala: Sala;
  onCopiar: (sala: Sala) => void;
  onEditar?: (sala: Sala) => void;
  onEliminar?: (sala: Sala) => void;
  rol?: "anfitrion" | "invitado";
}) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const botonMenuRef = useRef<HTMLButtonElement>(null);
  const headingId = `sala-${sala.id}-nombre`;
  const esInvitado = rol === "invitado";
  const mostrarMenu = !esInvitado && Boolean(onEditar || onEliminar);
  const n = sala.participantesConectados;

  useEffect(() => {
    if (!menuAbierto) return;
    const items = () =>
      Array.from(
        menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
      );
    window.requestAnimationFrame(() => items()[0]?.focus());
    function alHacerClicFuera(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuAbierto(false);
      }
    }
    function alPresionarTecla(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuAbierto(false);
        botonMenuRef.current?.focus();
        return;
      }
      if (event.key === "Tab") {
        setMenuAbierto(false);
        return;
      }
      const lista = items();
      if (!lista.length) return;
      const actual = lista.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        lista[(actual + 1) % lista.length]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        lista[(actual - 1 + lista.length) % lista.length]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        lista[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        lista[lista.length - 1]?.focus();
      }
    }
    document.addEventListener("pointerdown", alHacerClicFuera);
    document.addEventListener("keydown", alPresionarTecla);
    return () => {
      document.removeEventListener("pointerdown", alHacerClicFuera);
      document.removeEventListener("keydown", alPresionarTecla);
    };
  }, [menuAbierto]);

  return (
    <article
      aria-labelledby={headingId}
      className="flex w-full flex-col justify-between gap-5 rounded-lg border border-[#1c2b3c] bg-[#0d1c2d] p-5"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`w-fit rounded border px-2.5 py-0.5 text-xs font-medium ${
              esInvitado
                ? "border-indigo-400/30 bg-indigo-500/10 text-indigo-200"
                : "border-blue-400/30 bg-blue-500/10 text-blue-300"
            }`}
          >
            {esInvitado ? "Invitado" : "Anfitrión"}
          </span>
          {mostrarMenu && (
            <div ref={menuRef} className="relative">
              <button
                ref={botonMenuRef}
                type="button"
                aria-label={`Opciones de la sala ${sala.nombre}`}
                aria-haspopup="menu"
                aria-expanded={menuAbierto}
                onClick={() => setMenuAbierto((abierto) => !abierto)}
                className="inline-flex size-8 items-center justify-center rounded-md border border-[#1c2b3c] bg-[#051424] text-slate-300 transition-colors hover:bg-[#162536] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="size-4"
                >
                  <circle cx="5" cy="12" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="19" cy="12" r="2" />
                </svg>
              </button>
              {menuAbierto && (
                <div
                  role="menu"
                  aria-label={`Acciones de ${sala.nombre}`}
                  className="absolute right-0 top-full z-20 mt-1.5 flex w-44 flex-col gap-1 rounded-lg border border-[#26384b] bg-[#051424] p-1.5 shadow-xl"
                >
                  {onEditar && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuAbierto(false);
                        botonMenuRef.current?.focus();
                        onEditar(sala);
                      }}
                      className="flex w-full items-center gap-2 rounded-md border border-blue-500/35 bg-blue-500/15 px-3 py-2 text-left text-xs font-semibold text-blue-200 transition-colors hover:bg-blue-500/25 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="size-3.5 shrink-0"
                      >
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                      Editar sala
                    </button>
                  )}
                  {onEliminar && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuAbierto(false);
                        botonMenuRef.current?.focus();
                        onEliminar(sala);
                      }}
                      className="flex w-full items-center gap-2 rounded-md border border-red-500/35 bg-red-500/15 px-3 py-2 text-left text-xs font-semibold text-red-200 transition-colors hover:bg-red-500/25 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="size-3.5 shrink-0"
                      >
                        <path d="M3 6h18" />
                        <path d="M8 6V4h8v2" />
                        <path d="M19 6l-1 14H6L5 6" />
                        <path d="M10 11v6M14 11v6" />
                      </svg>
                      Eliminar sala
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        <div>
          <h2
            id={headingId}
            className="break-words text-base font-semibold text-white"
          >
            {sala.nombre}
          </h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
            <IconoParticipantes className="size-3.5 shrink-0" />
            <span>
              {esInvitado ? (
                `Sala activa · Visitada el ${formatoFecha.format(new Date(sala.creadaEn))}`
              ) : n === null ? (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">Sincronizando</span> participantes
                  conectados · Creada el{" "}
                  {formatoFecha.format(new Date(sala.creadaEn))}
                </>
              ) : (
                `${n} ${n === 1 ? "participante conectado" : "participantes conectados"} · Creada el ${formatoFecha.format(new Date(sala.creadaEn))}`
              )}
            </span>
          </p>
        </div>
        <div className="flex items-center justify-between gap-2 rounded border border-[#1c2b3c] bg-[#051424] px-3 py-2">
          <p className="flex min-w-0 items-center gap-2 text-xs">
            <span className="font-mono text-slate-400">ID:</span>
            <code className="select-all truncate font-mono tracking-wide text-slate-100">
              {sala.id}
            </code>
          </p>
          <button
            type="button"
            onClick={() => onCopiar(sala)}
            aria-label={`Copiar ID de la sala ${sala.nombre}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-blue-200 hover:bg-[#1c2b3c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-4"
            >
              <rect x="9" y="9" width="11" height="11" rx="2" />
              <path d="M5 15V6a2 2 0 0 1 2-2h9" />
            </svg>
            Copiar ID
          </button>
        </div>
      </div>
      <Link
        to={`/salas/${encodeURIComponent(sala.id)}`}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#2563eb] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1d4ed8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
      >
        {esInvitado ? (
          <IconoVolver className="size-4 shrink-0" />
        ) : (
          <IconoEntrar className="size-4 shrink-0" />
        )}
        <span>
          {esInvitado ? "Volver a la sala" : "Entrar a la sala"}
          <span className="sr-only">: {sala.nombre}</span>
        </span>
      </Link>
    </article>
  );
}
