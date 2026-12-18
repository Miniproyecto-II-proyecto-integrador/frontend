import type { Socket } from "socket.io-client";
import type { MensajeSala } from "../auth/rooms";

type Sala = { roomId: string };
type UsuarioPresente = { uid: string; displayName: string; avatar?: string | null };
type EstadoMedios<T = boolean | null> = { cameraEnabled: T; microphoneEnabled: T };
export type RespuestaAck =
  | { ok: true }
  | { ok: false; code: string; message: string };

export type PresentadorPantalla = {
  socketId: string;
  uid: string;
  displayName: string;
  avatar: string;
  startedAt: string;
};

export type EstadoPantalla = {
  roomId: string;
  presenter: PresentadorPantalla | null;
  reason: "sync" | "started" | "stopped" | "lost" | "left" | "disconnected";
};

export type ConexionRemota = UsuarioPresente & EstadoMedios & { socketId: string };
export type Candidato = RTCIceCandidateInit & { candidate: string };
export type SenalWebRTC =
  | { type: "offer" | "answer"; sdp: string }
  | ({ type: "candidate" } & Candidato);

type EventosServidor = {
  "webrtc:ice-servers": (payload: Sala & { iceServers: RTCIceServer[] }) => void;
  "webrtc:peers": (payload: Sala & { peers: ConexionRemota[] }) => void;
  "webrtc:peer-joined": (payload: Sala & ConexionRemota) => void;
  "webrtc:peer-left": (payload: Sala & { socketId: string }) => void;
  "webrtc:signal-error": (payload: Sala & { targetId: string; code: "PEER_LEFT" }) => void;
  "webrtc:signal": (payload: Sala & { fromId: string; signal: SenalWebRTC }) => void;
  "media:state": (payload: Sala & EstadoMedios & { socketId: string }) => void;
  "screen:state": (payload: EstadoPantalla) => void;
  "room:joined": (payload: Sala & { roomName: string; onlineUsers: UsuarioPresente[] }) => void;
  "room:updated": (payload: Sala & { roomName: string }) => void;
  "room:left": (payload: Sala) => void;
  "room:deleted": (payload: Sala) => void;
  "room:error": (payload: { roomId?: string; code: string; message: string }) => void;
  "presence:update": (payload: Sala & UsuarioPresente & { status: "online" | "offline" }) => void;
  "presence:count": (payload: Sala & { count: number }) => void;
  "message:new": (payload: MensajeSala) => void;
  "avatar:updated": (payload: { uid: string; avatar: string }) => void;
};

type EventosCliente = {
  "room:join": (payload: Sala) => void;
  "room:leave": (payload: Sala) => void;
  "message:send": (payload: Sala & { content: string }) => void;
  "avatar:update": (
    payload: { avatar: string },
    ack?: (respuesta: RespuestaAck) => void,
  ) => void;
  "webrtc:signal": (payload: Sala & { targetId: string; signal: SenalWebRTC }) => void;
  "media:state": (
    payload: Sala & EstadoMedios<boolean>,
    ack?: (respuesta: RespuestaAck) => void,
  ) => void;
  "screen:start": (
    payload: Sala,
    ack?: (respuesta: RespuestaAck) => void,
  ) => void;
  "screen:stop": (
    payload: Sala & { reason?: "stopped" | "lost" },
    ack?: (respuesta: RespuestaAck) => void,
  ) => void;
  "presence:watch": (
    payload: { roomIds: string[] },
    ack?: (respuesta: RespuestaAck) => void,
  ) => void;
};

export type SocketSala = Socket<EventosServidor, EventosCliente>;
