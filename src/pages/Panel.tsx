import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { io } from "socket.io-client";
import { useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../auth/api";
import { deleteRoom, getRoomMessages, getRooms, updateRoom } from "../auth/rooms";
import Button from "../components/Button";
import CrearSalaModal from "../components/CrearSalaModal";
import Modal from "../components/Modal";
import StatusMessage from "../components/StatusMessage";
import TextField from "../components/TextField";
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
import {
  eliminarSalaReciente,
  leerSalasRecientes,
} from "../utils/salasRecientes";

type Estado = "cargando" | "listo" | "error";

function Metrica({
  icono,
  valor,
  etiqueta,
  detalle,
}: {
  icono: ReactNode;
  valor: number | string;
  etiqueta: string;
  detalle: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-lg border border-[#1c2b3c] bg-[#0d1c2d] p-4">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#1c2b3c] bg-[#051424]">
        {icono}
      </div>
      <p className="flex flex-col">
        <span className="text-xl font-semibold tracking-tight text-white">
          {valor === "—" ? (
            <>
              <span aria-hidden="true">—</span>
              <span className="sr-only">Sin dato</span>
            </>
          ) : (
            valor
          )}
          <span className="sr-only">, </span>
        </span>
        <span className="text-xs text-slate-300">
          {etiqueta}
          <span className="sr-only">. </span>
        </span>
        <span className="text-xs text-slate-400">{detalle}</span>
      </p>
    </div>
  );
}

export default function Panel() {
  const location = useLocation();
  const { profileSummary, user } = useAuth();
  const username = profileSummary?.username;
  const [salas, setSalas] = useState<Sala[]>([]);
  const [salasRecientes, setSalasRecientes] = useState<Sala[]>([]);
  const [estado, setEstado] = useState<Estado>("cargando");
  const [avisoPresencia, setAvisoPresencia] = useState("");
  const [intento, setIntento] = useState(0);
  const [crearAbierto, setCrearAbierto] = useState(false);
  const [unirseAbierto, setUnirseAbierto] = useState(false);
  const [salaEditando, setSalaEditando] = useState<Sala | null>(null);
  const [nombreEditado, setNombreEditado] = useState("");
  const [errorEdicion, setErrorEdicion] = useState("");
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [salaEliminando, setSalaEliminando] = useState<Sala | null>(null);
  const [errorEliminacion, setErrorEliminacion] = useState("");
  const [eliminandoSala, setEliminandoSala] = useState(false);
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

  const uid = user?.uid;
  useEffect(() => {
    if (estado !== "listo" || !uid) return;
    let active = true;
    const propias = new Set(roomIdsKey ? roomIdsKey.split("\n") : []);
    const candidatas = leerSalasRecientes(uid).filter(
      (item) => !propias.has(item.id),
    );
    Promise.all(
      candidatas.map(async (item): Promise<Sala | null> => {
        try {
          await getRoomMessages(item.id, 1);
          return {
            id: item.id,
            nombre: item.nombre,
            creadaEn: item.vistaEn,
            participantesConectados: null,
          };
        } catch (error) {
          if (error instanceof ApiError && error.status === 404) {
            eliminarSalaReciente(uid, item.id);
          }
          return null;
        }
      }),
    ).then((resultados) => {
      if (active) {
        setSalasRecientes(
          resultados.filter((sala): sala is Sala => sala !== null),
        );
      }
    });
    return () => {
      active = false;
    };
  }, [estado, roomIdsKey, uid]);

  const totalSalas = salas.length + salasRecientes.length;
  const valorSalas = estado === "listo" ? totalSalas : "—";
  const detalleSalas =
    estado === "cargando"
      ? "Cargando salas…"
      : estado === "error"
        ? "No se pudo consultar"
        : totalSalas === 0
          ? "Crea una o únete por ID"
          : salasRecientes.length > 0
            ? `${salas.length} ${salas.length === 1 ? "propia" : "propias"} · ${salasRecientes.length} ${salasRecientes.length === 1 ? "reciente" : "recientes"}`
            : `${salas.length} ${salas.length === 1 ? "sala propia activa" : "salas propias activas"}`;

  const sinConteo =
    salas.length > 0 &&
    salas.every((sala) => sala.participantesConectados === null);
  const conteoParcial =
    !sinConteo && salas.some((sala) => sala.participantesConectados === null);
  const totalCompaneros = salas.reduce(
    (acumulado, sala) => acumulado + (sala.participantesConectados ?? 0),
    0,
  );
  const valorCompaneros =
    estado !== "listo" || sinConteo ? "—" : totalCompaneros;
  const detalleCompaneros =
    estado === "cargando"
      ? "Cargando…"
      : estado === "error"
        ? "No se pudo consultar"
        : salas.length === 0
          ? "Sin salas propias aún"
          : sinConteo
            ? "Sincronizando…"
            : conteoParcial
              ? "Actualizando conteo…"
              : "En tus salas en tiempo real";

  function reintentar() {
    setEstado("cargando");
    setIntento((n) => n + 1);
  }

  function mostrarAviso(mensaje: string) {
    setAviso(mensaje);
    window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => setAviso(""), 3500);
  }

  async function copiarId(sala: Sala) {
    let mensaje: string;
    try {
      await navigator.clipboard.writeText(sala.id);
      mensaje = "ID copiado";
    } catch {
      mensaje = "No se pudo copiar. Selecciona el ID y cópialo manualmente.";
    }
    mostrarAviso(mensaje);
  }

  function abrirEdicion(sala: Sala) {
    setSalaEditando(sala);
    setNombreEditado(sala.nombre);
    setErrorEdicion("");
  }

  async function guardarEdicion(event: FormEvent) {
    event.preventDefault();
    if (!salaEditando) return;
    const limpio = nombreEditado.trim();
    setErrorEdicion("");
    if (!limpio) {
      setErrorEdicion("Escribe un nombre para la sala.");
      document.getElementById("panel-editar-sala-nombre")?.focus();
      return;
    }
    if (limpio.length > 50) {
      setErrorEdicion("El nombre no puede superar 50 caracteres.");
      document.getElementById("panel-editar-sala-nombre")?.focus();
      return;
    }
    setGuardandoEdicion(true);
    try {
      const actualizada = await updateRoom(salaEditando.id, limpio);
      setSalas((actuales) =>
        actuales.map((item) =>
          item.id === actualizada.id
            ? { ...item, nombre: actualizada.nombre }
            : item,
        ),
      );
      setSalaEditando(null);
      mostrarAviso("Nombre de la sala actualizado.");
    } catch (error) {
      setErrorEdicion(
        error instanceof ApiError
          ? error.detail.campos?.nombre ?? error.detail.mensaje
          : "No pudimos guardar los cambios.",
      );
    } finally {
      setGuardandoEdicion(false);
    }
  }

  function abrirEliminacion(sala: Sala) {
    setSalaEliminando(sala);
    setErrorEliminacion("");
  }

  async function confirmarEliminacion() {
    if (!salaEliminando) return;
    setEliminandoSala(true);
    setErrorEliminacion("");
    try {
      const eliminadaId = salaEliminando.id;
      await deleteRoom(eliminadaId);
      setSalas((actuales) =>
        actuales.filter((item) => item.id !== eliminadaId),
      );
      if (uid) eliminarSalaReciente(uid, eliminadaId);
      setSalaEliminando(null);
      mostrarAviso("La sala se eliminó correctamente.");
    } catch (error) {
      setErrorEliminacion(
        error instanceof ApiError
          ? error.detail.mensaje
          : "No pudimos eliminar la sala.",
      );
    } finally {
      setEliminandoSala(false);
    }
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
          valor={valorSalas}
          etiqueta="Salas disponibles hoy"
          detalle={detalleSalas}
        />
        <Metrica
          icono={<IconoGrupo className="size-5 text-indigo-400" />}
          valor={valorCompaneros}
          etiqueta="Compañeros en línea"
          detalle={detalleCompaneros}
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

        {estado === "listo" && salas.length === 0 && salasRecientes.length === 0 && (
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

        {estado === "listo" && (salas.length > 0 || salasRecientes.length > 0) && (
          <>
            {salas.length > 0 &&
              (avisoPresencia ||
                salas.some((sala) => sala.participantesConectados === null)) && (
                <p
                  role={
                    avisoPresencia &&
                    !avisoPresencia.startsWith("Sincronizando")
                      ? "status"
                      : undefined
                  }
                  className="mb-4 text-sm text-slate-400"
                >
                  {avisoPresencia || "Conectando con el servicio de presencia…"}
                </p>
              )}
            <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {salas.map((sala) => (
                <li key={sala.id} className="flex">
                  <SalaCard
                    sala={sala}
                    onCopiar={copiarId}
                    onEditar={abrirEdicion}
                    onEliminar={abrirEliminacion}
                  />
                </li>
              ))}
              {salasRecientes.map((sala) => (
                <li key={sala.id} className="flex">
                  <SalaCard
                    sala={sala}
                    rol="invitado"
                    onCopiar={copiarId}
                  />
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

      <Modal
        open={Boolean(salaEditando)}
        onClose={() => !guardandoEdicion && setSalaEditando(null)}
        dismissible={!guardandoEdicion}
        title="Editar sala"
        description="Actualiza el nombre de tu sala de estudio."
      >
        <form onSubmit={guardarEdicion} noValidate className="space-y-4">
          {errorEdicion &&
            nombreEditado.trim().length > 0 &&
            nombreEditado.trim().length <= 50 && (
              <StatusMessage type="error">{errorEdicion}</StatusMessage>
            )}
          <TextField
            id="panel-editar-sala-nombre"
            label="Nombre de la sala"
            value={nombreEditado}
            maxLength={50}
            onChange={(event) => {
              setNombreEditado(event.target.value);
              setErrorEdicion("");
            }}
            error={
              errorEdicion &&
              (!nombreEditado.trim() || nombreEditado.trim().length > 50)
                ? errorEdicion
                : undefined
            }
            disabled={guardandoEdicion}
            helpText={`Máximo 50 caracteres (${nombreEditado.trim().length}/50).`}
          />
          <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              onClick={() => setSalaEditando(null)}
              disabled={guardandoEdicion}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={guardandoEdicion}>
              {guardandoEdicion && <Spinner />}
              {guardandoEdicion ? "Guardando…" : errorEdicion ? "Reintentar" : "Guardar cambios"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(salaEliminando)}
        onClose={() => !eliminandoSala && setSalaEliminando(null)}
        dismissible={!eliminandoSala}
        tone="danger"
        title="¿Eliminar sala?"
        description="Esta acción es permanente e irreversible."
      >
        {errorEliminacion && <StatusMessage type="error">{errorEliminacion}</StatusMessage>}
        <p className="text-sm text-slate-300">
          Esta acción eliminará la sala{" "}
          <strong className="text-white">{salaEliminando?.nombre}</strong> y
          redirigirá a todos los participantes conectados al panel.
        </p>
        <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            onClick={() => setSalaEliminando(null)}
            disabled={eliminandoSala}
          >
            Cancelar
          </Button>
          <Button
            className="!bg-red-600 hover:!bg-red-700"
            onClick={() => void confirmarEliminacion()}
            disabled={eliminandoSala}
          >
            {eliminandoSala && <Spinner />}
            {eliminandoSala ? "Eliminando…" : errorEliminacion ? "Reintentar" : "Eliminar sala"}
          </Button>
        </div>
      </Modal>

      {/* Región viva persistente: anuncia "ID copiado" al lector de pantalla sin mover el foco */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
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
