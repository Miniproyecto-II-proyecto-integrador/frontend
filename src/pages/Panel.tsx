import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { io } from "socket.io-client";
import { useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getRooms } from "../auth/rooms";
import Button from "../components/Button";
import CrearSalaModal from "../components/CrearSalaModal";
import UnirseSalaModal from "../components/UnirseSalaModal";
import {
  IconoCasa,
  IconoEntrar,
  IconoGrupo,
  IconoLlave,
  IconoMas,
  IconoSala,
} from "../components/icons";
import SalaCard from "../components/SalaCard";
import Spinner from "../components/Spinner";
import type { Sala } from "../types/sala";
import type { SocketSala } from "../types/webrtc";

type Estado = "cargando" | "listo" | "error";

function Metrica({
  icono,
  valor,
  etiqueta,
}: {
  icono: ReactNode;
  valor: number;
  etiqueta: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-lg border border-[#1c2b3c] bg-[#0d1c2d] p-4">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#1c2b3c] bg-[#051424]">
        {icono}
      </div>
      <p className="flex flex-col">
        <span className="text-xl font-semibold tracking-tight text-white">
          {valor}
        </span>
        <span className="text-xs text-slate-300">{etiqueta}</span>
        <span className="text-xs text-slate-400">Aún no disponible</span>
      </p>
    </div>
  );
}

export default function Panel() {
  const location = useLocation();
  const { profileSummary, user } = useAuth();
  const username = profileSummary?.username;
  const [salas, setSalas] = useState<Sala[]>([]);
  const [estado, setEstado] = useState<Estado>("cargando");
  const [avisoPresencia, setAvisoPresencia] = useState("");
  const [intento, setIntento] = useState(0);
  const [crearAbierto, setCrearAbierto] = useState(false);
  const [unirseAbierto, setUnirseAbierto] = useState(false);
  const [aviso, setAviso] = useState("");
  const temporizador = useRef<number | undefined>(undefined);
  const state = location.state as
    | { roomDeleted?: boolean; deletedByOwner?: boolean }
    | null;
  const deletionNotice = state?.roomDeleted
    ? state.deletedByOwner
      ? "La sala se eliminó correctamente."
      : "La sala fue eliminada por su anfitrión."
    : "";

  useEffect(() => {
    document.title = "Panel | Study Room";
  }, []);
  useEffect(() => () => window.clearTimeout(temporizador.current), []);

  useEffect(() => {
    let active = true;
    getRooms()
      .then((resultado) => {
        if (active) {
          setSalas(
            resultado.map((sala) => ({
              id: sala.id,
              nombre: sala.nombre,
              creadaEn: sala.createdAt,
              participantesConectados: null,
            })),
          );
          setEstado("listo");
        }
      })
      .catch(() => {
        if (active) setEstado("error");
      });
    return () => {
      active = false;
    };
  }, [intento]);

  const roomIdsKey = salas.map((sala) => sala.id).join("\n");
  useEffect(() => {
    if (estado !== "listo" || !user || !roomIdsKey) return;

    let active = true;
    let socket: SocketSala | null = null;
    let renovandoToken = false;
    let renovoToken = false;
    const roomIds = roomIdsKey.split("\n");

    async function observarPresencia(
      authenticatedUser: NonNullable<typeof user>,
    ) {
      const realtimeUrl = import.meta.env.VITE_REALTIME_URL;
      if (!realtimeUrl) {
        setAvisoPresencia("El servicio de tiempo real no está configurado.");
        return;
      }

      const token = await authenticatedUser.getIdToken();
      if (!active) return;

      socket = io(realtimeUrl, {
        autoConnect: false,
        auth: { token },
        transports: ["websocket", "polling"],
      });
      const conexion = socket;

      conexion.on("connect", () => {
        renovoToken = false;
        setAvisoPresencia("Sincronizando participantes conectados…");
        void conexion
          .timeout(5000)
          .emitWithAck("presence:watch", { roomIds })
          .then((respuesta) => {
            if (!active) return;
            setAvisoPresencia(
              respuesta.ok
                ? ""
                : "No se pudo obtener la presencia de las salas.",
            );
          })
          .catch(() => {
            if (active) {
              setAvisoPresencia(
                "No se pudo obtener la presencia de las salas. Reintentando…",
              );
            }
          });
      });
      conexion.on("presence:count", ({ roomId, count }) => {
        if (!active || !roomIds.includes(roomId)) return;
        setSalas((actuales) =>
          actuales.map((sala) =>
            sala.id === roomId
              ? { ...sala, participantesConectados: count }
              : sala,
          ),
        );
      });
      conexion.on("disconnect", () => {
        if (!active) return;
        setAvisoPresencia("Conexión de presencia interrumpida; reintentando…");
        setSalas((actuales) =>
          actuales.map((sala) => ({ ...sala, participantesConectados: null })),
        );
      });
      conexion.on("connect_error", (error) => {
        if (!active) return;
        if (error.message === "INVALID_TOKEN" && !renovandoToken && !renovoToken) {
          renovandoToken = true;
          renovoToken = true;
          void authenticatedUser
            .getIdToken(true)
            .then((tokenActualizado) => {
              if (!active) return;
              conexion.auth = { token: tokenActualizado };
              conexion.connect();
            })
            .catch(() => {
              if (active) {
                setAvisoPresencia(
                  "No se pudo validar la sesión para actualizar la presencia.",
                );
              }
            })
            .finally(() => {
              renovandoToken = false;
            });
          return;
        }
        setAvisoPresencia(
          "No se pudo conectar al servicio de presencia. Reintentando…",
        );
      });

      conexion.connect();
    }

    void observarPresencia(user).catch(() => {
      if (active) {
        setAvisoPresencia(
          "No se pudo conectar al servicio de presencia. Reintentando…",
        );
      }
    });

    return () => {
      active = false;
      socket?.removeAllListeners();
      socket?.disconnect();
    };
  }, [estado, roomIdsKey, user]);

  function reintentar() {
    setEstado("cargando");
    setIntento((n) => n + 1);
  }

  async function copiarId(sala: Sala) {
    let mensaje: string;
    try {
      await navigator.clipboard.writeText(sala.id);
      mensaje = "ID copiado";
    } catch {
      mensaje = "No se pudo copiar. Selecciona el ID y cópialo manualmente.";
    }
    setAviso(mensaje);
    window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => setAviso(""), 3500);
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      {deletionNotice && (
        <p
          role="status"
          className="mb-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300"
        >
          {deletionNotice}
        </p>
      )}
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-300">
            {username ? `Hola, ${username}` : "Hola"}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Mis salas
          </h1>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button type="button" variant="secondary" onClick={() => setUnirseAbierto(true)}>
            <IconoEntrar className="size-4 text-slate-400" /> Unirse a una sala
          </Button>
          <Button onClick={() => setCrearAbierto(true)}>
            <IconoMas /> Crear sala
          </Button>
        </div>
      </header>

      <section aria-label="Resumen" className="mt-8 grid gap-4 md:grid-cols-2">
        <Metrica
          icono={<IconoCasa className="size-5 text-blue-400" />}
          valor={0}
          etiqueta="Salas disponibles hoy"
        />
        <Metrica
          icono={<IconoGrupo className="size-5 text-indigo-400" />}
          valor={0}
          etiqueta="Compañeros en línea"
        />
      </section>

      <div className="mt-8">
        {estado === "cargando" && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-lg border border-[#1c2b3c] bg-[#0d1c2d] p-6 text-sm text-slate-300"
          >
            <Spinner className="size-5" /> Cargando tus salas…
          </div>
        )}

        {estado === "error" && (
          <div
            role="alert"
            className="flex flex-col items-center gap-4 rounded-lg border border-red-500/20 bg-[#111c2f] px-5 py-8 text-center sm:py-10"
          >
            <div className="flex size-11 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10 text-red-400">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-5"
              >
                <path d="M10.3 3.9 2.7 17.1A2 2 0 0 0 4.4 20h15.2a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                <path d="M12 9v4m0 3h.01" />
              </svg>
            </div>
            <div className="space-y-2">
              <h2 className="font-semibold text-white">
                No se pudieron cargar las salas de estudio
              </h2>
              <p className="mx-auto max-w-lg text-sm leading-relaxed text-slate-400">
                Ocurrió un problema al intentar cargar tus salas. Verifica tu
                conexión e intenta nuevamente.
              </p>
            </div>
            <Button onClick={reintentar}>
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
                <path d="M20 7v5h-5" />
                <path d="M4 17v-5h5" />
                <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" />
              </svg>
              Reintentar
            </Button>
          </div>
        )}

        {estado === "listo" && salas.length === 0 && (
          <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-[#273647] bg-[#0d1c2d]/60 p-10 text-center">
            <div className="flex size-14 items-center justify-center rounded-lg border border-blue-500/20 bg-blue-500/10 text-blue-400">
              <IconoSala className="size-7" />
            </div>
            <h2 className="text-lg font-bold text-white">
              Aún no tienes salas de estudio
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-slate-300">
              Crea tu primera sala privada para empezar a estudiar y colaborar
              en tiempo real.
            </p>
            <Button onClick={() => setCrearAbierto(true)}>
              <IconoMas /> Crear mi primera sala
            </Button>
          </div>
        )}

        {estado === "listo" && salas.length > 0 && (
          <>
            {(avisoPresencia ||
              salas.some((sala) => sala.participantesConectados === null)) && (
              <p
                role="status"
                className="mb-4 text-sm text-slate-400"
              >
                {avisoPresencia || "Conectando con el servicio de presencia…"}
              </p>
            )}
            <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {salas.map((sala) => (
                <li key={sala.id} className="flex">
                  <SalaCard sala={sala} onCopiar={copiarId} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {estado === "listo" && (
        <section
          aria-labelledby="banner-id-sala"
          className="mt-8 flex flex-col gap-4 rounded-lg border border-[#1c2b3c] bg-[#0d1c2d] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
        >
          <div className="flex items-center gap-4">
            <div className="flex size-10 shrink-0 items-center justify-center rounded border border-[#1c2b3c] bg-[#051424]">
              <IconoLlave className="size-5 text-indigo-400" />
            </div>
            <div>
              <h2
                id="banner-id-sala"
                className="text-base font-semibold text-white"
              >
                ¿Tienes un ID de sala?
              </h2>
              <p className="text-xs text-slate-300">
                Únete a una sala privada a la que te hayan invitado.
              </p>
            </div>
          </div>
          <Button type="button" variant="secondary" className="shrink-0" onClick={() => setUnirseAbierto(true)}>
            <IconoEntrar className="size-4 text-slate-400" /> Ingresar ID
          </Button>
        </section>
      )}

      <CrearSalaModal
        open={crearAbierto}
        onClose={() => setCrearAbierto(false)}
        onCreated={() => setIntento((n) => n + 1)}
      />
      <UnirseSalaModal open={unirseAbierto} onClose={() => setUnirseAbierto(false)} />

      {/* Región viva persistente: anuncia "ID copiado" al lector de pantalla sin mover el foco */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-50 max-w-sm"
      >
        {aviso && (
          <p className="rounded-lg border border-emerald-500/40 bg-[#0d1c2d] px-4 py-3 text-sm text-emerald-300 shadow-xl">
            {aviso}
          </p>
        )}
      </div>
    </section>
  );
}
