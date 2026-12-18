import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { io } from "socket.io-client";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../auth/api";
import {
  deleteRoom,
  getRoomMessages,
  getRooms,
  updateRoom,
  type MensajeSala,
  type SalaRespuesta,
} from "../auth/rooms";
import Avatar from "../components/Avatar";
import Button from "../components/Button";
import IndicadorActividadVoz from "../components/IndicadorActividadVoz";
import IconoSalaUX from "../components/IconoSalaUX";
import Modal from "../components/Modal";
import Spinner from "../components/Spinner";
import StatusMessage from "../components/StatusMessage";
import TarjetaParticipante from "../components/TarjetaParticipante";
import TextField from "../components/TextField";
import VideoCompartido from "../components/VideoCompartido";
import { IconoChat } from "../components/icons";
import { useDeteccionVoz } from "../hooks/useDeteccionVoz";
import {
  useMediosLocales,
  type Dispositivo,
  type EstadoMedio,
} from "../hooks/useMediosLocales";
import { ERRORES_MULTIMEDIA, useWebRTC } from "../hooks/useWebRTC";
import type { PresentadorPantalla, SocketSala } from "../types/webrtc";
import {
  resolveAvatar,
  subscribeToAvatarUpdates,
  updateMessageAvatars,
  updateUserAvatars,
} from "../utils/avatarUpdates";
import {
  eliminarSalaReciente,
  guardarSalaReciente,
} from "../utils/salasRecientes";
import "./sala.css";

type MensajeUI = MensajeSala & {
  temporal?: boolean;
  estado?: "enviando" | "fallido";
};

type Participante = {
  uid: string;
  displayName: string;
  avatar?: string | null;
  online: boolean;
};

type NotificacionCopia = {
  tipo: "success" | "error";
  mensaje: string;
};

type AvisoPresencia = {
  roomId: string;
  entro: boolean;
  mensaje: string;
};

const COLORES_AVATAR = [
  "#2563eb",
  "#7c3aed",
  "#0891b2",
  "#059669",
  "#c2410c",
  "#be123c",
  "#a21caf",
  "#4f46e5",
];

function colorParticipante(participante: Participante) {
  const clave = participante.uid || participante.displayName;
  let hash = 0;
  for (let index = 0; index < clave.length; index += 1) {
    hash = (hash * 31 + clave.charCodeAt(index)) | 0;
  }
  return COLORES_AVATAR[Math.abs(hash) % COLORES_AVATAR.length];
}

function inicialParticipante(nombre: string) {
  return (nombre.trim() || "Usuario")
    .split(/\s+/)
    .slice(0, 2)
    .map((palabra) => Array.from(palabra)[0])
    .join("")
    .toLocaleUpperCase("es-CO");
}

function agruparEstado(estados: (boolean | null)[]) {
  if (estados.includes(true)) return true;
  return estados.length > 0 && estados.every((estado) => estado === false)
    ? false
    : null;
}

const DISPOSITIVOS = ["microfono", "camara"] as const;
const TIMEOUT_CONEXION_MS = 30_000;
const ANCHO_MINIMO_TARJETA = 240;
const ANCHO_MAXIMO_TARJETA = 1024;
const PROPORCION_TARJETA = 16 / 9;

type DistribucionCuadricula = {
  columnas: number;
  ancho: number;
  alto: number;
  cabe: boolean;
};

function columnasPreferidas(cantidad: number) {
  if (cantidad <= 2) return cantidad;
  if (cantidad === 3) return 3;
  if (cantidad === 4) return 2;
  if (cantidad <= 9) return 3;
  return Math.ceil(Math.sqrt(cantidad));
}

function calcularDistribucionCuadricula(
  ancho: number,
  alto: number,
  cantidad: number,
  espacioX: number,
  espacioY: number,
): DistribucionCuadricula {
  const anchoMinimoTarjeta = ancho < 768 ? 140 : ANCHO_MINIMO_TARJETA;
  const maxColumnas = Math.max(
    1,
    Math.min(
      cantidad,
      Math.floor((ancho + espacioX) / (anchoMinimoTarjeta + espacioX)),
    ),
  );
  const distribuciones: DistribucionCuadricula[] = [];

  for (let columnas = 1; columnas <= maxColumnas; columnas += 1) {
    const filas = Math.ceil(cantidad / columnas);
    const anchoTarjeta = Math.floor(
      Math.min(
        (ancho - espacioX * (columnas - 1)) / columnas,
        ((alto - espacioY * (filas - 1)) / filas) * PROPORCION_TARJETA,
        ANCHO_MAXIMO_TARJETA,
      ),
    );
    if (anchoTarjeta < anchoMinimoTarjeta) continue;
    distribuciones.push({
      columnas,
      ancho: anchoTarjeta,
      alto: Math.floor(anchoTarjeta / PROPORCION_TARJETA),
      cabe: true,
    });
  }

  if (distribuciones.length) {
    const anchoMaximo = Math.max(
      ...distribuciones.map((distribucion) => distribucion.ancho),
    );
    const cercanasAlMaximo = distribuciones.filter(
      (distribucion) => distribucion.ancho >= anchoMaximo * 0.9,
    );
    const preferidas = columnasPreferidas(cantidad);
    cercanasAlMaximo.sort(
      (a, b) =>
        Math.abs(a.columnas - preferidas) - Math.abs(b.columnas - preferidas) ||
        b.ancho - a.ancho ||
        Math.abs(a.columnas - Math.ceil(cantidad / a.columnas)) -
          Math.abs(b.columnas - Math.ceil(cantidad / b.columnas)),
    );
    return cercanasAlMaximo[0];
  }

  const columnas = maxColumnas;
  const anchoTarjeta = Math.max(
    1,
    Math.min(
      anchoMinimoTarjeta,
      Math.floor((ancho - espacioX * (columnas - 1)) / columnas),
    ),
  );
  return {
    columnas,
    ancho: anchoTarjeta,
    alto: Math.floor(anchoTarjeta / PROPORCION_TARJETA),
    cabe: false,
  };
}

function RelojSala({ desde }: { desde: number | null }) {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    if (desde === null) return;
    const intervalo = window.setInterval(
      () => setSegundos(Math.floor((Date.now() - desde) / 1000)),
      1000,
    );
    return () => window.clearInterval(intervalo);
  }, [desde]);
  return (
    <b className="font-mono text-white">
      {desde === null
        ? "—:—"
        : `${String(Math.floor(segundos / 60)).padStart(2, "0")}:${String(segundos % 60).padStart(2, "0")}`}
    </b>
  );
}

function BotonMedioLocal({
  dispositivo,
  estado,
  onClick,
  pausado = false,
  bloqueadaPorPantalla = false,
  hablando = false,
}: {
  dispositivo: Dispositivo;
  estado: EstadoMedio["estado"];
  onClick: () => void;
  pausado?: boolean;
  bloqueadaPorPantalla?: boolean;
  hablando?: boolean;
}) {
  const camaraPausada = dispositivo === "camara" && pausado;
  const camaraBloqueada =
    dispositivo === "camara" && (bloqueadaPorPantalla || pausado);
  const activo = estado === "activo" && !camaraPausada;
  const solicitando = estado === "solicitando";
  const nombre = dispositivo === "camara" ? "Cámara" : "Micrófono";
  const esCamara = dispositivo === "camara";
  const icono = esCamara
    ? activo
      ? "videocam"
      : "videocam_off"
    : activo
      ? "mic"
      : "mic_off";
  const etiquetaBloqueada = esCamara && camaraBloqueada;
  const etiqueta = camaraPausada
    ? "Cámara pausada mientras compartes pantalla"
    : etiquetaBloqueada
      ? "Cámara no disponible mientras compartes pantalla"
      : solicitando
        ? `${nombre}, solicitando acceso`
        : nombre;
  const estadoTexto = esCamara
    ? activo
      ? "encendida"
      : "apagada"
    : activo
      ? "encendido"
      : "apagado";

  return (
    <Button
      variant="secondary"
      aria-label={etiqueta}
      title={etiquetaBloqueada ? etiqueta : `${nombre} ${estadoTexto}`}
      aria-pressed={activo}
      aria-busy={solicitando}
      aria-disabled={solicitando || undefined}
      disabled={etiquetaBloqueada}
      onClick={() => {
        if (!solicitando) onClick();
      }}
      className={`sala-control-principal min-h-14 min-w-0 !gap-1 !px-1 !py-1.5 !text-[11px] max-md:!flex-col md:!min-h-12 md:!px-3 md:!text-xs ${activo ? "!border-emerald-500/60 !bg-emerald-950/70 !text-emerald-50" : "!border-slate-500/50 !bg-slate-800 !text-white hover:!bg-slate-700"} ${etiquetaBloqueada ? "!bg-amber-950/50 !text-amber-100" : ""}`}
    >
      <span className="flex items-center justify-center gap-1">
        {solicitando ? (
          <Spinner />
        ) : (
          <IconoSalaUX
            nombre={icono}
            className={`text-xl ${etiquetaBloqueada ? "text-amber-300" : activo ? "text-emerald-300" : "text-red-300"}`}
          />
        )}
        {dispositivo === "microfono" && (
          <IndicadorActividadVoz activo={activo} hablando={hablando} />
        )}
      </span>
      <span className="truncate">
        {camaraPausada
          ? "Cámara pausada"
          : etiquetaBloqueada
            ? "Cámara no disponible"
            : nombre}
      </span>
    </Button>
  );
}

const PARTICIPANTES_PREVIEW: Participante[] = [
  { uid: "preview-user", displayName: "Alejandro Ruiz", online: true },
  { uid: "preview-elena", displayName: "Elena Morales", online: true },
  { uid: "preview-lucas", displayName: "Lucas Valenzuela", online: true },
];

const MENSAJES_PREVIEW: MensajeUI[] = [
  {
    id: "preview-message-1",
    roomId: "preview",
    senderUid: "preview-elena",
    senderName: "Elena Morales",
    content:
      "¡Hola! ¿Ya tienen lista la matriz para calcular el polinomio característico?",
    createdAt: "2026-11-27T10:40:00-05:00",
  },
  {
    id: "preview-message-2",
    roomId: "preview",
    senderUid: "preview-lucas",
    senderName: "Lucas Valenzuela",
    content: "Sí, comparto mis apuntes para que revisemos los resultados.",
    createdAt: "2026-11-27T10:42:00-05:00",
  },
  {
    id: "preview-message-3",
    roomId: "preview",
    senderUid: "preview-user",
    senderName: "Alejandro Ruiz",
    content: "Perfecto, empecemos por verificar los valores propios.",
    createdAt: "2026-11-27T10:44:00-05:00",
  },
];

