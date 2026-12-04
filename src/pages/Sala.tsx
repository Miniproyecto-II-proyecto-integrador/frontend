import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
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
import Button from "../components/Button";
import Modal from "../components/Modal";
import Spinner from "../components/Spinner";
import StatusMessage from "../components/StatusMessage";
import TarjetaParticipante from "../components/TarjetaParticipante";
import TextField from "../components/TextField";
import {
  IconoCamara,
  IconoCamaraApagada,
  IconoChat,
  IconoCopiar,
  IconoMicrofono,
  IconoPantalla,
  IconoParticipantes,
} from "../components/icons";
import { useMediosLocales, type Dispositivo, type EstadoMedio } from "../hooks/useMediosLocales";
import { ERRORES_MULTIMEDIA, useWebRTC } from "../hooks/useWebRTC";
import type { SocketSala } from "../types/webrtc";

type MensajeUI = MensajeSala & {
  temporal?: boolean;
  estado?: "enviando" | "fallido";
};

type Participante = {
  uid: string;
  displayName: string;
  online: boolean;
};

type NotificacionCopia = {
  tipo: "success" | "error";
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
  return Array.from(nombre.trim() || "Usuario")[0].toLocaleUpperCase("es-CO");
}

function BotonMedioLocal({ dispositivo, estado, compacto, onClick }: {
  dispositivo: Dispositivo;
  estado: EstadoMedio["estado"];
  compacto: boolean;
  onClick: () => void;
}) {
  const activo = estado === "activo";
  const solicitando = estado === "solicitando";
  const nombre = dispositivo === "camara" ? "Cámara" : "Micrófono";
  const texto = compacto && dispositivo === "microfono" ? "Voz" : nombre;
  const Icono = dispositivo === "microfono" ? IconoMicrofono : activo ? IconoCamara : IconoCamaraApagada;

  return (
    <Button
      variant={activo ? "primary" : "secondary"}
      aria-label={texto === "Voz" ? "Voz (micrófono)" : nombre}
      aria-pressed={activo}
      aria-busy={solicitando}
      disabled={solicitando}
      onClick={onClick}
      className={compacto ? "min-h-11 min-w-0 !flex-col !gap-1 !px-1 !py-1.5 !text-[10px]" : "min-h-11 !py-2 !text-xs"}
    >
      {solicitando ? <Spinner /> : <Icono className="size-4" />}
      {texto}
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
    content: "¡Hola! ¿Ya tienen lista la matriz para calcular el polinomio característico?",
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
  const claveMedios = preview || (id && user) ? JSON.stringify([preview, id, user?.uid]) : null;
  const { camara, microfono, alternar, liberarTodos } = useMediosLocales(claveMedios);
  const videoLocal = camara.estado === "activo" ? camara.stream : null;
  const audioLocal = microfono.estado === "activo" ? microfono.stream : null;
  const { pares, errorMultimedia, setErrorMultimedia, vincularWebRTC } = useWebRTC(
    audioLocal?.getAudioTracks()[0] ?? null, videoLocal?.getVideoTracks()[0] ?? null,
  );

  const socketRef = useRef<SocketSala | null>(null);
  const reintentarIngresoRef = useRef<(() => void) | null>(null);
  const historialPendienteRef = useRef<Set<string> | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const nearBottomRef = useRef(true);
  const participantJoinPendingRef = useRef(false);

  const [roomName, setRoomName] = useState(preview ? "Taller de Álgebra Lineal" : "Sala de estudio");
  const [hostRoom, setHostRoom] = useState<{ id: string; uid: string } | null>(null);
  const owner = !preview && hostRoom?.id === id && hostRoom?.uid === user?.uid;
  const [connection, setConnection] = useState<"conectando" | "conectado" | "reconectando" | "error">(preview ? "conectado" : "conectando");
  const [roomError, setRoomError] = useState("");
  const [success, setSuccess] = useState("");
  const [copyToast, setCopyToast] = useState<NotificacionCopia | null>(null);
  const [participants, setParticipants] = useState<Participante[]>(preview ? PARTICIPANTES_PREVIEW : []);
  const [participantsState, setParticipantsState] = useState<"cargando" | "listo" | "error">(preview ? "listo" : "cargando");
  const [participantsError, setParticipantsError] = useState("");
  const [panel, setPanel] = useState<"chat" | "participantes" | null>(null);
  const [messages, setMessages] = useState<MensajeUI[]>(preview ? MENSAJES_PREVIEW : []);
  const [historyState, setHistoryState] = useState<"cargando" | "listo" | "error">(preview ? "listo" : "cargando");
  const [historyError, setHistoryError] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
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

  useEffect(() => {
    document.title = preview ? "Vista previa de sala | Study Room" : "Sala | Study Room";
  }, [preview]);

  useEffect(() => {
    const userUid = user?.uid;
    if (preview || !userUid) return;
    let active = true;
    getRooms()
      .then((rooms: SalaRespuesta[]) => {
        if (!active) return;
        const owned = rooms.find((room) => room.id === id && room.ownerUid === userUid);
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

  function mergeUnique(existing: MensajeUI[], incoming: MensajeUI[]) {
    const ids = new Set(existing.map((message) => message.id));
    return [...existing, ...incoming.filter((message) => !ids.has(message.id))];
  }

  function salirPorSalaEliminada() {
    if (leavingRoomRef.current) return;
    leavingRoomRef.current = true;
    historialPendienteRef.current = null;
    liberarTodos();
    socketRef.current?.disconnect();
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
        mergeUnique(result.messages, current.filter((message) => message.temporal || recibidosDuranteConsulta.has(message.id))),
      );
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
      setHistoryState("listo");
      window.requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      });
    } catch (error) {
      if (historialPendienteRef.current !== recibidosDuranteConsulta) return;
      if (error instanceof ApiError && error.status === 404) {
        salirPorSalaEliminada();
        return;
      }
      setHistoryError(error instanceof ApiError ? error.detail.mensaje : "No pudimos recuperar el historial.");
      setHistoryState("error");
    } finally {
      if (historialPendienteRef.current === recibidosDuranteConsulta) historialPendienteRef.current = null;
    }
  }

  useEffect(() => {
    if (!id || preview) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadHistory();
    // El historial se recarga también al reconectar.
    return () => { historialPendienteRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, preview, user?.uid]);

  useEffect(() => {
    if (!id || preview || !user) return;
    leavingRoomRef.current = false;
    let active = true;
    let liberarWebRTC: (() => void) | undefined;
    let reintento: number | undefined;

    function indicarError(message: string) {
      participantJoinPendingRef.current = false;
      setRoomError(message);
      setParticipantsError(message);
      setParticipantsState("error");
      setConnection("error");
    }

    function marcarMensajePendiente() {
      setMessages((current) => current.map((message) => message.estado === "enviando" ? { ...message, estado: "fallido" } : message));
      setSending(false);
    }

    async function connect() {
      const realtimeUrl = import.meta.env.VITE_REALTIME_URL;
      if (!realtimeUrl) {
        indicarError("El servicio de tiempo real no está configurado.");
        return;
      }
      const token = await getIdToken().catch(() => null);
      if (!active || leavingRoomRef.current) return;
      if (!token) return indicarError("Tu sesión no es válida. Inicia sesión de nuevo.");

      const socket: SocketSala = io(realtimeUrl, {
        autoConnect: false,
        auth: { token },
        transports: ["websocket", "polling"],
      });
      socketRef.current = socket;
      liberarWebRTC = vincularWebRTC(socket, id);

      let algunaAdmision = false;
      let admisionActual = false;
      let renovando = false;
      let renovacionIntentada = false;
      let demoraReintento = 1000;

      function cancelarReintento() {
        window.clearTimeout(reintento);
        reintento = undefined;
      }

      function solicitarIngreso() {
        if (!active || leavingRoomRef.current || !socket.connected || participantJoinPendingRef.current || admisionActual) return;
        setConnection(algunaAdmision ? "reconectando" : "conectando");
        setRoomError("");
        participantJoinPendingRef.current = true;
        setParticipantsError("");
        setParticipantsState("cargando");
        socket.emit("room:join", { roomId: id });
      }

      function reintentar() {
        if (!active || leavingRoomRef.current || renovando) return;
        if (socket.connected) solicitarIngreso();
        else socket.connect();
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
        socket.disconnect();
        if (renovacionIntentada) return indicarError("Tu sesión no es válida. Inicia sesión de nuevo.");
        renovacionIntentada = true;
        renovando = true;
        setConnection("reconectando");
        try {
          const vigente = await user?.getIdToken(true);
          if (!active || leavingRoomRef.current) return;
          if (!vigente) return indicarError("Tu sesión no es válida. Inicia sesión de nuevo.");
          socket.auth = { token: vigente };
          socket.connect();
        } catch {
          if (active && !leavingRoomRef.current) indicarError("No pudimos renovar tu sesión. Inicia sesión de nuevo.");
        } finally {
          renovando = false;
        }
      }

      reintentarIngresoRef.current = () => {
        cancelarReintento();
        renovacionIntentada = false;
        reintentar();
      };

      socket.on("connect", solicitarIngreso);

      socket.on("disconnect", () => {
        admisionActual = false;
        if (leavingRoomRef.current) return;
        setConnection("reconectando");
        participantJoinPendingRef.current = false;
        marcarMensajePendiente();
        setParticipantsError("Se perdió la sincronización en tiempo real con el servidor de Study Room.");
        setParticipantsState("error");
      });

      socket.on("room:joined", (payload) => {
        if (payload.roomId !== id || leavingRoomRef.current) return;
        setRoomName(payload.roomName);
        setEditName(payload.roomName);
        setConnection("conectado");
        setParticipants(payload.onlineUsers.map((participant) => ({ ...participant, online: true })));
        participantJoinPendingRef.current = false;
        setParticipantsError("");
        setParticipantsState("listo");
        cancelarReintento();
        demoraReintento = 1000;
        renovacionIntentada = false;
        if (!admisionActual && algunaAdmision) void loadHistory();
        admisionActual = true;
        algunaAdmision = true;
      });

      socket.on("room:updated", (payload: { roomId: string; roomName: string }) => {
        if (payload.roomId !== id) return;
        setRoomName(payload.roomName);
        setEditName(payload.roomName);
      });

      socket.on("room:error", (payload) => {
        if (payload.roomId && payload.roomId !== id) return;
        if (ERRORES_MULTIMEDIA.has(payload.code)) {
          setErrorMultimedia(payload.message);
          return;
        }
        if (payload.code === "ROOM_NOT_FOUND") {
          salirPorSalaEliminada();
        } else if (payload.code === "INVALID_TOKEN") {
          void renovarSesion();
        } else if (participantJoinPendingRef.current) {
          indicarError(payload.message || "Se perdió la sincronización en tiempo real con el servidor de Study Room.");
          if (payload.code === "AUTH_UNAVAILABLE") programarReintento();
        } else {
          marcarMensajePendiente();
        }
      });

      socket.on("room:deleted", (payload: { roomId: string }) => {
        if (payload.roomId !== id) return;
        salirPorSalaEliminada();
      });

      socket.on("message:new", (message: MensajeSala) => {
        if (message.roomId !== id) return;
        historialPendienteRef.current?.add(message.id);
        setMessages((current) => {
          const persistedIndex = current.findIndex(
            (item) => item.temporal && item.estado === "enviando" &&
              item.senderUid === message.senderUid && item.content === message.content,
          );
          const reconciled = persistedIndex >= 0
            ? current.map((item, index) => index === persistedIndex ? message : item)
            : mergeUnique(current, [message]);
          return reconciled;
        });
        setSending(false);
        if (!nearBottomRef.current) setNewMessages(true);
      });

      socket.on("presence:update", (payload: { roomId: string; uid: string; displayName: string; status: "online" | "offline" }) => {
        if (payload.roomId !== id) return;
        setParticipants((current) => {
          if (payload.status === "online") {
            const exists = current.some((participant) => participant.uid === payload.uid);
            return exists
              ? current.map((participant) => participant.uid === payload.uid ? { ...participant, displayName: payload.displayName, online: true } : participant)
              : [...current, { uid: payload.uid, displayName: payload.displayName, online: true }];
          }
          return current.filter((participant) => participant.uid !== payload.uid);
        });
      });

      socket.on("connect_error", (error) => {
        if (error.message === "INVALID_TOKEN") {
          void renovarSesion();
          return;
        }
        indicarError("No pudimos conectar con el servicio de tiempo real.");
        if (socket.active) setConnection("reconectando");
        else if (error.message === "AUTH_UNAVAILABLE") programarReintento();
      });

      socket.connect();
    }

    void connect();
    return () => {
      active = false;
      window.clearTimeout(reintento);
      reintentarIngresoRef.current = null;
      participantJoinPendingRef.current = false;
      liberarWebRTC?.();
      const socket = socketRef.current;
      if (socket) {
        if (socket.connected) socket.emit("room:leave", { roomId: id });
        socket.removeAllListeners();
        socket.disconnect();
      }
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, preview, user?.uid]);

  useEffect(() => {
    if (nearBottomRef.current && messages.length) {
      window.requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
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
      setMessages((current) => mergeUnique(result.messages, current));
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
      window.requestAnimationFrame(() => {
        if (container) container.scrollTop = container.scrollHeight - oldHeight;
      });
    } catch (error) {
      setOlderError(error instanceof ApiError ? error.detail.mensaje : "No pudimos cargar mensajes anteriores.");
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
  }

  function retryMessage(message: MensajeUI) {
    if (connection !== "conectado" || sending) return;
    const socket = socketRef.current;
    if (!socket?.connected) return;
    setMessages((current) =>
      current.map((item) => item.id === message.id ? { ...item, estado: "enviando" } : item),
    );
    setSending(true);
    socket.emit("message:send", { roomId: id, content: message.content });
  }

  function scrollToLatest() {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    nearBottomRef.current = true;
    setNewMessages(false);
  }

  function retryParticipants() {
    if (!reintentarIngresoRef.current) {
      setParticipantsError("No se pudo iniciar la conexión con el servidor de Study Room.");
      setParticipantsState("error");
      return;
    }
    reintentarIngresoRef.current();
  }

  function handleScroll() {
    const container = scrollRef.current;
    if (!container) return;
    const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
    nearBottomRef.current = distance < 120;
    if (nearBottomRef.current) setNewMessages(false);
  }

  async function saveRoom(event: FormEvent) {
    event.preventDefault();
    const limpio = editName.trim();
    setEditError("");
    if (!limpio) {
      setEditError("Escribe un nombre para la sala.");
      return;
    }
    if (limpio.length > 50) {
      setEditError("El nombre no puede superar 50 caracteres.");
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
          ? error.detail.campos?.nombre ?? error.detail.mensaje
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
      navigate("/panel", { replace: true, state: { roomDeleted: true, deletedByOwner: true } });
    } catch (error) {
      setDeleteError(
        error instanceof ApiError
          ? error.detail.mensaje
          : "No pudimos eliminar la sala.",
      );
      setDeletingRoom(false);
    }
  }

  async function copyRoomId() {
    setSuccess("");
    const roomId = id || (preview ? "ALGEBRA" : "");
    if (!roomId) {
      setCopyToast({ tipo: "error", mensaje: "No se pudo copiar el ID de la sala." });
      return;
    }
    try {
      await navigator.clipboard.writeText(roomId);
      setCopyToast({ tipo: "success", mensaje: "ID de la sala copiado." });
    } catch {
      setCopyToast({
        tipo: "error",
        mensaje: "No se pudo copiar el ID. Comprueba los permisos del navegador.",
      });
    }
  }

  function leaveRoom() {
    leavingRoomRef.current = true;
    historialPendienteRef.current = null;
    liberarTodos();
    const socket = socketRef.current;
    if (socket?.connected) socket.emit("room:leave", { roomId: id });
    socket?.disconnect();
    navigate("/panel", { replace: true });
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
  const displayedRoomId = id || (preview ? "ALGEBRA" : "");
  const connectionLabel =
    connection === "conectado" ? "Conectado" :
    connection === "reconectando" ? "Reconectando…" :
    connection === "conectando" ? "Conectando…" : "Sin conexión";
  const connectionTone =
    connection === "conectado" ? "text-emerald-400" :
    connection === "error" ? "text-red-400" : "text-amber-400";
  const connectionDotTone =
    connection === "conectado" ? "bg-emerald-400" :
    connection === "error" ? "bg-red-400" : "bg-amber-400";
  const perfilLocal = profileSummary && user?.uid === profileSummary.uid ? profileSummary : null;
  const nombreLocal = perfilLocal?.username || user?.displayName || (preview ? PARTICIPANTES_PREVIEW[0].displayName : "Tú");
  const avatarLocal = perfilLocal?.avatar || user?.photoURL;
  const medios = { camara, microfono };
  const botonesMedios = (compacto = false) => (["microfono", "camara"] as const).map((dispositivo) => (
    <BotonMedioLocal
      key={dispositivo}
      dispositivo={dispositivo}
      estado={medios[dispositivo].estado}
      compacto={compacto}
      onClick={() => void alternar(dispositivo)}
    />
  ));
  const erroresMedios = (["camara", "microfono"] as const).flatMap((dispositivo) => {
    const medio = medios[dispositivo];
    return medio.estado === "error" ? [<StatusMessage key={dispositivo} type="error">{medio.mensaje}</StatusMessage>] : [];
  });
  if (errorMultimedia) erroresMedios.push(<StatusMessage key="webrtc" type="error">{errorMultimedia}</StatusMessage>);

  return (
    <section className="sala-page flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden bg-[#07111f]">
      {copyToast && (
        <div
          role={copyToast.tipo === "error" ? "alert" : "status"}
          className={`fixed right-4 top-4 z-[60] w-80 max-w-[calc(100vw-2rem)] rounded-lg border p-4 text-sm shadow-2xl ${
            copyToast.tipo === "error"
              ? "border-red-500/40 bg-[#111c2f] text-red-200"
              : "border-emerald-500/40 bg-[#111c2f] text-emerald-200"
          }`}
        >
          {copyToast.mensaje}
        </div>
      )}
      <header className="border-b border-[#1c2b3c] bg-[#0b1627] px-4 py-3 sm:px-6">
        <div className="mx-auto flex w-full max-w-none items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="secondary"
              className="shrink-0 !px-3"
              onClick={() => setLeaveOpen(true)}
            >
              ← <span className="hidden sm:inline">Volver</span>
            </Button>
            <div className="min-w-0">
              <div className="flex min-w-0 flex-col items-start gap-y-1 md:flex-row md:flex-wrap md:items-center md:gap-x-3">
                <h1 className="truncate text-lg font-bold text-white sm:text-xl">
                  {roomName}
                </h1>
                <div className="inline-flex max-w-full shrink-0 items-center overflow-hidden rounded-md border border-[#26384b] bg-[#111c2f]">
                  <span className="min-w-0 truncate px-2 py-1 font-mono text-[11px] text-slate-400">
                    ID: {displayedRoomId}
                  </span>
                  <span aria-hidden="true" className="mx-0.5 h-3.5 w-px shrink-0 bg-slate-500/60" />
                  <button
                    type="button"
                    onClick={() => void copyRoomId()}
                    aria-label="Copiar ID de la sala"
                    title="Copiar ID"
                    className="inline-flex shrink-0 items-center gap-1.5 px-2 py-1 text-[10px] font-medium text-slate-300 transition-colors hover:bg-[#172236] hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
                  >
                    <IconoCopiar className="size-3.5" />
                    <span>Copiar ID</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {owner && (
              <>
                <Button
                  variant="secondary"
                  className="!hidden !px-2 sm:!inline-flex"
                  onClick={() => setEditOpen(true)}
                >
                  Editar sala
                </Button>
                <Button
                  className="!hidden !bg-red-600 !px-2 hover:!bg-red-700 sm:!inline-flex"
                  onClick={() => setDeleteOpen(true)}
                >
                  Eliminar sala
                </Button>
              </>
            )}
          </div>
        </div>
        {owner && (
          <div className="mx-auto mt-2 flex w-full max-w-none gap-2 sm:hidden">
            <Button
              variant="secondary"
              className="min-w-0 flex-1 !px-2"
              onClick={() => setEditOpen(true)}
            >
              Editar sala
            </Button>
            <Button
              className="min-w-0 flex-1 !bg-red-600 !px-2 hover:!bg-red-700"
              onClick={() => setDeleteOpen(true)}
            >
              Eliminar sala
            </Button>
          </div>
        )}
      </header>

      {success && (
        <div className="mx-auto w-full max-w-none px-4 pt-3">
          <StatusMessage type="success">{success}</StatusMessage>
        </div>
      )}

      {roomError && (
        <div className="mx-auto w-full max-w-none px-4 pt-3">
          <StatusMessage type="error">{roomError}</StatusMessage>
          {connection === "error" && (
            <div className="mt-3 flex gap-2">
              <Button onClick={() => window.location.reload()} variant="secondary">
                Reintentar
              </Button>
              <Button onClick={() => navigate("/panel", { replace: true })}>
                Volver al panel
              </Button>
            </div>
          )}
        </div>
      )}

      <div className={`relative mx-auto grid min-h-0 w-full max-w-none flex-1 grid-cols-1 gap-3 p-3 pb-20 md:p-4 md:pb-4 ${panel ? "md:grid-cols-[minmax(0,1fr)_320px]" : "md:grid-cols-1"}`}>
        <aside
          className={`sala-panel fixed inset-0 z-50 flex min-h-0 flex-col overflow-hidden border border-[#1c2b3c] bg-[#07111f] shadow-2xl md:static md:z-auto md:order-2 md:h-full md:rounded-lg md:bg-[#0d1c2d] md:shadow-none ${
            panel ? "" : "hidden"
          }`}
          aria-label="Panel de chat y participantes"
        >
          <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[#1c2b3c] px-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPanel("chat")}
                aria-pressed={panel === "chat"}
                className={`rounded-md border px-3 py-2 text-xs transition-colors active:scale-[.97] ${
                  panel === "chat"
                    ? "border-blue-500/60 bg-[#102039] font-semibold text-white"
                    : "border-transparent text-slate-300 hover:bg-[#172236]"
                }`}
              >
                Chat ({participants.length})
              </button>
              <button
                type="button"
                onClick={() => setPanel("participantes")}
                aria-pressed={panel === "participantes"}
                className={`rounded-md border px-3 py-2 text-xs transition-colors active:scale-[.97] ${
                  panel === "participantes"
                    ? "border-blue-500/60 bg-[#102039] font-semibold text-white"
                    : "border-transparent text-slate-300 hover:bg-[#172236]"
                }`}
              >
                Participantes ({participants.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPanel(null)}
              className="rounded-full border border-[#26384b] px-2.5 py-1 text-slate-300 transition-colors hover:bg-[#172236] hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
              aria-label="Cerrar panel"
            >
              ×
            </button>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2 border-b border-[#1c2b3c] p-2 md:hidden">
            {botonesMedios()}
          </div>
          {erroresMedios.length > 0 && (
            <div className="max-h-[28dvh] shrink-0 space-y-2 overflow-y-auto p-2 md:hidden">
              {erroresMedios}
            </div>
          )}

          {panel === "chat" && (
            <>
          {historyState === "cargando" ? (
            <div role="status" className="flex flex-1 items-center justify-center gap-3 text-sm text-slate-300">
              <Spinner /> Cargando historial…
            </div>
          ) : (
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className="sala-scrollbar-hidden relative min-h-0 flex-1 overflow-y-auto px-3 py-3"
              aria-live="polite"
            >
              {hasMore && (
                <div className="mb-3 text-center">
                  {olderError && <p role="alert" className="mb-2 text-xs text-red-400">{olderError}</p>}
                  <Button variant="secondary" className="w-full !py-2" onClick={() => void loadOlder()} disabled={loadingOlder}>
                    {loadingOlder && <Spinner />}
                    {loadingOlder ? "Cargando…" : olderError ? "Reintentar carga anterior" : "Cargar mensajes anteriores"}
                  </Button>
                </div>
              )}
              {historyState === "error" && messages.length === 0 ? (
                <div className="flex h-full min-h-48 flex-col items-center justify-center px-4 text-center">
                  <div className="flex size-11 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10 text-lg font-bold text-red-300">
                    !
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-white">No pudimos cargar los mensajes</h3>
                  <p role="alert" className="mt-1 max-w-xs text-xs text-slate-400">{historyError}</p>
                  <Button variant="secondary" className="mt-4" onClick={() => void loadHistory()}>
                    Reintentar
                  </Button>
                </div>
              ) : (
                <>
                  {historyState === "error" && (
                    <div className="mb-3 rounded-lg border border-red-500/20 p-3 text-center">
                      <p role="alert" className="text-xs text-red-300">{historyError}</p>
                      <Button variant="secondary" className="mt-2" onClick={() => void loadHistory()}>
                        Reintentar
                      </Button>
                    </div>
                  )}
              {messages.length === 0 && historyState === "listo" ? (
                <div className="flex h-full min-h-48 flex-col items-center justify-center text-center">
                  <div className="flex size-11 items-center justify-center rounded-xl border border-blue-500/20 bg-blue-500/10 text-blue-300"><IconoChat className="size-5" /></div>
                  <h3 className="mt-3 text-sm font-semibold text-white">Aún no hay mensajes</h3>
                  <p className="mt-1 max-w-52 text-xs text-slate-400">Sé la primera persona en iniciar la conversación.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {messages.map((message) => {
                    const own = ownMessage(message);
                    return (
                      <article key={message.id} className={`flex ${own ? "justify-end" : "justify-start"}`} aria-label={`Mensaje de ${message.senderName || "usuario"}`}>
                        <div className={`max-w-[88%] rounded-lg px-3 py-2 ${own ? "bg-[#2563eb] text-white" : "border border-[#1c2b3c] bg-[#111c2f] text-slate-100"}`}>
                          <div className="mb-1 flex items-center gap-2 text-[10px]">
                            <span className="font-semibold">{own ? "Tú" : message.senderName || "Usuario eliminado"}</span>
                            <time className={own ? "text-blue-100" : "text-slate-400"} dateTime={message.createdAt}>
                              {formatTime(message.createdAt)}
                            </time>
                          </div>
                          <p className="break-words whitespace-pre-wrap text-sm">{message.content}</p>
                          {message.estado === "enviando" && <p className="mt-1 text-[11px] text-blue-100">Enviando…</p>}
                          {message.estado === "fallido" && (
                            <div className="mt-1 flex items-center gap-2 text-[11px]">
                              <span>No enviado</span>
                              <button type="button" className="underline" onClick={() => retryMessage(message)}>Reintentar</button>
                            </div>
                          )}
                        </div>
                      </article>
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
              className="absolute bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-full bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg"
            >
              Mensajes nuevos
            </button>
          )}

          <form onSubmit={sendMessage} className="shrink-0 border-t border-[#1c2b3c] p-2" aria-label="Enviar mensaje">
            <label htmlFor="mensaje-sala" className="sr-only">Escribe un mensaje</label>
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
              <Button type="submit" aria-label="Enviar mensaje" className="shrink-0 !px-3" disabled={preview || connection !== "conectado" || !draft.trim() || sending}>
                {sending && <Spinner />}
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4">
                  <path d="m22 2-7 20-4-9-9-4Z" />
                  <path d="M22 2 11 13" />
                </svg>
              </Button>
            </div>
            <div className="mt-1 flex items-center justify-between px-1 text-[10px] text-slate-500">
              <span>Presiona Enter para enviar</span>
              <span className={connectionTone}>
                ● {connectionLabel}
              </span>
            </div>
          </form>
            </>
          )}

          {panel === "participantes" && (
            <div className="sala-scrollbar-hidden min-h-0 flex-1 overflow-y-auto p-3">
              <div className="mb-3 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                <span>En esta sala</span>
                <span>{participants.length} miembros</span>
              </div>
              {participantsState === "cargando" ? (
                <div role="status" className="flex h-48 flex-col items-center justify-center gap-3 text-sm text-slate-300">
                  <Spinner />
                  <span>Cargando participantes…</span>
                </div>
              ) : participantsState === "error" ? (
                <div className="flex h-48 flex-col items-center justify-center px-4 text-center">
                  <div className="flex size-11 items-center justify-center rounded-full border border-red-500/20 bg-red-500/10 text-red-300">
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
                      <path d="M8.5 8.5a5 5 0 0 1 7 0l1 1M15.5 15.5a5 5 0 0 1-7 0l-1-1" />
                      <path d="m3 3 18 18M5 12v-.5M19 12v.5" />
                      <path d="M12 2v2M12 20v2" />
                    </svg>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-white">No se pudo cargar la lista de participantes</h3>
                  <p role="alert" className="mt-1 max-w-xs text-xs text-slate-400">
                    {participantsError || "Se perdió la sincronización en tiempo real con el servidor de Study Room."}
                  </p>
                  <Button variant="secondary" className="mt-4 !py-2 text-xs" onClick={retryParticipants}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3.5">
                      <path d="M20 7v5h-5" />
                      <path d="M4.93 4.93A9 9 0 0 1 20 12M4 17v-5h5" />
                      <path d="M19.07 19.07A9 9 0 0 1 4 12" />
                    </svg>
                    Reintentar sincronización
                  </Button>
                </div>
              ) : participants.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center text-center">
                  <p className="font-semibold text-white">No hay otros participantes</p>
                  <p className="mt-1 text-xs text-slate-400">Comparte el ID para invitar compañeros.</p>
                  <Button className="mt-4" variant="secondary" onClick={() => void copyRoomId()}>
                    Copiar ID
                  </Button>
                </div>
              ) : (
                <ul className="space-y-2">
                  {participants.map((participant) => (
                    <li key={participant.uid} className="flex items-center gap-3 rounded-lg border border-[#1c2b3c] bg-[#111c2f] p-3">
                      <div
                        aria-hidden="true"
                        style={{ backgroundColor: colorParticipante(participant) }}
                        className="flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                      >
                        {inicialParticipante(participant.displayName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white">
                          {participant.displayName || "Usuario"}
                          {participant.uid === user?.uid ? " (Tú)" : ""}
                        </p>
                        <p className="truncate text-[11px] text-slate-400">
                          {participant.uid === user?.uid ? "Tú" : "Invitado"}
                          {owner && participant.uid === user?.uid ? " · Anfitrión" : ""}
                        </p>
                      </div>
                      <IconoMicrofono className={`size-4 shrink-0 ${participant.online ? "text-emerald-400" : "text-slate-500"}`} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>

        <main className="relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-[#1c2b3c] bg-[#0d1c2d] md:order-1">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#1c2b3c] px-4">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className={`size-2 rounded-full ${connectionDotTone}`} />
              {connectionLabel}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
            <div role="status" className="sr-only">{pares.length} conexiones remotas en la sala</div>
            <section aria-label="Audio y video de participantes" className="min-h-0 flex-1 overflow-y-auto">
              <div className={`mx-auto grid min-h-full gap-3 ${pares.length ? "auto-rows-[minmax(9.5rem,1fr)] sm:grid-cols-2" : "max-w-3xl grid-cols-1"}`}>
                <TarjetaParticipante
                  nombre={nombreLocal === "Tú" ? "Tú" : `${nombreLocal} (Tú)`}
                  avatar={avatarLocal}
                  stream={videoLocal}
                  camara={camara.estado === "activo"}
                  microfono={microfono.estado === "activo"}
                  estado={camara.estado === "solicitando" || microfono.estado === "solicitando" ? "Solicitando permisos…" : undefined}
                  local
                />
                {pares.map((par) => (
                  <TarjetaParticipante
                    key={par.socketId}
                    nombre={par.uid === user?.uid ? `${nombreLocal} (otra conexión)` : par.displayName}
                    avatar={par.uid === user?.uid ? avatarLocal : undefined}
                    stream={par.stream}
                    camara={par.cameraEnabled}
                    microfono={par.microphoneEnabled}
                    estado={par.estado === "failed" ? "No se pudo conectar el audio y video" : par.estado === "disconnected" ? "Audio y video interrumpidos" : par.estado === "connected" ? undefined : "Conectando audio y video…"}
                  />
                ))}
              </div>
            </section>
            {erroresMedios.length > 0 && (
              <div className={`mx-auto max-h-[32dvh] w-full max-w-2xl shrink-0 space-y-2 overflow-y-auto ${panel ? "hidden md:block" : ""}`}>
                {erroresMedios}
              </div>
            )}
          </div>

          <div className="hidden shrink-0 border-t border-[#1c2b3c] p-3 md:block">
            <div className="flex flex-wrap justify-center gap-2">
              {botonesMedios()}
              <button type="button" disabled title="Próximamente" className="inline-flex items-center gap-2 rounded-md border border-[#26384b] bg-[#172536] px-3 py-2 text-xs text-slate-300 disabled:cursor-not-allowed">
                <IconoPantalla className="size-4 text-blue-400" /> Compartir pantalla
              </button>
              <button
                type="button"
                onClick={() => setPanel(panel === "chat" ? null : "chat")}
                aria-pressed={panel === "chat"}
                className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold transition-colors active:scale-[.97] ${panel === "chat" ? "border-blue-500 bg-blue-600 text-white" : "border-[#26384b] bg-[#172536] text-slate-300 hover:bg-[#21344a]"}`}
              >
                <IconoChat className="size-4" /> Chat
                <span className="rounded-full bg-slate-700 px-1.5 text-[10px]">{participants.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setPanel(panel === "participantes" ? null : "participantes")}
                aria-pressed={panel === "participantes"}
                className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold transition-colors active:scale-[.97] ${panel === "participantes" ? "border-blue-500 bg-blue-600 text-white" : "border-[#26384b] bg-[#172536] text-slate-300 hover:bg-[#21344a]"}`}
              >
                <IconoParticipantes className="size-4" /> Participantes
                <span className="rounded-full bg-slate-700 px-1.5 text-[10px]">{participants.length}</span>
              </button>
            </div>
          </div>
        </main>
      </div>

      {panel === null && (
        <nav aria-label="Controles de la sala" className="fixed bottom-3 left-1/2 z-20 grid w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 grid-cols-5 gap-1 rounded-lg border border-[#1c2b3c] bg-[#0d1c2d] p-1.5 shadow-xl md:hidden">
          {botonesMedios(true)}
          <button type="button" disabled title="Próximamente" className="flex min-w-0 flex-col items-center gap-1 rounded-md py-1.5 text-[10px] text-slate-400 active:scale-[.97]">
            <IconoPantalla className="size-4 text-blue-400" /><span>Pantalla</span>
          </button>
          <button
            type="button"
            onClick={() => setPanel("chat")}
            className="relative flex min-w-0 flex-col items-center gap-1 rounded-md bg-blue-600 py-1.5 text-[10px] font-semibold text-white transition-colors active:scale-[.97]"
          >
            <IconoChat className="size-4" /><span>Chat</span>
            <span className="absolute right-1 top-0 rounded-full bg-red-500 px-1 text-[9px] leading-3">{participants.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setPanel("participantes")}
            className="relative flex min-w-0 flex-col items-center gap-1 rounded-md py-1.5 text-[10px] font-semibold text-slate-300 transition-colors hover:bg-[#172236] active:scale-[.97]"
          >
            <IconoParticipantes className="size-4 text-blue-400" /><span className="whitespace-nowrap">{participants.length} pers.</span>
            <span className="absolute right-1 top-0 rounded-full bg-slate-700 px-1 text-[9px] leading-3">{participants.length}</span>
          </button>
        </nav>
      )}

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
              {editError && <StatusMessage type="error">{editError}</StatusMessage>}
              <TextField
                id="editar-sala-nombre"
                label="Nombre de la sala"
                value={editName}
                maxLength={50}
                onChange={(event) => {
                  setEditName(event.target.value);
                  setEditError("");
                }}
                error={editError && !editName.trim() ? editError : undefined}
                disabled={savingRoom}
                helpText={`Máximo 50 caracteres (${editName.trim().length}/50).`}
              />
              <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
                <Button variant="secondary" onClick={() => setEditOpen(false)} disabled={savingRoom}>Cancelar</Button>
                <Button type="submit" disabled={savingRoom}>
                  {savingRoom && <Spinner />}
                  {savingRoom ? "Guardando…" : editError ? "Reintentar" : "Guardar cambios"}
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
            {deleteError && <StatusMessage type="error">{deleteError}</StatusMessage>}
            <p className="text-sm text-slate-300">
              Esta acción eliminará la sala y redirigirá a todos los participantes conectados al panel.
            </p>
            <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setDeleteOpen(false)} disabled={deletingRoom}>Cancelar</Button>
              <Button className="!bg-red-600 hover:!bg-red-700" onClick={() => void confirmDeleteRoom()} disabled={deletingRoom}>
                {deletingRoom && <Spinner />}
                {deletingRoom ? "Eliminando…" : deleteError ? "Reintentar" : "Eliminar sala"}
              </Button>
            </div>
          </Modal>
        </>
      )}

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        tone="danger"
        title="¿Salir de la sala?"
        description="Confirmación de desconexión"
      >
        <p className="text-sm text-slate-300">
          Si sales de la sala, se desconectará tu cámara y tu micrófono en tiempo real y tendrás que volver a ingresar con el código.
        </p>
        <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setLeaveOpen(false)}>Permanecer en la sala</Button>
          <Button className="!bg-red-600 hover:!bg-red-700" onClick={leaveRoom}>Confirmar salida</Button>
        </div>
      </Modal>
    </section>
  );
}