export default function Sala({ preview = false }: { preview?: boolean }) {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { user, getIdToken, profileSummary } = useAuth();
  const [salio, setSalio] = useState(false);
  const [intentoConexion, setIntentoConexion] = useState(0);
  const [inicioSesion, setInicioSesion] = useState<{
    id: string;
    desde: number;
  } | null>(null);
  const claveMedios =
    !salio && (preview || (id && user))
      ? JSON.stringify([preview, id, user?.uid])
      : null;
  const { camara, microfono, alternar, liberarTodos } =
    useMediosLocales(claveMedios);
  const videoLocal = camara.estado === "activo" ? camara.stream : null;
  const audioLocal = microfono.estado === "activo" ? microfono.stream : null;
  const pistaAudioLocal = audioLocal?.getAudioTracks()[0] ?? null;
  const hablando = useDeteccionVoz(pistaAudioLocal);
  const {
    pares,
    errorMultimedia,
    setErrorMultimedia,
    vincularWebRTC,
    reintentarPar,
    actualizarAvatarPar,
    reemplazarPistaVideo,
    restaurarPistaVideo,
  } = useWebRTC(pistaAudioLocal, videoLocal?.getVideoTracks()[0] ?? null);

  const socketRef = useRef<SocketSala | null>(null);
  const capturaPantallaRef = useRef<MediaStream | null>(null);
  const pistaCamaraPausadaRef = useRef<MediaStreamTrack | null>(null);
  const presentadorPantallaRef = useRef<PresentadorPantalla | null>(null);
  const pistaPantallaTerminadaRef = useRef<(() => void) | null>(null);
  const detenerPantallaRef = useRef<
    ((reason: "stopped" | "lost", notificar: boolean) => Promise<void>) | null
  >(null);
  const detenerPantallaEnCursoRef = useRef(false);
  const solicitudPantallaRef = useRef({ version: 0 });
  const reintentarIngresoRef = useRef<(() => void) | null>(null);
  const historialPendienteRef = useRef<Set<string> | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridViewportRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const nearBottomRef = useRef(true);
  const participantJoinPendingRef = useRef(false);
  const errorMultimediaTimeoutRef = useRef<number | null>(null);

  const [roomName, setRoomName] = useState(
    preview ? "Taller de Álgebra Lineal" : "Sala de estudio",
  );
  const [hostRoom, setHostRoom] = useState<{ id: string; uid: string } | null>(
    null,
  );
  const owner = !preview && hostRoom?.id === id && hostRoom?.uid === user?.uid;
  const [connection, setConnection] = useState<
    "conectando" | "conectado" | "reconectando" | "error"
  >(preview ? "conectado" : "conectando");
  const [connectionFailure, setConnectionFailure] = useState<
    "conexion" | "ingreso" | null
  >(null);
  const [socketIdLocal, setSocketIdLocal] = useState("");
  const [capturaPantalla, setCapturaPantalla] = useState<MediaStream | null>(
    null,
  );
  const [presentadorPantalla, setPresentadorPantalla] =
    useState<PresentadorPantalla | null>(null);
  const [pantallaCargando, setPantallaCargando] = useState(false);
  const [estadoOperacionPantalla, setEstadoOperacionPantalla] = useState<
    "iniciando" | "deteniendo" | null
  >(null);
  const [camaraPausadaPorPantalla, setCamaraPausadaPorPantalla] =
    useState(false);
  const [errorPantalla, setErrorPantalla] = useState("");
  const [avisoPantalla, setAvisoPantalla] = useState("");
  const [detalleCompatibilidad, setDetalleCompatibilidad] = useState("");
  const [avisoCompatibilidadVisible, setAvisoCompatibilidadVisible] =
    useState(true);
  const [confirmarDetenerPantalla, setConfirmarDetenerPantalla] =
    useState(false);
  const [distribucionCuadricula, setDistribucionCuadricula] =
    useState<DistribucionCuadricula>({
      columnas: 1,
      ancho: ANCHO_MINIMO_TARJETA,
      alto: Math.floor(ANCHO_MINIMO_TARJETA / PROPORCION_TARJETA),
      cabe: false,
    });
  const [roomError, setRoomError] = useState("");
  const [success, setSuccess] = useState("");
  const [copyToast, setCopyToast] = useState<NotificacionCopia | null>(null);
  const [avisoPresencia, setAvisoPresencia] = useState<AvisoPresencia | null>(
    null,
  );
  const [participants, setParticipants] = useState<Participante[]>(
    preview ? PARTICIPANTES_PREVIEW : [],
  );
  const [participantsState, setParticipantsState] = useState<
    "cargando" | "listo" | "error"
  >(preview ? "listo" : "cargando");
  const [participantsError, setParticipantsError] = useState("");
  const [panel, setPanel] = useState<"chat" | "participantes" | null>(() =>
    window.matchMedia("(min-width: 768px)").matches ? "chat" : null,
  );
  const panelRef = useRef<HTMLElement>(null);
  const botonPanelRef = useRef<HTMLElement | null>(null);
  const reingresoRef = useRef<HTMLButtonElement>(null);
  const anunciadorPoliteARef = useRef<HTMLSpanElement>(null);
  const anunciadorPoliteBRef = useRef<HTMLSpanElement>(null);
  const anunciadorAssertiveARef = useRef<HTMLSpanElement>(null);
  const anunciadorAssertiveBRef = useRef<HTMLSpanElement>(null);
  const turnoPoliteRef = useRef(0);
  const turnoAssertiveRef = useRef(0);
  const colaAnunciosRef = useRef<string[]>([]);
  const timerAnuncioRef = useRef<number | null>(null);
  const ultimosPares = useRef<typeof pares | null>(null);
  const ultimosMedios = useRef<{ camara: boolean; microfono: boolean } | null>(
    null,
  );
  const [avisoPermisos, setAvisoPermisos] = useState<
    readonly Dispositivo[] | null
  >(null);
  const permisosExplicados = useRef(new Set<Dispositivo>());
  const [erroresVistos, setErroresVistos] = useState<
    Partial<Record<Dispositivo, EstadoMedio>>
  >({});
  const [messages, setMessages] = useState<MensajeUI[]>(
    preview ? MENSAJES_PREVIEW : [],
  );
  const [avatarOverrideState, setAvatarOverrideState] = useState<{
    roomId: string;
    values: Map<string, string>;
  }>(() => ({ roomId: id, values: new Map() }));
  const avatarOverrides =
    avatarOverrideState.roomId === id
      ? avatarOverrideState.values
      : new Map<string, string>();
  const avatarOverridesRef = useRef(avatarOverrideState);
  const [historyState, setHistoryState] = useState<
    "cargando" | "listo" | "error"
  >(preview ? "listo" : "cargando");
  const [historyError, setHistoryError] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState("");
  const [avisoActivarMediosVisible, setAvisoActivarMediosVisible] =
    useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const enviandoRef = useRef(false);
  useEffect(() => {
    enviandoRef.current = sending;
  }, [sending]);
  const [newMessages, setNewMessages] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState("");
  const [savingRoom, setSavingRoom] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deletingRoom, setDeletingRoom] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const leavingRoomRef = useRef(false);

  function actualizarCapturaPantalla(stream: MediaStream | null) {
    capturaPantallaRef.current = stream;
    setCapturaPantalla(stream);
  }

  function actualizarPresentadorPantalla(
    presentador: PresentadorPantalla | null,
  ) {
    presentadorPantallaRef.current = presentador;
    setPresentadorPantalla(presentador);
  }

  function obtenerPresentadorPantallaActual(): PresentadorPantalla | null {
    return presentadorPantallaRef.current;
  }

  const anunciar = useCallback(
    (mensaje: string, prioridad: "polite" | "assertive" = "polite") => {
      const limpio = mensaje.trim();
      if (!limpio) return;
      if (prioridad === "assertive") {
        const usarA = turnoAssertiveRef.current % 2 === 0;
        turnoAssertiveRef.current += 1;
        const activo = usarA
          ? anunciadorAssertiveARef.current
          : anunciadorAssertiveBRef.current;
        if (activo) {
          activo.textContent = "";
          window.requestAnimationFrame(() => {
            if (activo.isConnected) activo.textContent = limpio;
          });
        }
        return;
      }
      function procesarCola() {
        timerAnuncioRef.current = null;
        const siguiente = colaAnunciosRef.current.shift();
        if (!siguiente) return;
        const usarA = turnoPoliteRef.current % 2 === 0;
        turnoPoliteRef.current += 1;
        const activo = usarA
          ? anunciadorPoliteARef.current
          : anunciadorPoliteBRef.current;
        if (activo) {
          activo.textContent = "";
          window.requestAnimationFrame(() => {
            if (activo.isConnected) activo.textContent = siguiente;
          });
        }
        if (colaAnunciosRef.current.length > 0) {
          timerAnuncioRef.current = window.setTimeout(procesarCola, 450);
        }
      }
      const cola = colaAnunciosRef.current;
      if (cola[cola.length - 1] !== limpio) {
        if (cola.length >= 12) cola.shift();
        cola.push(limpio);
      }
      if (timerAnuncioRef.current === null) {
        timerAnuncioRef.current = window.setTimeout(procesarCola, 120);
      }
    },
    [],
  );

  function enfocarContenidoSala() {
    document.getElementById("contenido-sala")?.focus({ preventScroll: true });
  }

  function limpiarErrorMultimediaTimeout() {
    if (errorMultimediaTimeoutRef.current !== null) {
      window.clearTimeout(errorMultimediaTimeoutRef.current);
      errorMultimediaTimeoutRef.current = null;
    }
  }

  function cerrarErrorMultimedia() {
    limpiarErrorMultimediaTimeout();
    setErrorMultimedia("");
  }

  function mostrarErrorMultimedia(mensaje: string, autocerrar = false) {
    limpiarErrorMultimediaTimeout();
    setErrorMultimedia(mensaje);
    if (autocerrar) {
      errorMultimediaTimeoutRef.current = window.setTimeout(() => {
        errorMultimediaTimeoutRef.current = null;
        setErrorMultimedia((actual) => (actual === mensaje ? "" : actual));
      }, 4000);
    }
  }

  function pausarCamaraParaPresentacion() {
    const pista = videoLocal?.getVideoTracks()[0];
    if (
      camara.estado !== "activo" ||
      !pista ||
      pista.readyState !== "live" ||
      !pista.enabled
    )
      return;
    pista.enabled = false;
    pistaCamaraPausadaRef.current = pista;
    setCamaraPausadaPorPantalla(true);
  }

  function restaurarCamaraTrasPresentacion() {
    const pista = pistaCamaraPausadaRef.current;
    if (pista?.readyState === "live") pista.enabled = true;
    pistaCamaraPausadaRef.current = null;
    setCamaraPausadaPorPantalla(false);
  }

  async function detenerPantalla(
    reason: "stopped" | "lost" = "stopped",
    notificar = true,
  ) {
    const stream = capturaPantallaRef.current;
    const socket = socketRef.current;
    const esPresentador = Boolean(
      socket?.id && presentadorPantallaRef.current?.socketId === socket.id,
    );
    if ((!stream && !esPresentador) || detenerPantallaEnCursoRef.current)
      return;
    detenerPantallaEnCursoRef.current = true;
    setPantallaCargando(true);
    setEstadoOperacionPantalla("deteniendo");
    setErrorPantalla("");
    let fallo: string | null = null;

    try {
      if (notificar && esPresentador) {
        if (!socket?.connected) {
          fallo =
            "La conexión se perdió; la pantalla dejará de compartirse al reconectar.";
        } else {
          const respuesta = await socket
            .timeout(5000)
            .emitWithAck("screen:stop", { roomId: id, reason });
          if (!respuesta.ok) fallo = respuesta.message;
        }
      }
    } catch {
      fallo =
        "No pudimos confirmar el fin de la presentación. La captura local se detuvo de todas formas.";
    }

    restaurarCamaraTrasPresentacion();
    try {
      await restaurarPistaVideo();
    } catch {
      fallo =
        "La presentación terminó, pero no se pudo restaurar el video. Reactiva la cámara para volver a transmitir.";
    }

    pistaPantallaTerminadaRef.current?.();
    pistaPantallaTerminadaRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());
    actualizarCapturaPantalla(null);
    setConfirmarDetenerPantalla(false);
    if (esPresentador && !fallo) actualizarPresentadorPantalla(null);
    if (fallo) {
      setErrorPantalla(fallo);
      anunciar(fallo, "assertive");
    } else {
      const mensaje =
        reason === "lost"
          ? "Se perdió la transmisión de pantalla."
          : "Presentación finalizada. Cámara restaurada si estaba encendida.";
      setAvisoPantalla(mensaje);
      anunciar(mensaje);
    }
    detenerPantallaEnCursoRef.current = false;
    setPantallaCargando(false);
    setEstadoOperacionPantalla(null);
  }

  useEffect(() => {
    detenerPantallaRef.current = detenerPantalla;
  });

  async function iniciarPantalla() {
    const soportado =
      window.isSecureContext &&
      typeof navigator.mediaDevices?.getDisplayMedia === "function";
    if (
      !soportado ||
      preview ||
      !admitido ||
      connection !== "conectado" ||
      presentadorPantallaRef.current
    )
      return;
    const socket = socketRef.current;
    if (
      !socket?.connected ||
      detenerPantallaEnCursoRef.current ||
      pantallaCargando
    )
      return;

    const solicitud = ++solicitudPantallaRef.current.version;
    setPantallaCargando(true);
    setEstadoOperacionPantalla("iniciando");
    setErrorPantalla("");
    setAvisoPantalla("");
    let stream: MediaStream | null = null;
    let solicitudServidor = false;
    let inicioConfirmado = false;
    let pistaTerminadaAntesDelAck = false;
    let pistaPantalla: MediaStreamTrack | null = null;
    let fallo: string;

    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      if (
        solicitud !== solicitudPantallaRef.current.version ||
        leavingRoomRef.current
      ) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      pistaPantalla = stream.getVideoTracks()[0] ?? null;
      if (!pistaPantalla || pistaPantalla.readyState !== "live") {
        throw new Error(
          "No se encontró una pista de video activa para compartir.",
        );
      }
      pausarCamaraParaPresentacion();
      actualizarCapturaPantalla(stream);
      const alTerminar = () => {
        if (!inicioConfirmado) {
          pistaTerminadaAntesDelAck = true;
          return;
        }
        void detenerPantallaRef.current?.("stopped", true);
      };
      pistaPantalla.addEventListener("ended", alTerminar, { once: true });
      pistaPantallaTerminadaRef.current = () =>
        pistaPantalla?.removeEventListener("ended", alTerminar);

      await reemplazarPistaVideo(pistaPantalla);
      if (pistaPantalla.readyState !== "live") {
        throw new Error(
          "La pantalla dejó de estar disponible antes de iniciar la transmisión.",
        );
      }
      solicitudServidor = true;
      const respuesta = await socket
        .timeout(5000)
        .emitWithAck("screen:start", { roomId: id });
      if (!respuesta.ok) throw new Error(respuesta.message);
      inicioConfirmado = true;
      if (pistaTerminadaAntesDelAck || pistaPantalla.readyState !== "live") {
        await detenerPantallaRef.current?.("stopped", true);
      }
    } catch (error) {
      if (
        error instanceof DOMException &&
        (error.name === "NotAllowedError" || error.name === "AbortError")
      ) {
        fallo =
          "El navegador canceló o bloqueó la captura de pantalla. Tu audio y cámara siguen intactos.";
      } else {
        fallo =
          error instanceof Error
            ? error.message
            : "No se pudo iniciar la presentación.";
      }
      if (stream) {
        if (solicitudServidor && socket.connected) {
          try {
            await socket
              .timeout(5000)
              .emitWithAck("screen:stop", { roomId: id, reason: "lost" });
          } catch {
            fallo =
              "No se pudo confirmar la presentación ni liberar el estado del servidor. Vuelve a ingresar a la sala.";
          }
        }
        try {
          restaurarCamaraTrasPresentacion();
          await restaurarPistaVideo();
        } catch {
          fallo =
            "No se pudo restaurar la cámara después del error de presentación.";
        }
        pistaPantallaTerminadaRef.current?.();
        pistaPantallaTerminadaRef.current = null;
        stream.getTracks().forEach((track) => track.stop());
        actualizarCapturaPantalla(null);
        const socketActual = socketRef.current;
        if (
          socketActual?.id &&
          obtenerPresentadorPantallaActual()?.socketId === socketActual.id
        ) {
          actualizarPresentadorPantalla(null);
        }
      }
      setErrorPantalla(fallo);
      anunciar(fallo, "assertive");
    } finally {
      setPantallaCargando(false);
      setEstadoOperacionPantalla(null);
    }
  }

  function volverAIntentarCompatibilidad() {
    const compatible =
      window.isSecureContext &&
      typeof navigator.mediaDevices?.getDisplayMedia === "function";
    if (!compatible) {
      const mensaje = !window.isSecureContext
        ? "La conexión aún no es segura. Abre la sala con HTTPS o en localhost y vuelve a intentarlo."
        : "Aún no se detecta la captura de pantalla. Actualiza el navegador o abre la sala en uno compatible.";
      setDetalleCompatibilidad(mensaje);
      anunciar(mensaje);
      return;
    }
    setDetalleCompatibilidad("");
    setErrorPantalla("");
    void iniciarPantalla();
  }

  useEffect(() => {
    const controlSolicitud = solicitudPantallaRef.current;
    const colaAnuncios = colaAnunciosRef.current;
    return () => {
      controlSolicitud.version++;
      pistaPantallaTerminadaRef.current?.();
      capturaPantallaRef.current?.getTracks().forEach((track) => track.stop());
      capturaPantallaRef.current = null;
      if (timerAnuncioRef.current !== null) {
        window.clearTimeout(timerAnuncioRef.current);
        timerAnuncioRef.current = null;
      }
      colaAnuncios.length = 0;
    };
  }, []);

  useEffect(() => {
    if (salio) reingresoRef.current?.focus();
  }, [salio]);

  useEffect(() => {
    if (!panel) return;
    if (!window.matchMedia("(min-width: 768px)").matches)
      panelRef.current
        ?.querySelector<HTMLButtonElement>("[aria-pressed='true']")
        ?.focus();
    function manejarEscape(event: KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        document.querySelector("dialog[open]")
      )
        return;
      setPanel(null);
      botonPanelRef.current?.focus();
    }
    document.addEventListener("keydown", manejarEscape);
    return () => document.removeEventListener("keydown", manejarEscape);
  }, [panel]);

  useEffect(() => {
    const anterior = ultimosPares.current;
    const conectado = !salio && connection === "conectado";
    ultimosPares.current = conectado ? pares : null;
    const previoLocal = ultimosMedios.current;
    const local = {
      camara: Boolean(videoLocal),
      microfono: Boolean(audioLocal),
    };
    ultimosMedios.current = salio ? null : local;
    if (salio) return;
    const avisos: string[] = [];
    if (previoLocal && previoLocal.camara !== local.camara)
      avisos.push(local.camara ? "Cámara activada." : "Cámara desactivada.");
    if (previoLocal && previoLocal.microfono !== local.microfono)
      avisos.push(
        local.microfono ? "Micrófono activado." : "Micrófono desactivado.",
      );
    for (const par of anterior && conectado ? pares : []) {
      const previo = anterior?.find((item) => item.socketId === par.socketId);
      if (!previo) continue;
      if (
        par.cameraEnabled !== null &&
        previo.cameraEnabled !== par.cameraEnabled
      )
        avisos.push(
          `Cámara de ${par.displayName} ${par.cameraEnabled ? "encendida" : "apagada"}.`,
        );
      if (
        par.microphoneEnabled !== null &&
        previo.microphoneEnabled !== par.microphoneEnabled
      )
        avisos.push(
          `Micrófono de ${par.displayName} ${par.microphoneEnabled ? "encendido" : "apagado"}.`,
        );
    }
    if (avisos.length) anunciar(avisos.join(" "));
  }, [anunciar, connection, pares, salio, videoLocal, audioLocal]);

  useEffect(() => {
    document.title = salio
      ? "Has salido de la sala | Study Room"
      : preview
        ? "Vista previa de sala | Study Room"
        : roomName && roomName !== "Sala de estudio"
          ? `${roomName} | Study Room`
          : "Sala | Study Room";
  }, [preview, roomName, salio]);

  useEffect(() => {
    const userUid = user?.uid;
    if (preview || !userUid) return;
    let active = true;
    getRooms()
      .then((rooms: SalaRespuesta[]) => {
        if (!active) return;
        const owned = rooms.find(
          (room) => room.id === id && room.ownerUid === userUid,
        );
        setHostRoom(owned ? { id: owned.id, uid: userUid } : null);
        if (owned) {
          setRoomName(owned.nombre);
          setEditName(owned.nombre);
        }
      })
      .catch(() => {
        if (active) setHostRoom(null);
      });
    return () => {
      active = false;
    };
  }, [id, preview, user?.uid]);

  useEffect(() => {
    if (!copyToast) return;
    const timeout = window.setTimeout(() => setCopyToast(null), 3000);
    return () => window.clearTimeout(timeout);
  }, [copyToast]);

  useEffect(() => {
    if (!avisoPresencia) return;
    const timeout = window.setTimeout(() => setAvisoPresencia(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [avisoPresencia]);

  function mergeUnique(existing: MensajeUI[], incoming: MensajeUI[]) {
    const ids = new Set(existing.map((message) => message.id));
    return [...existing, ...incoming.filter((message) => !ids.has(message.id))];
  }

  function guardarAvatarOverrides(updates: Map<string, string>) {
    const next = { roomId: id, values: updates };
    avatarOverridesRef.current = next;
    setAvatarOverrideState(next);
  }

  function actualizarCacheAvatar(uid: string, avatar: string) {
    const current =
      avatarOverridesRef.current.roomId === id
        ? avatarOverridesRef.current.values
        : new Map<string, string>();
    guardarAvatarOverrides(new Map(current).set(uid, avatar));
  }

  function aplicarAvatarOverrides(messages: MensajeUI[]) {
    const updates =
      avatarOverridesRef.current.roomId === id
        ? avatarOverridesRef.current.values
        : new Map<string, string>();
    return messages.map((message) => {
      const avatar = message.senderUid
        ? updates.get(message.senderUid)
        : undefined;
      return avatar ? { ...message, senderAvatar: avatar } : message;
    });
  }

  function salirPorSalaEliminada() {
    if (leavingRoomRef.current) return;
    leavingRoomRef.current = true;
    historialPendienteRef.current = null;
    liberarTodos();
    socketRef.current?.disconnect();
    if (user?.uid && id) eliminarSalaReciente(user.uid, id);
    setMessages([]);
    setDraft("");
    setSending(false);
    navigate("/panel", { replace: true, state: { roomDeleted: true } });
  }

  async function loadHistory() {
    const recibidosDuranteConsulta = new Set<string>();
    historialPendienteRef.current = recibidosDuranteConsulta;
    setHistoryState("cargando");
    setHistoryError("");
    try {
      const result = await getRoomMessages(id, 50);
      if (historialPendienteRef.current !== recibidosDuranteConsulta) return;
      setMessages((current) =>
        mergeUnique(
          aplicarAvatarOverrides(result.messages),
          current.filter(
            (message) =>
              message.temporal || recibidosDuranteConsulta.has(message.id),
          ),
        ),
      );
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
      setHistoryState("listo");
      window.requestAnimationFrame(() => {
        if (scrollRef.current)
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      });
    } catch (error) {
      if (historialPendienteRef.current !== recibidosDuranteConsulta) return;
      if (error instanceof ApiError && error.status === 404) {
        salirPorSalaEliminada();
        return;
      }
      setHistoryError(
        error instanceof ApiError
          ? error.detail.mensaje
          : "No pudimos recuperar el historial.",
      );
      setHistoryState("error");
    } finally {
      if (historialPendienteRef.current === recibidosDuranteConsulta)
        historialPendienteRef.current = null;
    }
  }

  useEffect(() => {
    if (!id || preview || salio) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadHistory();
    // El historial se recarga también al reconectar.
    return () => {
      historialPendienteRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, preview, salio, user?.uid]);

  useEffect(() => {
    if (!id || preview || !user || salio) return;
    const authenticatedUid = user.uid;
    leavingRoomRef.current = false;
    const controlSolicitudPantalla = solicitudPantallaRef.current;
    let active = true;
    let liberarWebRTC: (() => void) | undefined;
    let liberarAvatarUpdates: (() => void) | undefined;
    let reintento: number | undefined;
    let tiempoConexion: number | undefined;
    let tiempoIngreso: number | undefined;
    let tiempoToken: number | undefined;

    function cancelarTiempoConexion() {
      window.clearTimeout(tiempoConexion);
      tiempoConexion = undefined;
    }

    function cancelarTiempoIngreso() {
      window.clearTimeout(tiempoIngreso);
      tiempoIngreso = undefined;
    }

    function indicarError(
      message: string,
      tipo: "conexion" | "ingreso" = "conexion",
      preservarParticipantes = false,
    ) {
      participantJoinPendingRef.current = false;
      setRoomError(message);
      setConnectionFailure(tipo);
      setConnection("error");
      if (!preservarParticipantes) {
        setParticipantsError(message);
        setParticipantsState("error");
      }
    }

    function marcarMensajePendiente() {
      const huboFallido = enviandoRef.current;
      enviandoRef.current = false;
      setMessages((current) =>
        current.map((message) =>
          message.estado === "enviando"
            ? { ...message, estado: "fallido" }
            : message,
        ),
      );
      setSending(false);
      if (huboFallido) anunciar("No se pudo enviar tu mensaje.", "assertive");
    }

    async function connect() {
      const realtimeUrl = import.meta.env.VITE_REALTIME_URL;
      if (!realtimeUrl) {
        indicarError("El servicio de tiempo real no está configurado.");
        return;
      }
      let tokenTimedOut = false;
      const token = await Promise.race([
        getIdToken().catch(() => null),
        new Promise<null>((resolve) => {
          tiempoToken = window.setTimeout(() => {
            tokenTimedOut = true;
            resolve(null);
          }, TIMEOUT_CONEXION_MS);
        }),
      ]);
      window.clearTimeout(tiempoToken);
      tiempoToken = undefined;
      if (!active || leavingRoomRef.current) return;
      if (!token) {
        return indicarError(
          tokenTimedOut
            ? "La validación de tu sesión tardó demasiado. Inténtalo nuevamente."
            : "Tu sesión no es válida. Inicia sesión de nuevo.",
        );
      }

      const socket: SocketSala = io(realtimeUrl, {
        autoConnect: false,
        auth: { token },
        transports: ["websocket", "polling"],
        timeout: TIMEOUT_CONEXION_MS,
      });
      socketRef.current = socket;
      liberarWebRTC = vincularWebRTC(socket, id, mostrarErrorMultimedia);

      let algunaAdmision = false;
      let admisionActual = false;
      let renovando = false;
      let renovacionIntentada = false;
      let demoraReintento = 1000;

      liberarAvatarUpdates = subscribeToAvatarUpdates(async (update) => {
        if (update.uid !== authenticatedUid) {
          return {
            ok: false,
            code: "UID_MISMATCH",
            message: "La identidad del avatar no coincide con la sesión.",
          };
        }
        if (!active || !socket.connected || !admisionActual) {
          return {
            ok: false,
            code: "SOCKET_NOT_READY",
            message: "No hay una sala conectada para notificar el avatar.",
          };
        }
        try {
          return await socket
            .timeout(5000)
            .emitWithAck("avatar:update", { avatar: update.avatar });
        } catch {
          return {
            ok: false,
            code: "AVATAR_UPDATE_TIMEOUT",
            message:
              "El perfil se guardó, pero el servidor no confirmó la sincronización. Se recuperará al reconectar.",
          };
        }
      });

      function cancelarReintento() {
        window.clearTimeout(reintento);
        reintento = undefined;
      }

      function programarTimeoutConexion() {
        cancelarTiempoConexion();
        tiempoConexion = window.setTimeout(() => {
          tiempoConexion = undefined;
          if (!active || leavingRoomRef.current || socket.connected) return;
          indicarError(
            "Comprueba tu conexión a Internet e inténtalo nuevamente.",
            "conexion",
            algunaAdmision,
          );
        }, TIMEOUT_CONEXION_MS);
      }

      function programarTimeoutIngreso() {
        cancelarTiempoIngreso();
        tiempoIngreso = window.setTimeout(() => {
          tiempoIngreso = undefined;
          if (
            !active ||
            leavingRoomRef.current ||
            !participantJoinPendingRef.current
          )
            return;
          participantJoinPendingRef.current = false;
          indicarError(
            "La sala no confirmó el ingreso a tiempo. Comprueba tu conexión e inténtalo nuevamente.",
            "ingreso",
            algunaAdmision,
          );
        }, TIMEOUT_CONEXION_MS);
      }

      function solicitarIngreso() {
        if (
          !active ||
          leavingRoomRef.current ||
          !socket.connected ||
          participantJoinPendingRef.current ||
          admisionActual
        )
          return;
        cancelarTiempoConexion();
        setConnection(algunaAdmision ? "reconectando" : "conectando");
        setConnectionFailure(null);
        setRoomError("");
        participantJoinPendingRef.current = true;
        if (!algunaAdmision) {
          setParticipantsError("");
          setParticipantsState("cargando");
        }
        programarTimeoutIngreso();
        socket.emit("room:join", { roomId: id });
      }

      function reintentar() {
        if (!active || leavingRoomRef.current || renovando) return;
        cancelarTiempoIngreso();
        cancelarTiempoConexion();
        setRoomError("");
        setConnectionFailure(null);
        setConnection(algunaAdmision ? "reconectando" : "conectando");
        if (!algunaAdmision) {
          setParticipantsError("");
          setParticipantsState("cargando");
        }
        if (socket.connected) {
          solicitarIngreso();
        } else {
          programarTimeoutConexion();
          if (!socket.active) socket.connect();
        }
      }

      function programarReintento() {
        if (reintento !== undefined) return;
        reintento = window.setTimeout(() => {
          reintento = undefined;
          reintentar();
        }, demoraReintento);
        demoraReintento = Math.min(demoraReintento * 2, 10000);
      }

      async function renovarSesion() {
        if (renovando || !active || leavingRoomRef.current) return;
        cancelarReintento();
        cancelarTiempoConexion();
        cancelarTiempoIngreso();
        if (renovacionIntentada) {
          return indicarError(
            "Tu sesión no es válida. Inicia sesión de nuevo.",
            "conexion",
            algunaAdmision,
          );
        }
        renovacionIntentada = true;
        renovando = true;
        socket.disconnect();
        setConnection("reconectando");
        let tokenTimedOut = false;
        try {
          const vigente = await Promise.race([
            user?.getIdToken(true) ?? Promise.resolve(null),
            new Promise<null>((resolve) => {
              tiempoToken = window.setTimeout(() => {
                tokenTimedOut = true;
                resolve(null);
              }, TIMEOUT_CONEXION_MS);
            }),
          ]);
          window.clearTimeout(tiempoToken);
          tiempoToken = undefined;
          if (!active || leavingRoomRef.current) return;
          if (!vigente) {
            return indicarError(
              tokenTimedOut
                ? "La validación de tu sesión tardó demasiado. Inténtalo nuevamente."
                : "Tu sesión no es válida. Inicia sesión de nuevo.",
              "conexion",
              algunaAdmision,
            );
          }
          socket.auth = { token: vigente };
          programarTimeoutConexion();
          socket.connect();
        } catch {
          if (active && !leavingRoomRef.current) {
            indicarError(
              "No pudimos renovar tu sesión. Inicia sesión de nuevo.",
              "conexion",
              algunaAdmision,
            );
          }
        } finally {
          window.clearTimeout(tiempoToken);
          tiempoToken = undefined;
          renovando = false;
        }
      }

      reintentarIngresoRef.current = () => {
        cancelarReintento();
        renovacionIntentada = false;
        reintentar();
      };

      socket.on("connect", () => {
        setSocketIdLocal(socket.id ?? "");
        cancelarTiempoConexion();
        solicitarIngreso();
      });

      socket.on("disconnect", () => {
        controlSolicitudPantalla.version++;
        setSocketIdLocal("");
        admisionActual = false;
        setAvisoPresencia(null);
        if (capturaPantallaRef.current)
          void detenerPantallaRef.current?.("lost", false);
        if (leavingRoomRef.current) return;
        cancelarTiempoIngreso();
        participantJoinPendingRef.current = false;
        marcarMensajePendiente();
        setConnection(algunaAdmision ? "reconectando" : "conectando");
        if (algunaAdmision) {
          anunciar("Se perdió la conexión. Intentando reconectar.", "assertive");
        }
        setConnectionFailure(null);
        setRoomError("");
        if (!algunaAdmision) {
          setParticipantsError("");
          setParticipantsState("cargando");
        }
        if (!renovando) programarTimeoutConexion();
      });

      socket.on("room:joined", (payload) => {
        if (payload.roomId !== id || leavingRoomRef.current) return;
        cancelarTiempoConexion();
        cancelarTiempoIngreso();
        const desde = Date.now();
        setInicioSesion((actual) =>
          actual?.id === id ? actual : { id, desde },
        );
        setRoomName(payload.roomName);
        setEditName(payload.roomName);
        if (user?.uid)
          guardarSalaReciente(user.uid, {
            id: payload.roomId,
            nombre: payload.roomName,
          });
        setConnection("conectado");
        setConnectionFailure(null);
        setRoomError("");
        setParticipants(
          payload.onlineUsers.map((participant) => ({
            ...participant,
            online: true,
          })),
        );
        guardarAvatarOverrides(
          new Map(
            payload.onlineUsers.flatMap((participant) =>
              participant.avatar
                ? [[participant.uid, participant.avatar] as const]
                : [],
            ),
          ),
        );
        setMessages((current) => aplicarAvatarOverrides(current));
        participantJoinPendingRef.current = false;
        setParticipantsError("");
        setParticipantsState("listo");
        cancelarReintento();
        demoraReintento = 1000;
        renovacionIntentada = false;
        if (!admisionActual && algunaAdmision) {
          void loadHistory();
          anunciar("Conexión restablecida.");
        } else if (!algunaAdmision) {
          const total = payload.onlineUsers.length;
          anunciar(
            `Te uniste a la sala ${payload.roomName}. ${total} ${total === 1 ? "participante" : "participantes"} en línea.`,
          );
        }
        admisionActual = true;
        algunaAdmision = true;
      });

      socket.on("screen:state", (payload) => {
        if (payload.roomId !== id) return;
        const anterior = presentadorPantallaRef.current;
        actualizarPresentadorPantalla(payload.presenter);
        setErrorPantalla("");

        if (payload.reason === "started" && payload.presenter) {
          const mensaje =
            payload.presenter.socketId === socket.id
              ? "Estás presentando tu pantalla."
              : `${payload.presenter.displayName || "Un participante"} está presentando su pantalla.`;
          anunciar(mensaje);
        } else if (payload.reason === "stopped") {
          const mensaje = "Presentación finalizada. Cuadrícula restaurada.";
          setAvisoPantalla(mensaje);
          if (anterior?.socketId !== socket.id) anunciar(mensaje);
        } else if (payload.reason === "lost") {
          const mensaje = "Se perdió la transmisión de pantalla.";
          setAvisoPantalla(mensaje);
          if (anterior?.socketId !== socket.id) anunciar(mensaje);
        } else if (
          payload.reason === "left" ||
          payload.reason === "disconnected"
        ) {
          const nombre = anterior?.displayName || "El presentador";
          const mensaje = `${nombre} dejó de compartir la pantalla.`;
          setAvisoPantalla(mensaje);
          anunciar(mensaje);
        }

        if (
          anterior?.socketId === socket.id &&
          !payload.presenter &&
          capturaPantallaRef.current
        ) {
          void detenerPantallaRef.current?.(
            payload.reason === "lost" ? "lost" : "stopped",
            false,
          );
        }
      });

      socket.on(
        "room:updated",
        (payload: { roomId: string; roomName: string }) => {
          if (payload.roomId !== id) return;
          setRoomName(payload.roomName);
          setEditName(payload.roomName);
          if (user?.uid)
            guardarSalaReciente(user.uid, {
              id: payload.roomId,
              nombre: payload.roomName,
            });
          anunciar(`El nombre de la sala cambió a ${payload.roomName}.`);
        },
      );

      socket.on("room:error", (payload) => {
        if (payload.roomId && payload.roomId !== id) return;
        if (ERRORES_MULTIMEDIA.has(payload.code)) {
          mostrarErrorMultimedia(
            payload.message,
            payload.code === "INVALID_SIGNAL_TARGET",
          );
          return;
        }
        if (payload.code === "ROOM_NOT_FOUND") {
          cancelarTiempoIngreso();
          salirPorSalaEliminada();
        } else if (payload.code === "INVALID_TOKEN") {
          cancelarTiempoIngreso();
          void renovarSesion();
        } else if (participantJoinPendingRef.current) {
          cancelarTiempoIngreso();
          const mensaje =
            payload.code === "AUTH_UNAVAILABLE"
              ? "El servicio de tiempo real no está disponible. Inténtalo nuevamente."
              : payload.message || "No pudimos ingresar a la sala.";
          indicarError(mensaje, "ingreso", algunaAdmision);
          if (payload.code === "AUTH_UNAVAILABLE") programarReintento();
        } else {
          marcarMensajePendiente();
        }
      });

      socket.on("room:deleted", (payload: { roomId: string }) => {
        if (payload.roomId !== id) return;
        solicitudPantallaRef.current.version++;
        if (capturaPantallaRef.current)
          void detenerPantallaRef.current?.("lost", false);
        salirPorSalaEliminada();
      });

      socket.on("avatar:updated", (payload) => {
        if (
          typeof payload.uid !== "string" ||
          payload.uid.length === 0 ||
          typeof payload.avatar !== "string" ||
          payload.avatar.length === 0 ||
          payload.avatar.length > 2048
        ) {
          return;
        }
        const update = { uid: payload.uid, avatar: payload.avatar };
        actualizarCacheAvatar(update.uid, update.avatar);
        setMessages((current) => updateMessageAvatars(current, update));
        setParticipants((current) => updateUserAvatars(current, update));
        actualizarAvatarPar(update.uid, update.avatar);
      });

      socket.on("message:new", (message: MensajeSala) => {
        if (message.roomId !== id) return;
        historialPendienteRef.current?.add(message.id);
        const messageActualizado = message.senderUid
          ? {
              ...message,
              senderAvatar:
                (avatarOverridesRef.current.roomId === id
                  ? avatarOverridesRef.current.values.get(message.senderUid)
                  : undefined) ||
                message.senderAvatar,
            }
          : message;
        setMessages((current) => {
          const persistedIndex = current.findIndex(
            (item) =>
              item.temporal &&
              item.estado === "enviando" &&
              item.senderUid === messageActualizado.senderUid &&
              item.content === messageActualizado.content,
          );
          const reconciled =
            persistedIndex >= 0
              ? current.map((item, index) =>
                  index === persistedIndex ? messageActualizado : item,
                )
              : mergeUnique(current, [messageActualizado]);
          return reconciled;
        });
        setSending(false);
        if (!nearBottomRef.current) setNewMessages(true);
        if (!leavingRoomRef.current && message.senderUid !== user?.uid) {
          const autor = message.senderName?.trim() || "Un participante";
          anunciar(`Nuevo mensaje de ${autor}: ${message.content}`);
        }
      });

      socket.on(
        "presence:update",
        (payload: {
          roomId: string;
          uid: string;
          displayName: string;
          avatar?: string | null;
          status: "online" | "offline";
        }) => {
          if (payload.roomId !== id) return;
          const avatar = payload.avatar;
          if (payload.status === "online" && avatar) {
            actualizarCacheAvatar(payload.uid, avatar);
            setMessages((current) =>
              updateMessageAvatars(current, {
                uid: payload.uid,
                avatar,
              }),
            );
          }
          if (
            admisionActual &&
            !leavingRoomRef.current &&
            payload.uid !== user?.uid
          ) {
            const entro = payload.status === "online";
            const nombre = payload.displayName.trim() || "Un participante";
            const textoPresencia = `${nombre} ${entro ? "se unió a la sala" : "salió de la sala"}`;
            setAvisoPresencia({
              roomId: id,
              entro,
              mensaje: textoPresencia,
            });
            anunciar(`${textoPresencia}.`);
          }
          setParticipants((current) => {
            if (payload.status === "online") {
              const exists = current.some(
                (participant) => participant.uid === payload.uid,
              );
              return exists
                ? current.map((participant) =>
                    participant.uid === payload.uid
                      ? {
                          ...participant,
                          displayName: payload.displayName,
                          avatar: payload.avatar ?? participant.avatar,
                          online: true,
                        }
                      : participant,
                  )
                : [
                    ...current,
                    {
                      uid: payload.uid,
                      displayName: payload.displayName,
                      avatar: payload.avatar,
                      online: true,
                    },
                  ];
            }
            return current.filter(
              (participant) => participant.uid !== payload.uid,
            );
          });
        },
      );

      socket.on("connect_error", (error) => {
        if (error.message === "INVALID_TOKEN") {
          void renovarSesion();
          return;
        }
        if (error.message === "AUTH_UNAVAILABLE") programarReintento();
      });

      programarTimeoutConexion();
      socket.connect();
    }

    void connect();
    return () => {
      active = false;
      controlSolicitudPantalla.version++;
      if (capturaPantallaRef.current)
        void detenerPantallaRef.current?.("lost", false);
      window.clearTimeout(reintento);
      window.clearTimeout(tiempoToken);
      limpiarErrorMultimediaTimeout();
      cancelarTiempoConexion();
      cancelarTiempoIngreso();
      reintentarIngresoRef.current = null;
      participantJoinPendingRef.current = false;
      liberarWebRTC?.();
      liberarAvatarUpdates?.();
      const socket = socketRef.current;
      if (socket) {
        if (socket.connected) socket.emit("room:leave", { roomId: id });
        socket.removeAllListeners();
        socket.disconnect();
      }
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, preview, salio, intentoConexion, user?.uid]);

  useEffect(() => {
    if (nearBottomRef.current && messages.length) {
      window.requestAnimationFrame(() => {
        if (scrollRef.current)
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      });
      setNewMessages(false);
    }
  }, [messages.length]);

  async function loadOlder() {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError("");
    const container = scrollRef.current;
    const oldHeight = container?.scrollHeight ?? 0;
    try {
      const result = await getRoomMessages(id, 50, nextCursor);
      setMessages((current) =>
        mergeUnique(aplicarAvatarOverrides(result.messages), current),
      );
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
      window.requestAnimationFrame(() => {
        if (container) container.scrollTop = container.scrollHeight - oldHeight;
      });
    } catch (error) {
      setOlderError(
        error instanceof ApiError
          ? error.detail.mensaje
          : "No pudimos cargar mensajes anteriores.",
      );
    } finally {
      setLoadingOlder(false);
    }
  }

  function sendMessage(event: FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || connection !== "conectado" || sending) return;
    const socket = socketRef.current;
    if (!socket?.connected) return;

    const temporal: MensajeUI = {
      id: `temporal-${crypto.randomUUID()}`,
      roomId: id,
      senderUid: user?.uid ?? null,
      senderName: user?.displayName || user?.email?.split("@")[0] || "Tú",
      content,
      createdAt: new Date().toISOString(),
      temporal: true,
      estado: "enviando",
    };
    setMessages((current) => [...current, temporal]);
    setDraft("");
    setSending(true);
    socket.emit("message:send", { roomId: id, content });
    chatInputRef.current?.focus();
  }

  function retryMessage(message: MensajeUI) {
    if (connection !== "conectado" || sending) return;
    const socket = socketRef.current;
    if (!socket?.connected) return;
    setMessages((current) =>
      current.map((item) =>
        item.id === message.id ? { ...item, estado: "enviando" } : item,
      ),
    );
    setSending(true);
    socket.emit("message:send", { roomId: id, content: message.content });
  }

  function scrollToLatest() {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    nearBottomRef.current = true;
    setNewMessages(false);
    scrollRef.current.focus({ preventScroll: true });
  }

  function retryParticipants() {
    if (!reintentarIngresoRef.current) {
      const yaIngreso = inicioSesion?.id === id;
      setConnection(yaIngreso ? "reconectando" : "conectando");
      setConnectionFailure(null);
      setRoomError("");
      if (!yaIngreso) {
        setParticipantsError("");
        setParticipantsState("cargando");
      }
      setIntentoConexion((intento) => intento + 1);
      return;
    }
    reintentarIngresoRef.current();
  }

  function handleScroll() {
    const container = scrollRef.current;
    if (!container) return;
    const distance =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    nearBottomRef.current = distance < 120;
    if (nearBottomRef.current) setNewMessages(false);
  }

  async function saveRoom(event: FormEvent) {
    event.preventDefault();
    const limpio = editName.trim();
    setEditError("");
    if (!limpio) {
      setEditError("Escribe un nombre para la sala.");
      document.getElementById("editar-sala-nombre")?.focus();
      return;
    }
    if (limpio.length > 50) {
      setEditError("El nombre no puede superar 50 caracteres.");
      document.getElementById("editar-sala-nombre")?.focus();
      return;
    }
    setSavingRoom(true);
    try {
      const updated = await updateRoom(id, limpio);
      setRoomName(updated.nombre);
      setEditName(updated.nombre);
      setEditOpen(false);
      setSuccess("Nombre de la sala actualizado.");
    } catch (error) {
      setEditError(
        error instanceof ApiError
          ? (error.detail.campos?.nombre ?? error.detail.mensaje)
          : "No pudimos guardar los cambios.",
      );
    } finally {
      setSavingRoom(false);
    }
  }

  async function confirmDeleteRoom() {
    setDeletingRoom(true);
    setDeleteError("");
    try {
      await deleteRoom(id);
      leavingRoomRef.current = true;
      historialPendienteRef.current = null;
      liberarTodos();
      navigate("/panel", {
        replace: true,
        state: { roomDeleted: true, deletedByOwner: true },
      });
    } catch (error) {
      setDeleteError(
        error instanceof ApiError
          ? error.detail.mensaje
          : "No pudimos eliminar la sala.",
      );
      setDeletingRoom(false);
    }
  }

  async function copyRoomId(mensaje = "ID de la sala copiado.") {
    setSuccess("");
    const roomId = id || (preview ? "ALGEBRA" : "");
    if (!roomId) {
      const error = "No se pudo copiar el ID de la sala.";
      setCopyToast({ tipo: "error", mensaje: error });
      anunciar(error, "assertive");
      return;
    }
    try {
      await navigator.clipboard.writeText(roomId);
      setCopyToast({ tipo: "success", mensaje });
      anunciar(mensaje);
    } catch {
      const error = "No se pudo copiar. Comprueba los permisos del navegador.";
      setCopyToast({ tipo: "error", mensaje: error });
      anunciar(error, "assertive");
    }
  }

  async function leaveRoom() {
    leavingRoomRef.current = true;
    solicitudPantallaRef.current.version++;
    await detenerPantallaRef.current?.("stopped", true);
    historialPendienteRef.current = null;
    liberarTodos();
    const socket = socketRef.current;
    if (socket?.connected) socket.emit("room:leave", { roomId: id });
    socket?.disconnect();
    setLeaveOpen(false);
    setInicioSesion(null);
    setSending(false);
    setSalio(true);
  }

  function reingresar() {
    setConnection(preview ? "conectado" : "conectando");
    setParticipantsState(preview ? "listo" : "cargando");
    setRoomError("");
    setSalio(false);
  }

  function cerrarPanel() {
    setPanel(null);
    botonPanelRef.current?.focus();
  }

  function alternarPanel(
    destino: "chat" | "participantes",
    boton: HTMLButtonElement,
  ) {
    if (panel === destino) return cerrarPanel();
    botonPanelRef.current = boton;
    setPanel(destino);
  }

  const ownMessage = (message: MensajeUI) =>
    preview
      ? message.senderUid === "preview-user"
      : Boolean(user?.uid && message.senderUid === user.uid);

  const formatTime = (value: string) =>
    new Intl.DateTimeFormat("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  const sameLocalDay = (first: Date, second: Date) =>
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate();
  const formatMessageDate = (value: string) => {
    const date = new Date(value);
    const today = new Date();
    if (sameLocalDay(date, today)) return "Hoy";
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (sameLocalDay(date, yesterday)) return "Ayer";
    return new Intl.DateTimeFormat("es-CO", { dateStyle: "long" }).format(date);
  };
  const displayedRoomId = id || (preview ? "ALGEBRA" : "");
  const connectionLabel =
    connection === "conectado"
      ? "Conectado"
      : connection === "reconectando"
        ? "Reconectando…"
        : connection === "conectando"
          ? "Conectando…"
          : "Sin conexión";
  const connectionTone =
    connection === "conectado"
      ? "text-emerald-400"
      : connection === "error"
        ? "text-red-400"
        : "text-amber-400";
  const connectionDotTone =
    connection === "conectado"
      ? "bg-emerald-400"
      : connection === "error"
        ? "bg-red-400"
        : "bg-amber-400";
  const perfilLocal =
    profileSummary && user?.uid === profileSummary.uid ? profileSummary : null;
  const nombreLocal =
    perfilLocal?.username ||
    user?.displayName ||
    (preview ? PARTICIPANTES_PREVIEW[0].displayName : "Tú");
  const avatarLocal = user?.uid
    ? resolveAvatar(user.uid, avatarOverrides, perfilLocal?.avatar || user.photoURL)
    : perfilLocal?.avatar || user?.photoURL;
  const medios = { camara, microfono };
  const solicitandoMedios = DISPOSITIVOS.some(
    (dispositivo) => medios[dispositivo].estado === "solicitando",
  );
  const sinMedios = !videoLocal && !audioLocal;
  const fallos = DISPOSITIVOS.flatMap((dispositivo) => {
    const fallo = medios[dispositivo];
    return fallo.estado === "error" && fallo !== erroresVistos[dispositivo]
      ? [{ dispositivo, fallo }]
      : [];
  });
  const primerFallo = fallos[0];
  const fallosDelModal = fallos.filter(
    ({ fallo }) => fallo.tipo === primerFallo?.fallo.tipo,
  );
  const nombreDispositivos = (lista: readonly Dispositivo[]) =>
    lista.length > 1
      ? "cámara y micrófono"
      : lista[0] === "camara"
        ? "cámara"
        : "micrófono";
  const nombreSolicitud = nombreDispositivos(avisoPermisos ?? []);
  const nombreFallo = nombreDispositivos(
    fallosDelModal.map(({ dispositivo }) => dispositivo),
  );
  const tipoFallo = primerFallo?.fallo.tipo;

  function activarMedios(dispositivos: readonly Dispositivo[]) {
    for (const dispositivo of dispositivos) {
      permisosExplicados.current.add(dispositivo);
      if (medios[dispositivo].estado !== "activo") void alternar(dispositivo);
    }
  }

  function solicitarMedios(dispositivos: readonly Dispositivo[]) {
    if (dispositivos.some((item) => !permisosExplicados.current.has(item)))
      setAvisoPermisos(dispositivos);
    else activarMedios(dispositivos);
  }

  function descartarFallos() {
    setErroresVistos((actual) => ({
      ...actual,
      ...Object.fromEntries(
        fallosDelModal.map(({ dispositivo, fallo }) => [dispositivo, fallo]),
      ),
    }));
  }

  const admitido = preview || inicioSesion?.id === id;
  useEffect(() => {
    if (!admitido || !sinMedios || solicitandoMedios) return;
    const timeout = window.setTimeout(
      () => setAvisoActivarMediosVisible(false),
      5000,
    );
    return () => window.clearTimeout(timeout);
  }, [admitido, sinMedios, solicitandoMedios]);

  const totalTarjetas = pares.length + 1;
  const hayPresentadorPantalla = Boolean(presentadorPantalla);
  const presentacionLocal = Boolean(
    presentadorPantalla && presentadorPantalla.socketId === socketIdLocal,
  );
  const bloquearCamaraPorPresentacion =
    presentacionLocal || camaraPausadaPorPantalla || Boolean(capturaPantalla);
  const parPresentador = presentadorPantalla
    ? pares.find((par) => par.socketId === presentadorPantalla.socketId)
    : undefined;
  const streamPresentado = presentacionLocal
    ? capturaPantalla
    : (parPresentador?.stream ?? null);
  const nombrePresentador = presentacionLocal
    ? "Tú"
    : presentadorPantalla?.displayName.trim() || "Un participante";
  const pantallaDisponible =
    window.isSecureContext &&
    typeof navigator.mediaDevices?.getDisplayMedia === "function";
  const ayudaPantalla = !pantallaDisponible
    ? !window.isSecureContext
      ? "Compartir pantalla requiere una conexión segura (HTTPS) o abrir la sala en localhost."
      : "Este navegador no permite compartir pantalla. Puedes seguir usando la cámara, el micrófono y el chat."
    : preview
      ? "La vista previa no comparte pantalla; abre una sala conectada para usar esta función."
      : presentadorPantalla && !presentacionLocal
        ? `${nombrePresentador} ya está presentando. Podrás compartir cuando termine.`
        : connection !== "conectado"
          ? "Conéctate a la sala para compartir pantalla."
          : "";

  const tarjetasParticipantes = (
    <>
      <TarjetaParticipante
        nombre={nombreLocal === "Tú" ? "Tú" : `${nombreLocal} (Tú)`}
        avatar={avatarLocal}
        stream={videoLocal}
        hablando={hablando}
        camara={camara.estado === "activo" && !camaraPausadaPorPantalla}
        microfono={microfono.estado === "activo"}
        anfitrion={owner}
        estado={solicitandoMedios ? "Solicitando acceso…" : undefined}
        camaraPausada={camaraPausadaPorPantalla}
        local
        className={
          presentadorPantalla
            ? "h-28 w-auto min-w-0 md:h-auto md:w-full md:shrink-0"
            : ""
        }
      />
      {pares.map((par) => {
        const otraConexion = par.uid === user?.uid;
        const fallo = par.estado === "failed" || par.estado === "disconnected";
        const compartiendo = presentadorPantalla?.socketId === par.socketId;
        return (
          <TarjetaParticipante
            key={par.socketId}
            nombre={
              otraConexion ? `${nombreLocal} (otra conexión)` : par.displayName
            }
            avatar={
              resolveAvatar(
                par.uid,
                avatarOverrides,
                otraConexion ? avatarLocal : par.avatar,
              )
            }
            stream={par.stream}
            camara={par.cameraEnabled}
            microfono={par.microphoneEnabled}
            estado={
              fallo
                ? "Fallo de conexión"
                : par.estado === "connected"
                  ? undefined
                  : "Conectando…"
            }
            reintentar={fallo ? () => reintentarPar(par.socketId) : undefined}
            compartiendoPantalla={compartiendo}
            className={
              presentadorPantalla
                ? "h-28 w-auto min-w-0 md:h-auto md:w-full md:shrink-0"
                : ""
            }
          />
        );
      })}
    </>
  );

  useEffect(() => {
    const viewport = gridViewportRef.current;
    const grid = gridRef.current;
    if (!admitido || !viewport || !grid) return;
    const measuredViewport: HTMLDivElement = viewport;
    const measuredGrid: HTMLDivElement = grid;

    function actualizarDistribucion() {
      const ancho = measuredViewport.clientWidth;
      const alto = measuredViewport.clientHeight;
      if (!ancho || !alto) return;

      const estilos = window.getComputedStyle(measuredGrid);
      const espacioX = Number.parseFloat(estilos.columnGap) || 0;
      const espacioY = Number.parseFloat(estilos.rowGap) || 0;
      const siguiente = calcularDistribucionCuadricula(
        ancho,
        alto,
        totalTarjetas,
        espacioX,
        espacioY,
      );
      setDistribucionCuadricula((actual) =>
        actual.columnas === siguiente.columnas &&
        actual.ancho === siguiente.ancho &&
        actual.alto === siguiente.alto &&
        actual.cabe === siguiente.cabe
          ? actual
          : siguiente,
      );
    }

    const observador = new ResizeObserver(actualizarDistribucion);
    observador.observe(measuredViewport);
    const frame = window.requestAnimationFrame(actualizarDistribucion);
    return () => {
      window.cancelAnimationFrame(frame);
      observador.disconnect();
    };
  }, [admitido, totalTarjetas, hayPresentadorPantalla]);

  useEffect(() => {
    if (!avisoPantalla) return;
    const timeout = window.setTimeout(() => setAvisoPantalla(""), 4000);
    return () => window.clearTimeout(timeout);
  }, [avisoPantalla]);

  if (salio)
    return (
      <section
        key="confirmacion-salida"
        className="sala-page grid min-h-0 flex-1 place-items-center overflow-y-auto bg-[var(--sala-fondo)] p-4"
      >
        <div className="w-full max-w-md rounded-xl border border-[var(--sala-borde)] bg-[var(--sala-panel)] p-6 text-center sm:p-8">
          <span className="mx-auto grid size-14 place-items-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-300">
            <IconoSalaUX nombre="waving_hand" />
          </span>
          <h1 className="mt-4 text-xl font-bold text-white">
            Has salido de la sala
          </h1>
          <p id="resumen-salida-sala" className="mt-2 text-sm text-slate-300">
            Tu cámara y micrófono se han detenido y dejaste de aparecer para los
            demás participantes de <strong>{roomName}</strong>.
          </p>
          <div className="my-4 flex flex-wrap justify-center gap-3 rounded-lg border border-[var(--sala-borde)] bg-[var(--sala-fondo)] p-3 text-xs text-slate-300">
            <span>
              <IconoSalaUX nombre="videocam_off" /> Cámara detenida
            </span>
            <span>
              <IconoSalaUX nombre="mic_off" /> Micrófono detenido
            </span>
          </div>
          <Button
            ref={reingresoRef}
            aria-describedby="resumen-salida-sala"
            onClick={reingresar}
            className="min-h-12 w-full sm:w-auto"
          >
            Reingresar a la sala
          </Button>
          <Button
            variant="secondary"
            onClick={() => navigate("/panel", { replace: true })}
            className="mt-2 min-h-12 w-full sm:ml-2 sm:mt-0 sm:w-auto"
          >
            Volver al panel
          </Button>
        </div>
      </section>
    );

  return (
    <section
      key="sala-activa"
      className="sala-page flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden bg-[var(--sala-fondo)]"
    >
      <a
        href="#contenido-sala"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-[#2563eb] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Saltar al contenido
      </a>
      {copyToast && (
        <div
          aria-hidden="true"
          className={`fixed right-4 top-4 z-[60] w-80 max-w-[calc(100vw-2rem)] rounded-lg border p-4 text-sm shadow-2xl ${
            copyToast.tipo === "error"
              ? "border-red-500/40 bg-[#111c2f] text-red-200"
              : "border-emerald-500/40 bg-[#111c2f] text-emerald-200"
          }`}
        >
          {copyToast.mensaje}
        </div>
      )}
      {avisoPantalla && (
        <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-3 z-[60] flex w-[calc(100%-1.5rem)] max-w-sm items-center gap-2 rounded-lg border border-blue-500/35 bg-blue-950/95 px-3 py-2 text-sm text-blue-100 shadow-xl md:bottom-5 md:right-4">
          <IconoSalaUX nombre="info" className="shrink-0 text-blue-300" />
          <span className="min-w-0 flex-1">{avisoPantalla}</span>
          <button
            type="button"
            aria-label="Cerrar aviso de presentación"
            onClick={() => {
              setAvisoPantalla("");
              enfocarContenidoSala();
            }}
            className="grid size-8 shrink-0 place-items-center rounded-md text-slate-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            <IconoSalaUX nombre="close" />
          </button>
        </div>
      )}
      <div id="a11y-announcer" className="sr-only">
        <span ref={anunciadorPoliteARef} role="status" aria-live="polite" aria-atomic="true" />
        <span ref={anunciadorPoliteBRef} role="status" aria-live="polite" aria-atomic="true" />
        <span ref={anunciadorAssertiveARef} role="alert" aria-live="assertive" aria-atomic="true" />
        <span ref={anunciadorAssertiveBRef} role="alert" aria-live="assertive" aria-atomic="true" />
      </div>
      {avisoPresencia?.roomId === id && (
        <p
          aria-hidden="true"
          className={`pointer-events-none fixed right-3 top-24 z-[60] flex w-[calc(100%-1.5rem)] max-w-xs items-center gap-2 rounded-md border bg-[var(--sala-panel)] px-3 py-2 text-sm text-white shadow-lg md:right-4 md:top-[4.5rem] ${
            avisoPresencia.entro
              ? "border-emerald-600/60"
              : "border-blue-500/55"
          }`}
        >
          <IconoSalaUX
            nombre={avisoPresencia.entro ? "check_circle" : "info"}
            className={
              avisoPresencia.entro ? "text-emerald-400" : "text-blue-300"
            }
          />
          <span className="min-w-0 wrap-anywhere">
            {avisoPresencia.mensaje}
          </span>
        </p>
      )}
      <header
        className={`shrink-0 border-b border-[var(--sala-borde)] bg-[var(--sala-fondo)] ${panel ? "max-md:hidden" : ""}`}
      >
        <div className="flex min-w-0 items-center gap-2 px-3 py-1.5 md:gap-3 md:px-5">
          <Button
            variant="secondary"
            onClick={() => setLeaveOpen(true)}
            className="!min-h-10 shrink-0 !px-2 !text-xs md:!px-3"
          >
            <IconoSalaUX nombre="arrow_back" />
            <span>
              Volver<span className="hidden md:inline"> al panel</span>
            </span>
          </Button>
          <h1
            className="min-w-0 truncate text-sm font-bold text-white md:text-lg"
            title={roomName}
          >
            {roomName}
          </h1>
          <div className="hidden min-w-0 items-center gap-2 md:flex">
            <div className="flex min-w-0 items-center gap-2 rounded border border-[var(--sala-borde)] bg-[var(--sala-panel)] px-2 py-0.5">
              <span className="truncate font-mono text-xs text-slate-300">
                ID: <b className="text-white">{displayedRoomId}</b>
              </span>
              <button
                type="button"
                onClick={() => void copyRoomId("ID copiado")}
                className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded px-1.5 py-1 text-xs text-blue-300 hover:text-white"
              >
                <IconoSalaUX nombre="content_copy" /> Copiar ID
                <span className="sr-only"> de la sala</span>
              </button>
            </div>
            {owner && (
              <>
                <Button
                  variant="secondary"
                  className="!px-2 !py-1 !text-xs"
                  onClick={() => setEditOpen(true)}
                >
                  <IconoSalaUX nombre="edit" className="text-blue-300" /> Editar
                  sala
                </Button>
                <Button
                  variant="secondary"
                  className="!border-red-500/40 !bg-red-950/40 !px-2 !py-1 !text-xs !text-red-300"
                  onClick={() => setDeleteOpen(true)}
                >
                  Eliminar sala
                </Button>
              </>
            )}
          </div>
          <span className="ml-auto shrink-0 rounded border border-[var(--sala-borde)] bg-[var(--sala-panel)] px-2 py-1 text-[10px] text-blue-200 md:text-xs">
            <span className="hidden text-slate-300 md:inline">Rol: </span>
            <span className="md:hidden" aria-hidden="true">
              {owner ? "Anf." : "Inv."}
            </span>
            <span className="sr-only md:not-sr-only">
              {owner ? "Anfitrión" : "Invitado"}
            </span>
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 rounded border border-[var(--sala-borde)] bg-[var(--sala-panel)] px-2 py-1 text-xs text-slate-300 md:inline-flex">
            <IconoSalaUX nombre="schedule" className="text-blue-300" /> Tiempo:{" "}
            <RelojSala
              key={id}
              desde={inicioSesion?.id === id ? inicioSesion.desde : null}
            />
          </span>
          <Button
            variant="secondary"
            aria-label="Salir de la sala"
            onClick={() => setLeaveOpen(true)}
            className="!min-h-10 shrink-0 !border-red-500/40 !bg-transparent !px-2 !text-xs !text-red-300 hover:!bg-red-950/60 md:!px-3"
          >
            <IconoSalaUX nombre="logout" />
            <span className="hidden md:inline">Salir de la sala</span>
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--sala-borde)] bg-[var(--sala-panel)] px-3 py-1 md:hidden">
          <button
            type="button"
            aria-label="Copiar ID de la sala"
            onClick={() => void copyRoomId("ID copiado")}
            className="inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded border border-[var(--sala-borde)] px-2 font-mono text-xs"
          >
            <span className="truncate">
              ID: <b className="text-white">{displayedRoomId}</b>
            </span>
            <IconoSalaUX nombre="content_copy" className="text-blue-300" />
          </button>
          {owner && (
            <>
              <Button
                variant="secondary"
                onClick={() => setEditOpen(true)}
                className="!px-2 !py-1 !text-xs"
              >
                <IconoSalaUX nombre="edit" className="text-blue-300" /> Editar
                sala
              </Button>
              <Button
                variant="secondary"
                onClick={() => setDeleteOpen(true)}
                className="!border-red-500/40 !bg-red-950/40 !px-2 !py-1 !text-xs !text-red-300"
              >
                Eliminar sala
              </Button>
            </>
          )}
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-current/25 px-2 py-0.5 text-xs ${connectionTone}`}
          >
            <span aria-hidden="true" className={`size-1.5 rounded-full ${connectionDotTone}`} />
            {connection === "conectado" ? "En línea" : connectionLabel}
          </span>
        </div>
      </header>
      <div
        id="contenido-sala"
        tabIndex={-1}
        className={`grid min-h-0 flex-1 grid-cols-1 ${panel ? "md:grid-cols-[minmax(0,1fr)_minmax(17rem,24%)]" : ""}`}
      >
        <div className="flex min-h-0 min-w-0 flex-col">
          <div
            className={`sala-video-layout flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-3 py-3 md:p-5 ${panel ? "max-md:invisible" : ""}`}
          >
            {success && <StatusMessage type="success" live={false}>{success}</StatusMessage>}
            {admitido &&
              (connection === "reconectando" || connection === "error") && (
                <div
                  role={connection === "error" ? "alert" : undefined}
                  className={`flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm ${connection === "error" ? "border-red-500/50 bg-red-950/50 text-red-100" : "border-amber-500/40 bg-amber-950/45 text-amber-100"}`}
                >
                  {connection === "error" ? (
                    <IconoSalaUX nombre="wifi_off" />
                  ) : (
                    <Spinner />
                  )}
                  <div className="min-w-0 flex-1">
                    <strong>
                      {connection === "error"
                        ? connectionFailure === "ingreso"
                          ? "No pudimos ingresar a la sala"
                          : "No pudimos conectar con el servidor de tiempo real"
                        : "Se perdió la conexión. Intentando reconectar…"}
                    </strong>
                    <p className="text-xs">
                      {connection === "error"
                        ? `${roomError || "Comprueba tu conexión a Internet e inténtalo nuevamente."} El chat previo sigue disponible.`
                        : "Conservamos los mensajes disponibles mientras intentamos restablecer la conexión."}
                    </p>
                  </div>
                  {connection === "error" && (
                    <Button
                      onClick={retryParticipants}
                      className="!bg-red-700 !px-2 !py-1"
                    >
                      Reintentar
                    </Button>
                  )}
                </div>
              )}
            {!pantallaDisponible && !preview && avisoCompatibilidadVisible && (
              <div
                id="ayuda-compartir-pantalla"
                role="status"
                className="flex shrink-0 items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/40 p-2 text-amber-100 md:items-start md:gap-3 md:p-3"
              >
                <IconoSalaUX
                  nombre="screen_share"
                  className="shrink-0 text-amber-300"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold md:text-sm">
                    <span className="md:hidden">Pantalla no disponible</span>
                    <span className="hidden md:inline">
                      Compartir pantalla no está disponible en este navegador
                    </span>
                  </p>
                  <p className="sr-only md:not-sr-only md:mt-0.5 md:text-xs md:text-amber-200">
                    {!window.isSecureContext
                      ? "La sala debe abrirse con HTTPS o en localhost para permitir la captura de pantalla."
                      : "Tu navegador no permite capturar la pantalla. Prueba con Chrome, Edge o Firefox actualizado."}
                  </p>
                  {detalleCompatibilidad && (
                    <p className="sr-only md:not-sr-only md:mt-1 md:text-xs md:text-amber-100">
                      {detalleCompatibilidad}
                    </p>
                  )}
                </div>
                <Button
                  variant="secondary"
                  onClick={volverAIntentarCompatibilidad}
                  className="min-h-10 shrink-0 !px-2 !py-1 !text-[10px] md:!text-xs"
                >
                  <span className="md:hidden">Reintentar</span>
                  <span className="hidden md:inline">Volver a intentar</span>
                  <span className="sr-only"> compartir pantalla</span>
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setAvisoCompatibilidadVisible(false);
                    enfocarContenidoSala();
                  }}
                  aria-label="Cerrar aviso de compatibilidad para compartir pantalla"
                  className="!size-10 shrink-0 !p-0"
                >
                  <IconoSalaUX nombre="close" />
                </Button>
              </div>
            )}
            {admitido &&
              (solicitandoMedios ||
                (sinMedios && avisoActivarMediosVisible)) && (
                <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-blue-500/40 bg-[var(--sala-panel)] p-3">
                  <span className="hidden size-9 shrink-0 place-items-center rounded-lg border border-blue-500/30 bg-blue-500/10 text-blue-300 md:grid">
                    <IconoSalaUX nombre="videocam" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white">
                      {solicitandoMedios ? (
                        `Solicitando acceso a ${nombreDispositivos(DISPOSITIVOS.filter((dispositivo) => medios[dispositivo].estado === "solicitando"))}…`
                      ) : (
                        <>
                          <span className="md:hidden">
                            Cámara y micrófono apagados
                          </span>
                          <span className="hidden md:inline">
                            Estás participando con tu avatar y chat
                          </span>
                        </>
                      )}
                    </p>
                    {!solicitandoMedios && (
                      <p className="text-xs text-slate-300">
                        Actívalos para que te vean y escuchen.
                      </p>
                    )}
                  </div>
                  {!solicitandoMedios && (
                    <Button
                      onClick={() => solicitarMedios(DISPOSITIVOS)}
                      className="!min-h-10 !px-2 !py-1 !text-xs md:!px-3"
                    >
                      <span className="md:hidden">Activar AV</span>
                      <span className="hidden md:inline">
                        Activar cámara y micrófono
                      </span>
                    </Button>
                  )}
                  {!solicitandoMedios && (
                    <button
                      type="button"
                      aria-label="Cerrar aviso para activar cámara y micrófono"
                      onClick={() => {
                        setAvisoActivarMediosVisible(false);
                        enfocarContenidoSala();
                      }}
                      className="grid size-9 shrink-0 place-items-center rounded-md text-slate-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                    >
                      <IconoSalaUX nombre="close" />
                    </button>
                  )}
                </div>
              )}
            {errorMultimedia && (
              <div
                role="alert"
                aria-atomic="true"
                className="flex shrink-0 items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300"
              >
                <span aria-hidden="true" className="font-bold">
                  !
                </span>
                <p className="min-w-0 flex-1">{errorMultimedia}</p>
                <button
                  type="button"
                  aria-label="Cerrar aviso de conexión multimedia"
                  onClick={() => {
                    cerrarErrorMultimedia();
                    enfocarContenidoSala();
                  }}
                  className="grid size-9 shrink-0 place-items-center rounded-md text-red-200 hover:bg-red-500/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                >
                  <IconoSalaUX nombre="close" />
                </button>
              </div>
            )}
            {errorPantalla && presentadorPantalla && (
              <StatusMessage type="error" live={false}>{errorPantalla}</StatusMessage>
            )}
            {pantallaCargando && !presentadorPantalla && (
              <div
                role="status"
                className="flex shrink-0 items-center gap-2 rounded-lg border border-blue-500/35 bg-[var(--sala-panel)] px-3 py-2 text-sm text-slate-200"
              >
                <Spinner />
                <span>
                  {estadoOperacionPantalla === "deteniendo"
                    ? "Deteniendo la presentación y restaurando la cámara…"
                    : "Preparando la pantalla compartida. Elige una ventana, pestaña o pantalla en el selector del navegador."}
                </span>
              </div>
            )}

            {!admitido ? (
              <section
                aria-label="Estado de la sala"
                className="grid min-h-48 flex-1 place-items-center rounded-xl border border-[var(--sala-borde)] bg-[var(--sala-panel)] p-5 text-center"
              >
                {connection === "error" ? (
                  <div role="alert" className="space-y-2">
                    <IconoSalaUX nombre="wifi_off" className="text-red-300" />
                    <h2 className="text-base font-bold text-white">
                      {connectionFailure === "ingreso"
                        ? "No pudimos ingresar a la sala"
                        : "No pudimos conectar con el servidor de tiempo real"}
                    </h2>
                    <p className="text-sm text-slate-300">
                      {roomError ||
                        "Comprueba tu conexión a Internet e inténtalo nuevamente."}
                    </p>
                    <Button onClick={retryParticipants}>Reintentar</Button>
                  </div>
                ) : (
                  <div aria-busy="true" className="space-y-2">
                    <Spinner />
                    <h2 className="text-base font-bold text-white">
                      Conectando con el servidor de tiempo real…
                    </h2>
                    <p className="text-sm text-slate-300">
                      Esperando la confirmación de ingreso a la sala.
                    </p>
                  </div>
                )}
              </section>
            ) : errorPantalla && !presentadorPantalla ? (
              <section
                aria-label="Error al compartir pantalla"
                className="grid min-h-0 min-w-0 flex-1 place-items-center overflow-hidden rounded-xl border border-[var(--sala-borde)] bg-[var(--sala-panel)] p-5 text-center md:border"
              >
                <div className="flex max-w-md flex-col items-center gap-3">
                  <span className="grid size-12 place-items-center rounded-xl border border-red-500/30 bg-red-950/50 text-red-300">
                    <IconoSalaUX nombre="screen_share" className="text-2xl" />
                  </span>
                  <h2 className="text-base font-bold text-white">
                    <span className="md:hidden">
                      No pudimos iniciar la presentación
                    </span>
                    <span className="hidden md:inline">
                      No pudimos iniciar la pantalla compartida
                    </span>
                  </h2>
                  <p className="text-sm text-slate-300">{errorPantalla}</p>
                  <div className="flex w-full flex-col-reverse justify-center gap-2 sm:flex-row">
                    <Button
                      variant="secondary"
                      onClick={() => setErrorPantalla("")}
                      className="min-h-11"
                    >
                      <span className="md:hidden">Volver a la sala</span>
                      <span className="hidden md:inline">
                        Volver a la cuadrícula
                      </span>
                    </Button>
                    <Button
                      onClick={() => void iniciarPantalla()}
                      disabled={
                        pantallaCargando ||
                        !pantallaDisponible ||
                        connection !== "conectado"
                      }
                      className="min-h-11"
                    >
                      {pantallaCargando ? (
                        <Spinner />
                      ) : (
                        <IconoSalaUX nombre="refresh" />
                      )}
                      {pantallaCargando ? "Reintentando…" : "Reintentar"}
                    </Button>
                  </div>
                </div>
              </section>
            ) : (
              <section
                aria-label={
                  presentadorPantalla
                    ? "Pantalla compartida y participantes"
                    : "Audio y video de participantes"
                }
                className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden md:gap-3 md:rounded-xl md:border md:border-[var(--sala-borde)] md:bg-[var(--sala-panel)] md:p-4"
              >
                <h2 className="sr-only">
                  {presentadorPantalla
                    ? "Pantalla compartida y participantes"
                    : "Participantes en la sala"}
                </h2>
                {presentadorPantalla ? (
                  <>
                    <div
                      className={`grid min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_auto] gap-2 ${panel ? "md:grid-cols-[minmax(0,1fr)_clamp(11rem,22%,22rem)]" : "md:grid-cols-[minmax(0,1fr)_clamp(11rem,17%,22rem)]"} md:grid-rows-1 md:gap-3`}
                    >
                      <div className="flex min-h-0 min-w-0 flex-col gap-2">
                        <VideoCompartido
                          stream={streamPresentado}
                          nombre={nombrePresentador}
                        />
                      </div>
                      <div className="flex min-h-0 min-w-0 flex-col gap-2 md:overflow-hidden">
                        {!presentacionLocal && (
                          <p className="text-xs text-blue-200 md:hidden">
                            {nombrePresentador} está presentando. Podrás
                            compartir cuando termine.
                          </p>
                        )}
                        <div
                          role="group"
                          tabIndex={0}
                          aria-label="Participantes de la sala"
                          className={`sala-presentacion-participantes sala-video-scroll grid max-h-28 grid-cols-1 gap-2 overflow-y-auto max-md:grid-cols-2 max-md:content-start ${totalTarjetas <= 3 ? "content-center" : "content-start"} md:min-h-0 md:flex-1 md:max-h-none md:overflow-y-auto md:pb-1`}
                        >
                          {tarjetasParticipantes}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex min-h-0 flex-1 flex-col">
                      <div
                        ref={gridViewportRef}
                        tabIndex={distribucionCuadricula.cabe ? undefined : 0}
                        role={distribucionCuadricula.cabe ? undefined : "region"}
                        aria-label={
                          distribucionCuadricula.cabe
                            ? undefined
                            : "Cuadrícula de participantes"
                        }
                        className="sala-video-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain"
                      >
                        <div
                          ref={gridRef}
                          className="sala-cuadricula grid w-full gap-2.5 md:gap-3"
                          style={
                            {
                              "--columnas-cuadricula":
                                distribucionCuadricula.columnas,
                              "--ancho-tarjeta": `${distribucionCuadricula.ancho}px`,
                              "--alto-tarjeta": `${distribucionCuadricula.alto}px`,
                              "--alineacion-cuadricula":
                                distribucionCuadricula.cabe
                                  ? "center"
                                  : "start",
                            } as CSSProperties
                          }
                        >
                          {tarjetasParticipantes}
                        </div>
                      </div>
                      {totalTarjetas === 1 &&
                        participants.length <= 1 &&
                        connection === "conectado" && (
                          <div className="mt-2 flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-lg border border-[var(--sala-borde)] bg-[var(--sala-panel)] px-2 py-1.5 text-center">
                            <p className="text-xs font-semibold text-white">
                              Eres el único participante por ahora
                            </p>
                            <p className="text-xs text-slate-300">
                              Comparte el ID{" "}
                              <strong className="font-mono text-white">
                                {displayedRoomId}
                              </strong>{" "}
                              para que tus compañeros se unan.
                            </p>
                            <Button
                              onClick={() => void copyRoomId()}
                              className="min-h-9 !px-2 !py-1 !text-xs"
                            >
                              <IconoSalaUX nombre="content_copy" /> Copiar ID de
                              la sala
                            </Button>
                          </div>
                        )}
                    </div>
                  </>
                )}
              </section>
            )}
          </div>

          <nav
            aria-label="Controles de la sala"
            className="sala-barra relative z-50 grid shrink-0 grid-cols-5 gap-1.5 border-t border-[var(--sala-borde)] bg-[var(--sala-panel)] p-2 md:z-auto md:mx-5 md:mb-5 md:flex md:flex-wrap md:justify-center md:gap-2 md:rounded-lg md:border md:p-3"
          >
            {DISPOSITIVOS.map((dispositivo) => (
              <BotonMedioLocal
                key={dispositivo}
                dispositivo={dispositivo}
                estado={medios[dispositivo].estado}
                pausado={dispositivo === "camara" && camaraPausadaPorPantalla}
                bloqueadaPorPantalla={
                  dispositivo === "camara" && bloquearCamaraPorPresentacion
                }
                hablando={dispositivo === "microfono" && hablando}
                onClick={() =>
                  medios[dispositivo].estado === "activo"
                    ? void alternar(dispositivo)
                    : solicitarMedios([dispositivo])
                }
              />
            ))}
            <Button
              variant="secondary"
              disabled={
                (!presentacionLocal &&
                  (!pantallaDisponible ||
                    preview ||
                    !admitido ||
                    connection !== "conectado" ||
                    Boolean(presentadorPantalla))) ||
                pantallaCargando
              }
              title={
                presentacionLocal
                  ? "Dejar de compartir pantalla"
                  : ayudaPantalla || "Compartir pantalla"
              }
              aria-label={
                pantallaCargando
                  ? presentacionLocal
                    ? "Deteniendo presentación de pantalla"
                    : "Iniciando presentación de pantalla"
                  : presentacionLocal
                    ? "Dejar de compartir pantalla"
                    : !pantallaDisponible || preview
                      ? "Compartir pantalla no disponible"
                      : presentadorPantalla
                        ? `Pantalla ocupada: ${nombrePresentador} está presentando`
                        : "Compartir pantalla"
              }
              aria-describedby={
                ayudaPantalla &&
                (pantallaDisponible || preview || avisoCompatibilidadVisible) &&
                !(presentadorPantalla && !presentacionLocal)
                  ? "ayuda-compartir-pantalla"
                  : undefined
              }
              aria-busy={pantallaCargando}
              onClick={() =>
                presentacionLocal
                  ? setConfirmarDetenerPantalla(true)
                  : void iniciarPantalla()
              }
              className={`sala-control-principal min-h-14 min-w-0 !gap-1 !px-1 !py-1.5 !text-[11px] max-md:!flex-col md:!min-h-12 md:!px-3 md:!text-xs ${presentacionLocal ? "!border-red-500/60 !bg-red-800 !text-white hover:!bg-red-700" : "!border-blue-500/60 !bg-blue-950/70 !text-white hover:!bg-blue-900"}`}
            >
              {pantallaCargando ? (
                <Spinner />
              ) : (
                <IconoSalaUX
                  nombre="screen_share"
                  className={`text-xl ${presentacionLocal ? "text-white" : "text-blue-200"}`}
                />
              )}
              <span className="truncate md:hidden">
                {pantallaCargando
                  ? presentacionLocal
                    ? "Deteniendo…"
                    : "Iniciando…"
                  : presentacionLocal
                    ? "Detener"
                    : !pantallaDisponible || preview
                      ? "No disponible"
                      : "Pantalla"}
              </span>
              <span className="hidden truncate md:inline">
                {pantallaCargando
                  ? presentacionLocal
                    ? "Deteniendo…"
                    : "Iniciando…"
                  : !pantallaDisponible || preview
                    ? "Pantalla no disponible"
                    : presentadorPantalla && !presentacionLocal
                      ? "Pantalla ocupada"
                      : presentacionLocal
                        ? "Dejar de compartir"
                        : "Compartir pantalla"}
              </span>
            </Button>
            <Button
              variant={panel === "chat" ? "primary" : "secondary"}
              aria-label="Chat"
              aria-controls={panel ? "panel-sala" : undefined}
              aria-expanded={panel === "chat"}
              onClick={(event) => alternarPanel("chat", event.currentTarget)}
              className="min-h-12 min-w-0 !gap-1 !px-1 !py-1.5 !text-[10px] max-md:!flex-col md:!min-h-9 md:!px-2 md:!text-xs"
            >
              <IconoChat className="size-4" /> Chat
            </Button>
            <Button
              variant={panel === "participantes" ? "primary" : "secondary"}
              aria-controls={panel ? "panel-sala" : undefined}
              aria-expanded={panel === "participantes"}
              onClick={(event) =>
                alternarPanel("participantes", event.currentTarget)
              }
              className="min-h-12 min-w-0 !gap-1 !px-1 !py-1.5 !text-[10px] max-md:!flex-col md:!min-h-9 md:!px-2 md:!text-xs"
            >
              <IconoSalaUX nombre="group" className="text-blue-300" />
              <span aria-hidden="true" className="md:hidden">
                {participants.length} pers.
              </span>
              <span className="sr-only md:not-sr-only">
                Participantes ({participants.length})
              </span>
            </Button>
          </nav>
          {ayudaPantalla &&
            (pantallaDisponible || preview) &&
            !(presentadorPantalla && !presentacionLocal) && (
              <p
                id="ayuda-compartir-pantalla"
                role="note"
                className="shrink-0 px-3 pb-2 text-center text-xs text-amber-200 md:px-5"
              >
                {ayudaPantalla}
              </p>
            )}
        </div>
        {panel && (
          <section
            id="panel-sala"
            ref={panelRef}
            aria-label="Panel de chat y participantes"
            className="sala-panel fixed inset-x-0 top-0 z-40 flex min-h-0 flex-col overflow-hidden border-l border-[var(--sala-borde)] bg-[var(--sala-panel)] md:static md:mb-5"
          >
            <h2 className="sr-only">
              {panel === "chat" ? "Chat de la sala" : "Lista de participantes"}
            </h2>
            <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--sala-borde)] bg-[var(--sala-fondo)] px-3 py-1">
              <div className="flex min-w-0 items-center gap-1">
                <Button
                  variant="secondary"
                  aria-pressed={panel === "chat"}
                  onClick={() => setPanel("chat")}
                  className={
                    panel === "chat"
                      ? "!border-blue-500/50 !bg-[var(--sala-control)] !px-2 !text-xs"
                      : "!border-transparent !bg-transparent !px-2 !text-xs"
                  }
                >
                  Chat de la sala
                </Button>
                <Button
                  variant="secondary"
                  aria-pressed={panel === "participantes"}
                  onClick={() => setPanel("participantes")}
                  className={
                    panel === "participantes"
                      ? "!border-blue-500/50 !bg-[var(--sala-control)] !px-2 !text-xs"
                      : "!border-transparent !bg-transparent !px-2 !text-xs"
                  }
                >
                  Participantes{" "}
                  <span className="sr-only lg:not-sr-only">
                    ({participants.length})
                  </span>
                </Button>
              </div>
              <button
                type="button"
                aria-label="Cerrar panel"
                onClick={cerrarPanel}
                className="grid size-10 shrink-0 place-items-center rounded-md text-slate-300 hover:bg-[var(--sala-control)]"
              >
                <IconoSalaUX nombre="close" />
              </button>
            </div>

            {(connection === "reconectando" || connection === "error") && (
              <div
                role={connection === "error" ? "alert" : undefined}
                className={`mx-3 mt-2 flex shrink-0 flex-wrap items-center gap-2 rounded-lg border p-2 text-xs md:hidden ${connection === "error" ? "border-red-500/50 bg-red-950/50 text-red-100" : "border-amber-500/40 bg-amber-950/45 text-amber-100"}`}
              >
                <span className="min-w-0 flex-1">
                  {connection === "error"
                    ? `${connectionFailure === "ingreso" ? "No pudimos ingresar a la sala." : "No pudimos conectar con el servidor de tiempo real."} ${roomError || "Comprueba tu conexión a Internet e inténtalo nuevamente."}`
                    : "Se perdió la conexión. Intentando reconectar…"}
                </span>
                {connection === "error" && (
                  <Button
                    onClick={retryParticipants}
                    className="!bg-red-700 !px-2 !py-1 !text-xs"
                  >
                    Reintentar
                  </Button>
                )}
              </div>
            )}

            {panel === "chat" && (
              <>
                {historyState === "cargando" ? (
                  <div
                    aria-busy="true"
                    className="flex flex-1 items-center justify-center gap-3 text-sm text-slate-300"
                  >
                    <Spinner /> Cargando mensajes…
                  </div>
                ) : (
                  <div
                    ref={scrollRef}
                    tabIndex={0}
                    role="region"
                    aria-label="Historial de mensajes"
                    onScroll={handleScroll}
                    className="sala-scrollbar-hidden relative min-h-0 flex-1 overflow-y-auto px-3 py-3"
                  >
                    {hasMore && (
                      <div className="mb-3 text-center">
                        {olderError && (
                          <p role="alert" className="mb-2 text-xs text-red-400">
                            {olderError}
                          </p>
                        )}
                        <Button
                          variant="secondary"
                          className="w-full !py-2"
                          onClick={() => void loadOlder()}
                          disabled={loadingOlder}
                        >
                          {loadingOlder && <Spinner />}
                          {loadingOlder
                            ? "Cargando…"
                            : olderError
                              ? "Reintentar carga anterior"
                              : "Cargar mensajes anteriores"}
                        </Button>
                      </div>
                    )}
                    {historyState === "error" && messages.length === 0 ? (
                      <div className="flex h-full min-h-48 flex-col items-center justify-center px-4 text-center">
                        <div className="flex size-11 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10 text-lg font-bold text-red-300">
                          !
                        </div>
                        <h3 className="mt-3 text-sm font-semibold text-white">
                          No pudimos cargar el chat
                        </h3>
                        <p
                          role="alert"
                          className="mt-1 max-w-xs text-xs text-slate-400"
                        >
                          {historyError}
                        </p>
                        <Button
                          variant="secondary"
                          className="mt-4"
                          onClick={() => void loadHistory()}
                        >
                          Reintentar
                        </Button>
                      </div>
                    ) : (
                      <>
                        {historyState === "error" && (
                          <div className="mb-3 rounded-lg border border-red-500/20 p-3 text-center">
                            <p role="alert" className="text-xs text-red-300">
                              {historyError}
                            </p>
                            <Button
                              variant="secondary"
                              className="mt-2"
                              onClick={() => void loadHistory()}
                            >
                              Reintentar
                            </Button>
                          </div>
                        )}
                        {messages.length === 0 && historyState === "listo" ? (
                          <div className="flex h-full min-h-48 flex-col items-center justify-center text-center">
                            <div className="flex size-11 items-center justify-center rounded-xl border border-blue-500/20 bg-blue-500/10 text-blue-300">
                              <IconoChat className="size-5" />
                            </div>
                            <h3 className="mt-3 text-sm font-semibold text-white">
                              Aún no hay mensajes
                            </h3>
                            <p className="mt-1 max-w-52 text-xs text-slate-400">
                              Envía el primer mensaje a tu sala.
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {messages.map((message, index) => {
                              const own = ownMessage(message);
                              const avatarAutor =
                                message.senderUid === null
                                  ? null
                                  : resolveAvatar(
                                      message.senderUid,
                                      avatarOverrides,
                                      message.senderUid === user?.uid
                                        ? avatarLocal || message.senderAvatar
                                        : message.senderAvatar,
                                    );
                              const fecha = new Date(message.createdAt);
                              const fechaAnterior =
                                index > 0
                                  ? new Date(messages[index - 1].createdAt)
                                  : null;
                              const primeraDelDia =
                                !fechaAnterior ||
                                !sameLocalDay(fecha, fechaAnterior);
                              return (
                                <div key={message.id} className="space-y-3">
                                  {primeraDelDia && (
                                    <div className="flex justify-center py-1">
                                      <time
                                        dateTime={message.createdAt}
                                        className="rounded-full border border-[var(--sala-borde)] bg-[var(--sala-panel)] px-3 py-1 text-[11px] font-medium text-slate-300 shadow-sm"
                                      >
                                        {formatMessageDate(message.createdAt)}
                                      </time>
                                    </div>
                                  )}
                                  <article
                                    className={`flex items-start gap-2 ${own ? "flex-row-reverse" : ""}`}
                                    aria-label={`Mensaje de ${message.senderName || "usuario"}`}
                                  >
                                    {avatarAutor ? (
                                      <Avatar
                                        value={avatarAutor}
                                        className="size-7 shrink-0"
                                      />
                                    ) : (
                                      <span
                                        aria-hidden="true"
                                        className="grid size-7 shrink-0 place-items-center rounded-full bg-blue-700 text-xs font-bold text-white"
                                        style={{
                                          backgroundColor: colorParticipante({
                                            uid: message.senderUid ?? "",
                                            displayName: message.senderName,
                                            online: true,
                                          }),
                                        }}
                                      >
                                        {inicialParticipante(
                                          own
                                            ? nombreLocal
                                            : message.senderName,
                                        )}
                                      </span>
                                    )}
                                    <div
                                      className={`flex min-w-0 max-w-[85%] flex-col ${own ? "items-end" : "items-start"}`}
                                    >
                                      <div className="mb-1 flex max-w-full items-baseline gap-2 text-xs">
                                        <span className="min-w-0 wrap-anywhere font-semibold text-white">
                                          {own
                                            ? nombreLocal === "Tú"
                                              ? "Tú"
                                              : `${nombreLocal} (Tú)`
                                            : message.senderName ||
                                              "Usuario eliminado"}
                                        </span>
                                        <time
                                          className="ml-auto shrink-0 font-mono text-[10px] text-slate-400"
                                          dateTime={message.createdAt}
                                        >
                                          {formatTime(message.createdAt)}
                                        </time>
                                      </div>
                                      <div
                                        className={`max-w-full rounded-md border px-2.5 py-2 text-slate-200 ${own ? "border-blue-500/30 bg-blue-950/60" : "border-[var(--sala-borde)] bg-[var(--sala-control)]"}`}
                                      >
                                        <p className="whitespace-pre-wrap wrap-anywhere text-[13px] leading-relaxed">
                                          {message.content}
                                        </p>
                                        {message.estado === "enviando" && (
                                          <p className="mt-1 text-[11px] text-blue-100">
                                            Enviando…
                                          </p>
                                        )}
                                        {message.estado === "fallido" && (
                                          <div className="mt-1 flex items-center gap-2 text-[11px]">
                                            <span>No enviado</span>
                                            <button
                                              type="button"
                                              aria-label="Reintentar envío del mensaje"
                                              className="inline-flex min-h-7 items-center rounded px-1.5 py-1 underline"
                                              onClick={() =>
                                                retryMessage(message)
                                              }
                                            >
                                              Reintentar
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </article>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {newMessages && (
                  <button
                    type="button"
                    onClick={scrollToLatest}
                    className="mx-auto mb-1 shrink-0 rounded-full bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg"
                  >
                    Mensajes nuevos
                  </button>
                )}

                <form
                  onSubmit={sendMessage}
                  className="shrink-0 border-t border-[var(--sala-borde)] bg-[var(--sala-fondo)] p-2 md:p-3"
                  aria-label="Enviar mensaje"
                >
                  <label htmlFor="mensaje-sala" className="sr-only">
                    Escribe un mensaje
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="mensaje-sala"
                      ref={chatInputRef}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      placeholder="Escribe un mensaje al grupo..."
                      readOnly={preview}
                      disabled={!preview && connection !== "conectado"}
                      maxLength={2000}
                      className="min-w-0 flex-1 rounded-md border border-[#344458] bg-[#03111f] px-3 py-2.5 text-sm text-white placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-60"
                    />
                    <Button
                      type="submit"
                      aria-label="Enviar mensaje"
                      className="shrink-0 !px-3"
                      disabled={
                        preview ||
                        connection !== "conectado" ||
                        !draft.trim() ||
                        sending
                      }
                    >
                      {sending && <Spinner />}
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="size-4"
                      >
                        <path d="m22 2-7 20-4-9-9-4Z" />
                        <path d="M22 2 11 13" />
                      </svg>
                    </Button>
                  </div>
                  <div className="mt-1 flex items-center justify-between px-1 text-[10px] text-slate-300">
                    <span>Presiona Enter para enviar</span>
                    <span className={connectionTone}>
                      <span aria-hidden="true">● </span>
                      {connectionLabel}
                    </span>
                  </div>
                </form>
              </>
            )}

            {panel === "participantes" && (
              <div
                tabIndex={0}
                role="region"
                aria-label="Participantes conectados"
                className="sala-scrollbar-hidden min-h-0 flex-1 overflow-y-auto p-3"
              >
                <div className="mb-3 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                  <span>En esta sala</span>
                  <span>{participants.length} miembros</span>
                </div>
                {participantsState === "cargando" ? (
                  <div
                    aria-busy="true"
                    className="flex h-48 flex-col items-center justify-center gap-3 text-sm text-slate-300"
                  >
                    <Spinner />
                    <span>Cargando participantes…</span>
                  </div>
                ) : participantsState === "error" ? (
                  <div className="flex h-48 flex-col items-center justify-center px-4 text-center">
                    <div className="flex size-11 items-center justify-center rounded-full border border-red-500/20 bg-red-500/10 text-red-300">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        className="size-5"
                      >
                        <path d="M8.5 8.5a5 5 0 0 1 7 0l1 1M15.5 15.5a5 5 0 0 1-7 0l-1-1" />
                        <path d="m3 3 18 18M5 12v-.5M19 12v.5" />
                        <path d="M12 2v2M12 20v2" />
                      </svg>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-white">
                      No se pudo cargar la lista de participantes
                    </h3>
                    <p
                      role="alert"
                      className="mt-1 max-w-xs text-xs text-slate-400"
                    >
                      {participantsError ||
                        "Se perdió la sincronización en tiempo real con el servidor de Study Room."}
                    </p>
                    <Button
                      variant="secondary"
                      className="mt-4 !py-2 text-xs"
                      onClick={retryParticipants}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="size-3.5"
                      >
                        <path d="M20 7v5h-5" />
                        <path d="M4.93 4.93A9 9 0 0 1 20 12M4 17v-5h5" />
                        <path d="M19.07 19.07A9 9 0 0 1 4 12" />
                      </svg>
                      Reintentar sincronización
                    </Button>
                  </div>
                ) : participants.length === 0 ? (
                  <div className="flex h-48 flex-col items-center justify-center text-center">
                    <p className="font-semibold text-white">
                      No hay otros participantes
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Comparte el ID para invitar compañeros.
                    </p>
                    <Button
                      className="mt-4"
                      variant="secondary"
                      onClick={() => void copyRoomId()}
                    >
                      Copiar ID
                    </Button>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {participants.map((participant) => {
                      const yo =
                        participant.uid ===
                        (preview ? "preview-user" : user?.uid);
                      const conexiones = pares.filter(
                        (par) => par.uid === participant.uid,
                      );
                      const camaras = conexiones.map(
                        (par) => par.cameraEnabled,
                      );
                      const microfonos = conexiones.map(
                        (par) => par.microphoneEnabled,
                      );
                      if (yo) {
                        camaras.push(Boolean(videoLocal));
                        microfonos.push(Boolean(audioLocal));
                      }
                      const camaraEnLinea = agruparEstado(camaras);
                      const microfonoEnLinea = agruparEstado(microfonos);
                      const nombre = yo
                        ? nombreLocal
                        : participant.displayName || "Usuario";
                      const avatar = yo
                        ? avatarLocal
                        : resolveAvatar(
                            participant.uid,
                            avatarOverrides,
                            participant.avatar ||
                              conexiones.find((par) => par.avatar?.trim())
                                ?.avatar,
                          );
                      return (
                        <li
                          key={participant.uid}
                          className="flex items-center gap-3 rounded-lg border border-[#1c2b3c] bg-[#111c2f] p-3"
                        >
                          {avatar ? (
                            <Avatar
                              value={avatar}
                              className="size-9 shrink-0 border border-white/10"
                            />
                          ) : (
                            <div
                              aria-hidden="true"
                              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white"
                            >
                              {inicialParticipante(nombre)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-white">
                              {yo && nombre !== "Tú"
                                ? `${nombre} (Tú)`
                                : nombre}
                            </p>
                            <p className="truncate text-[11px] text-slate-400">
                              {yo && owner ? "Anfitrión" : "En línea"}
                            </p>
                          </div>
                          <span
                            role="img"
                            aria-label={
                              camaraEnLinea === null
                                ? "Cámara sin informar"
                                : camaraEnLinea
                                  ? "Cámara encendida"
                                  : "Cámara apagada"
                            }
                            className={
                              camaraEnLinea
                                ? "text-emerald-400"
                                : "text-slate-400"
                            }
                          >
                            <IconoSalaUX
                              nombre={
                                camaraEnLinea ? "videocam" : "videocam_off"
                              }
                            />
                          </span>
                          <span
                            role="img"
                            aria-label={
                              microfonoEnLinea === null
                                ? "Micrófono sin informar"
                                : microfonoEnLinea
                                  ? "Micrófono encendido"
                                  : "Micrófono apagado"
                            }
                            className={
                              microfonoEnLinea
                                ? "text-emerald-400"
                                : "text-slate-400"
                            }
                          >
                            <IconoSalaUX
                              nombre={microfonoEnLinea ? "mic" : "mic_off"}
                            />
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </section>
        )}
      </div>

      <Modal
        open={Boolean(avisoPermisos)}
        title={
          avisoPermisos?.length === 1
            ? `Activa tu ${nombreSolicitud}`
            : "Activa tu cámara y micrófono"
        }
        onClose={() => setAvisoPermisos(null)}
        showClose
        description={
          avisoPermisos?.length === 1
            ? `Study Room necesita permiso para usar tu ${nombreSolicitud}.`
            : "Para que tus compañeros puedan verte y escucharte en tiempo real, Study Room necesita permiso para usar tu cámara y micrófono."
        }
        titleIcon={
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-blue-500/35 bg-blue-500/10 text-blue-300">
            <IconoSalaUX nombre="video_camera_front" />
          </span>
        }
      >
        <p className="flex gap-2 rounded-lg border border-[var(--sala-borde)] bg-[var(--sala-fondo)] p-3 text-sm text-slate-300">
          <IconoSalaUX nombre="shield" className="text-emerald-400" /> Mientras
          no transmitas, los demás verán tu avatar y podrás seguir usando el
          chat normalmente.
        </p>
        <div className="flex flex-col gap-2">
          <Button
            className="min-h-12"
            onClick={() => {
              if (avisoPermisos) activarMedios(avisoPermisos);
              setAvisoPermisos(null);
            }}
          >
            <IconoSalaUX
              nombre={
                avisoPermisos?.length === 1 && avisoPermisos[0] === "microfono"
                  ? "mic"
                  : "videocam"
              }
            />{" "}
            Activar {nombreSolicitud}
          </Button>
          <Button
            variant="secondary"
            className="min-h-12"
            onClick={() => setAvisoPermisos(null)}
          >
            Continuar sin activar dispositivos
          </Button>
        </div>
      </Modal>

      <Modal
        open={
          Boolean(primerFallo) &&
          !solicitandoMedios &&
          !avisoPermisos &&
          !leaveOpen &&
          !editOpen &&
          !deleteOpen
        }
        title={
          tipoFallo === "denegado"
            ? `Permisos de ${nombreFallo} denegados`
            : tipoFallo === "ausente"
              ? "Dispositivo no encontrado"
              : tipoFallo === "ocupado"
                ? "Dispositivo ocupado"
                : "No se pudo activar el dispositivo"
        }
        onClose={descartarFallos}
        tone="danger"
        showClose
        description={
          fallosDelModal.length > 1 && tipoFallo === "denegado"
            ? "Bloqueaste el acceso a tu cámara y micrófono. Aún puedes permanecer en la sala usando tu avatar y el chat."
            : primerFallo?.fallo.mensaje
        }
        titleIcon={
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-red-500/35 bg-red-500/10 text-red-300">
            <IconoSalaUX nombre="block" />
          </span>
        }
      >
        {tipoFallo && tipoFallo !== "otro" && (
          <div className="rounded-lg border border-[var(--sala-borde)] bg-[var(--sala-fondo)] p-3 text-sm text-slate-300">
            <p className="font-semibold text-white">
              {tipoFallo === "denegado"
                ? "Cómo habilitarlos en tu navegador:"
                : "Cómo resolverlo:"}
            </p>
            <ol className="mt-1 list-decimal space-y-1 pl-5">
              {tipoFallo === "denegado" ? (
                <>
                  <li>
                    Abre los permisos de este sitio desde el ícono en la barra
                    de direcciones.
                  </li>
                  <li>
                    Cambia el acceso a {nombreFallo} a <strong>Permitir</strong>
                    .
                  </li>
                </>
              ) : tipoFallo === "ocupado" ? (
                <>
                  <li>
                    Cierra las aplicaciones que usan el dispositivo, como Zoom,
                    Meet u OBS.
                  </li>
                  <li>
                    Comprueba que esté disponible en los ajustes del sistema.
                  </li>
                </>
              ) : (
                <li>
                  Conecta el dispositivo o selecciona otro en los ajustes del
                  navegador o del sistema.
                </li>
              )}
              <li>
                Pulsa <strong>Reintentar</strong>.
              </li>
            </ol>
          </div>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            className="min-h-12"
            onClick={descartarFallos}
          >
            Continuar con avatar y chat
          </Button>
          <Button
            className="min-h-12"
            onClick={() => {
              descartarFallos();
              activarMedios(
                fallosDelModal.map(({ dispositivo }) => dispositivo),
              );
            }}
          >
            <IconoSalaUX nombre="refresh" /> Reintentar
          </Button>
        </div>
      </Modal>

      {owner && (
        <>
          <Modal
            open={editOpen}
            onClose={() => !savingRoom && setEditOpen(false)}
            dismissible={!savingRoom}
            title="Editar sala"
            description="Actualiza el nombre de tu sala de estudio."
          >
            <form onSubmit={saveRoom} noValidate className="space-y-4">
              {editError &&
                editName.trim().length > 0 &&
                editName.trim().length <= 50 && (
                  <StatusMessage type="error">{editError}</StatusMessage>
                )}
              <TextField
                id="editar-sala-nombre"
                label="Nombre de la sala"
                value={editName}
                maxLength={50}
                onChange={(event) => {
                  setEditName(event.target.value);
                  setEditError("");
                }}
                error={
                  editError &&
                  (!editName.trim() || editName.trim().length > 50)
                    ? editError
                    : undefined
                }
                disabled={savingRoom}
                helpText={`Máximo 50 caracteres (${editName.trim().length}/50).`}
              />
              <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
                <Button
                  variant="secondary"
                  onClick={() => setEditOpen(false)}
                  disabled={savingRoom}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={savingRoom}>
                  {savingRoom && <Spinner />}
                  {savingRoom
                    ? "Guardando…"
                    : editError
                      ? "Reintentar"
                      : "Guardar cambios"}
                </Button>
              </div>
            </form>
          </Modal>

          <Modal
            open={deleteOpen}
            onClose={() => !deletingRoom && setDeleteOpen(false)}
            dismissible={!deletingRoom}
            tone="danger"
            title="¿Eliminar sala?"
            description="Esta acción es permanente e irreversible."
          >
            {deleteError && (
              <StatusMessage type="error">{deleteError}</StatusMessage>
            )}
            <p className="text-sm text-slate-300">
              Esta acción eliminará la sala y redirigirá a todos los
              participantes conectados al panel.
            </p>
            <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
              <Button
                variant="secondary"
                onClick={() => setDeleteOpen(false)}
                disabled={deletingRoom}
              >
                Cancelar
              </Button>
              <Button
                className="!bg-red-600 hover:!bg-red-700"
                onClick={() => void confirmDeleteRoom()}
                disabled={deletingRoom}
              >
                {deletingRoom && <Spinner />}
                {deletingRoom
                  ? "Eliminando…"
                  : deleteError
                    ? "Reintentar"
                    : "Eliminar sala"}
              </Button>
            </div>
          </Modal>
        </>
      )}

      <Modal
        open={confirmarDetenerPantalla}
        onClose={() => !pantallaCargando && setConfirmarDetenerPantalla(false)}
        dismissible={!pantallaCargando}
        tone="danger"
        title="¿Dejar de compartir pantalla?"
        description="Tu pantalla dejará de mostrarse a los demás participantes. Si tu cámara estaba encendida, volverá a transmitirse."
        showClose
        titleIcon={
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-red-500/35 bg-red-500/10 text-red-300">
            <IconoSalaUX nombre="screen_share" />
          </span>
        }
      >
        {errorPantalla && (
          <StatusMessage type="error">{errorPantalla}</StatusMessage>
        )}
        <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            onClick={() => setConfirmarDetenerPantalla(false)}
            disabled={pantallaCargando}
          >
            Cancelar
          </Button>
          <Button
            onClick={() => void detenerPantalla("stopped", true)}
            disabled={
              pantallaCargando || (!capturaPantalla && !presentacionLocal)
            }
            className="!bg-red-700 hover:!bg-red-800"
          >
            {pantallaCargando ? (
              <Spinner />
            ) : (
              <IconoSalaUX nombre="screen_share" />
            )}
            {pantallaCargando ? "Finalizando…" : "Detener presentación"}
          </Button>
        </div>
      </Modal>

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        tone="danger"
        title="¿Salir de la sala?"
        description="Tu cámara y micrófono se detendrán y dejarás de aparecer para los demás participantes."
        showClose
        titleIcon={
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-red-500/35 bg-red-500/10 text-red-300">
            <IconoSalaUX nombre="logout" />
          </span>
        }
      >
        <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setLeaveOpen(false)}>
            Permanecer en la sala
          </Button>
          <Button className="!bg-red-700 hover:!bg-red-800" onClick={leaveRoom}>
            Confirmar y salir
          </Button>
        </div>
      </Modal>
    </section>
  );
}
