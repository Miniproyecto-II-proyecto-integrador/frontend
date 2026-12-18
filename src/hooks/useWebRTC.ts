import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { Candidato, ConexionRemota, SenalWebRTC, SocketSala } from "../types/webrtc";

type Pistas = Record<"audio" | "video", MediaStreamTrack | null>;
type VistaConexion = ConexionRemota & {
  stream: MediaStream | null;
  estado: RTCPeerConnectionState | "esperando";
};

type Par = {
  identidad: ConexionRemota;
  pc: RTCPeerConnection | null;
  stream: MediaStream | null;
  estado: VistaConexion["estado"];
  cola: Promise<void>;
  candidatos: Candidato[];
  ultimaOferta: string | null;
};

type MostrarError = (error: string, autocerrar?: boolean) => void;

const TIPOS = ["audio", "video"] as const;
const MAX_SENALES_EN_ESPERA = 128;
const TIMEOUT_SENALES_INICIALES_MS = 10_000;
export const ERRORES_MULTIMEDIA = new Set([
  "INVALID_MEDIA_STATE", "TOO_MANY_PENDING_MEDIA_STATES",
  "INVALID_SIGNAL", "INVALID_SIGNAL_TARGET", "TOO_MANY_PENDING_SIGNALS",
]);

function candidatoDeDescripcion(candidato: Candidato, descripcion: RTCSessionDescription) {
  if (!candidato.usernameFragment || !descripcion.sdp) return true;
  return descripcion.sdp.split(/\r?\n/).includes(`a=ice-ufrag:${candidato.usernameFragment}`);
}

function gestionarLlamada(
  socket: SocketSala,
  roomId: string,
  obtenerPistas: () => Pistas,
  mostrarPares: (pares: VistaConexion[]) => void,
  mostrarError: MostrarError,
) {
  const pares = new Map<string, Par>();
  const senalesPrevias: { fromId: string; signal: SenalWebRTC }[] = [];
  let iceServers: RTCIceServer[] | undefined;
  let listaInicial: Set<string> | undefined;
  let admitido = false;
  let ingresoConfirmado = false;
  let timeoutSenales: number | undefined;
  let publicado: string | undefined;
  let versionPublicacion = 0;
  let pistaVideoReemplazo: MediaStreamTrack | null | undefined;

  function mostrar() {
    mostrarPares([...pares.values()].map(({ identidad, stream, estado }) => ({ ...identidad, stream, estado })));
  }

  function vigente(par: Par) {
    return admitido && socket.connected && pares.get(par.identidad.socketId) === par;
  }

  function emitir(par: Par, signal: SenalWebRTC) {
    if (vigente(par)) socket.emit("webrtc:signal", { roomId, targetId: par.identidad.socketId, signal });
  }

  function cerrarPar(par: Par) {
    if (par.pc) {
      par.pc.onicecandidate = null;
      par.pc.ontrack = null;
      par.pc.onconnectionstatechange = null;
      par.pc.close();
    }
    pares.delete(par.identidad.socketId);
    par.candidatos.length = 0;
  }

  function reiniciar() {
    window.clearTimeout(timeoutSenales);
    timeoutSenales = undefined;
    admitido = false;
    ingresoConfirmado = false;
    for (const par of pares.values()) cerrarPar(par);
    iceServers = undefined;
    listaInicial = undefined;
    senalesPrevias.length = 0;
    publicado = undefined;
    pistaVideoReemplazo = undefined;
    versionPublicacion++;
  }

  function cancelarConexion() {
    reiniciar();
    mostrarPares([]);
    mostrarError("");
  }

  function registrar(identidad: ConexionRemota) {
    const anterior = pares.get(identidad.socketId);
    if (anterior) {
      anterior.identidad = identidad;
      return anterior;
    }
    const par: Par = { identidad, pc: null, stream: null, estado: "esperando", cola: Promise.resolve(), candidatos: [], ultimaOferta: null };
    pares.set(identidad.socketId, par);
    return par;
  }

  function encolar(par: Par, operacion: () => Promise<void>) {
    // Descripciones, candidatos y cambios de pista del mismo par conservan su orden local.
    par.cola = par.cola.then(async () => {
      if (vigente(par)) await operacion();
    }).catch(() => {
      if (vigente(par)) {
        par.estado = "failed";
        mostrar();
      }
    });
  }

  function conectar(par: Par) {
    if (par.pc) return par.pc;
    const pc = new RTCPeerConnection({ iceServers });
    par.pc = pc;
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate?.candidate) return;
      const { candidate: valor, sdpMid, sdpMLineIndex, usernameFragment } = candidate.toJSON();
      if (valor) emitir(par, { type: "candidate", candidate: valor, sdpMid, sdpMLineIndex, usernameFragment });
    };
    pc.ontrack = ({ track }) => {
      if (!vigente(par)) return;
      par.stream ??= new MediaStream();
      par.stream.addTrack(track);
      mostrar();
    };
    pc.onconnectionstatechange = () => {
      if (!vigente(par)) return;
      par.estado = pc.connectionState;
      mostrar();
    };
    return pc;
  }

  async function adjuntarPistas(par: Par, pc: RTCPeerConnection) {
    for (const tipo of TIPOS) {
      if (!vigente(par)) return;
      const transceptores = pc.getTransceivers().filter((item) => item.receiver.track.kind === tipo);
      // Tras un rollback pueden quedar transceptores sin asociar a la descripción actual.
      const transceptor = transceptores.find((item) => item.mid !== null) ?? transceptores[0];
      const pista = tipo === "video" && pistaVideoReemplazo !== undefined
        ? pistaVideoReemplazo
        : obtenerPistas()[tipo];
      if (transceptor && transceptor.sender.track !== pista) await transceptor.sender.replaceTrack(pista);
    }
  }

  async function publicarMedios() {
    if (!admitido || !socket.connected) return;
    const { video, audio } = obtenerPistas();
    const estado = {
      cameraEnabled: pistaVideoReemplazo === undefined && video?.readyState === "live" && video.enabled,
      microphoneEnabled: audio?.readyState === "live" && audio.enabled,
    };
    const clave = JSON.stringify(estado);
    if (publicado === clave) return;
    const version = ++versionPublicacion;
    try {
      const respuesta = await socket.timeout(5000).emitWithAck("media:state", { roomId, ...estado });
      if (!admitido || !socket.connected || version !== versionPublicacion) return;
      if (!respuesta.ok) {
        mostrarError(respuesta.message);
        return;
      }
      publicado = clave;
      mostrarError("");
    } catch {
      if (admitido && socket.connected && version === versionPublicacion) {
        mostrarError("No pudimos sincronizar el estado de cámara y micrófono.");
      }
    }
  }

  function intentarAdmitir() {
    if (!ingresoConfirmado || admitido) return;
    if (typeof RTCPeerConnection === "undefined") {
      mostrarError("El audio y video no están disponibles en esta conexión. Puedes seguir usando el chat.");
      return;
    }
    if (iceServers === undefined || listaInicial === undefined) {
      if (timeoutSenales === undefined) {
        timeoutSenales = window.setTimeout(() => {
          timeoutSenales = undefined;
          if (!admitido) {
            mostrarError("El audio y video tardaron demasiado en estar disponibles. Puedes seguir usando el chat.");
          }
        }, TIMEOUT_SENALES_INICIALES_MS);
      }
      return;
    }

    window.clearTimeout(timeoutSenales);
    timeoutSenales = undefined;
    admitido = true;
    mostrarError("");
    mostrar();
    publicarMedios();
    procesarSenalesPrevias();
    for (const socketId of listaInicial) {
      const par = pares.get(socketId);
      if (par) ofertar(par);
    }
  }

  function emitirDescripcion(par: Par, pc: RTCPeerConnection) {
    const descripcion = pc.localDescription;
    if (descripcion?.type === "offer" || descripcion?.type === "answer") {
      emitir(par, { type: descripcion.type, sdp: descripcion.sdp });
    }
  }

  function ofertar(par: Par, reintento = false) {
    encolar(par, async () => {
      if (par.pc && !reintento) return;
      const pc = conectar(par);
      if (!pc.getTransceivers().length) {
        for (const tipo of TIPOS) pc.addTransceiver(tipo, { direction: "sendrecv" });
      }
      await adjuntarPistas(par, pc);
      if (!vigente(par)) return;
      await pc.setLocalDescription(await pc.createOffer({ iceRestart: reintento }));
      emitirDescripcion(par, pc);
    });
  }

  function recibir(par: Par, signal: SenalWebRTC) {
    encolar(par, async () => {
      if (signal.type === "candidate") {
        const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = signal;
        const datos = { candidate, sdpMid, sdpMLineIndex, usernameFragment };
        const pc = par.pc;
        if (pc?.remoteDescription && candidatoDeDescripcion(datos, pc.remoteDescription)) {
          await pc.addIceCandidate(datos);
        } else if (par.candidatos.length < MAX_SENALES_EN_ESPERA) {
          par.candidatos.push(datos);
        }
        return;
      }

      const pc = signal.type === "offer" ? conectar(par) : par.pc;
      if (!pc) return;
      if (signal.type === "answer" && pc.signalingState !== "have-local-offer") return;
      if (signal.type === "offer") {
        if (signal.sdp === par.ultimaOferta) return;
        const cede = (socket.id ?? "") > par.identidad.socketId;
        if (pc.signalingState !== "stable" && !cede) return;
        // setRemoteDescription aplica el rollback implícito cuando las dos ofertas se cruzan.
        await pc.setRemoteDescription(signal);
        par.ultimaOferta = signal.sdp;
        for (const transceptor of pc.getTransceivers()) {
          if (transceptor.mid !== null) transceptor.direction = "sendrecv";
        }
        await adjuntarPistas(par, pc);
        if (!vigente(par)) return;
        await pc.setLocalDescription(await pc.createAnswer());
        emitirDescripcion(par, pc);
      } else {
        await pc.setRemoteDescription(signal);
      }

      const descripcion = pc.remoteDescription;
      for (const candidato of par.candidatos.splice(0)) {
        if (!vigente(par)) return;
        if (descripcion && candidatoDeDescripcion(candidato, descripcion)) {
          // Un candidato inválido u obsoleto no debe descartar los demás.
          try { await pc.addIceCandidate(candidato); } catch { /* puede pertenecer a una oferta cruzada */ }
        }
      }
    });
  }

  function procesarSenalesPrevias() {
    for (const mensaje of senalesPrevias.splice(0)) {
      const par = pares.get(mensaje.fromId);
      if (par) recibir(par, mensaje.signal);
      else senalesPrevias.push(mensaje);
    }
  }

  const alRecibirIce = (payload: { roomId: string; iceServers: RTCIceServer[] }) => {
    if (payload.roomId !== roomId) return;
    iceServers = payload.iceServers;
    if (ingresoConfirmado && !admitido) intentarAdmitir();
  };
  const alRecibirPares = (payload: { roomId: string; peers: ConexionRemota[] }) => {
    if (payload.roomId !== roomId) return;
    const peers = payload.peers.filter((par) => par.socketId !== socket.id);
    listaInicial = new Set(peers.map((par) => par.socketId));
    for (const par of pares.values()) if (!listaInicial.has(par.identidad.socketId)) cerrarPar(par);
    for (const par of peers) registrar(par);
    if (admitido) {
      mostrar();
      procesarSenalesPrevias();
    } else if (ingresoConfirmado) {
      intentarAdmitir();
    }
  };
  const alEntrarPar = ({ roomId: sala, ...identidad }: { roomId: string } & ConexionRemota) => {
    if (sala !== roomId || identidad.socketId === socket.id) return;
    if (!pares.has(identidad.socketId)) registrar(identidad);
    if (admitido) {
      mostrar();
      procesarSenalesPrevias();
    }
  };
  const alSalirPar = (payload: { roomId: string; socketId: string }) => {
    if (payload.roomId !== roomId) return;
    const par = pares.get(payload.socketId);
    if (par) cerrarPar(par);
    for (let i = senalesPrevias.length - 1; i >= 0; i--) {
      if (senalesPrevias[i].fromId === payload.socketId) senalesPrevias.splice(i, 1);
    }
    if (admitido) mostrar();
  };
  const alErrorSenal = (payload: {
    roomId: string;
    targetId: string;
    code: "PEER_LEFT";
  }) => {
    if (payload.roomId !== roomId || payload.code !== "PEER_LEFT") return;
    alSalirPar({ roomId: payload.roomId, socketId: payload.targetId });
    mostrarError("El participante al que intentas conectar ya no está en la sala.", true);
  };
  const alRecibirSenal = (payload: { roomId: string; fromId: string; signal: SenalWebRTC }) => {
    if (payload.roomId !== roomId || payload.fromId === socket.id) return;
    const par = pares.get(payload.fromId);
    if (admitido && par) recibir(par, payload.signal);
    else if (senalesPrevias.length < MAX_SENALES_EN_ESPERA) senalesPrevias.push(payload);
  };
  const alCambiarMedios = ({ roomId: sala, socketId, cameraEnabled, microphoneEnabled }: {
    roomId: string; socketId: string; cameraEnabled: boolean | null; microphoneEnabled: boolean | null;
  }) => {
    if (sala !== roomId) return;
    const par = pares.get(socketId);
    if (!par) return;
    par.identidad = { ...par.identidad, cameraEnabled, microphoneEnabled };
    if (admitido) mostrar();
  };
  const alActualizarAvatar = ({ uid, avatar }: { uid: string; avatar: string }) => {
    let actualizado = false;
    for (const par of pares.values()) {
      if (par.identidad.uid !== uid) continue;
      par.identidad = { ...par.identidad, avatar };
      actualizado = true;
    }
    if (admitido && actualizado) mostrar();
  };
  const alConfirmarIngreso = (payload: { roomId: string }) => {
    if (payload.roomId !== roomId || ingresoConfirmado) return;
    ingresoConfirmado = true;
    intentarAdmitir();
  };
  const alCerrarSala = (payload: { roomId: string }) => {
    if (payload.roomId === roomId) cancelarConexion();
  };

  socket.on("webrtc:ice-servers", alRecibirIce);
  socket.on("webrtc:peers", alRecibirPares);
  socket.on("webrtc:peer-joined", alEntrarPar);
  socket.on("webrtc:peer-left", alSalirPar);
  socket.on("webrtc:signal-error", alErrorSenal);
  socket.on("webrtc:signal", alRecibirSenal);
  socket.on("media:state", alCambiarMedios);
  socket.on("avatar:updated", alActualizarAvatar);
  socket.on("room:joined", alConfirmarIngreso);
  socket.on("room:left", alCerrarSala);
  socket.on("room:deleted", alCerrarSala);
  socket.on("disconnect", cancelarConexion);

  return {
    reintentar(socketId: string) {
      const par = pares.get(socketId);
      if (par && vigente(par) && (par.estado === "failed" || par.estado === "disconnected")) {
        par.estado = "connecting";
        mostrar();
        ofertar(par, true);
      }
    },
    actualizarPistas() {
      void publicarMedios();
      for (const par of pares.values()) {
        const pc = par.pc;
        if (pc) encolar(par, () => adjuntarPistas(par, pc));
      }
    },
    actualizarAvatar(uid: string, avatar: string) {
      alActualizarAvatar({ uid, avatar });
    },
    reemplazarPistaVideo(pista: MediaStreamTrack | null) {
      pistaVideoReemplazo = pista;
      void publicarMedios();
      const cambios = [...pares.values()].flatMap((par) => {
        const pc = par.pc;
        if (!pc) return [];
        const cambio = par.cola.then(async () => {
          if (vigente(par)) await adjuntarPistas(par, pc);
        });
        par.cola = cambio.catch(() => {
          if (vigente(par)) {
            par.estado = "failed";
            mostrar();
          }
        });
        return [cambio];
      });
      return Promise.all(cambios).then(() => undefined);
    },
    restaurarPistaVideo() {
      pistaVideoReemplazo = undefined;
      void publicarMedios();
      const cambios = [...pares.values()].flatMap((par) => {
        const pc = par.pc;
        if (!pc) return [];
        const cambio = par.cola.then(async () => {
          if (vigente(par)) await adjuntarPistas(par, pc);
        });
        par.cola = cambio.catch(() => {
          if (vigente(par)) {
            par.estado = "failed";
            mostrar();
          }
        });
        return [cambio];
      });
      return Promise.all(cambios).then(() => undefined);
    },
    cerrar() {
      socket.off("webrtc:ice-servers", alRecibirIce);
      socket.off("webrtc:peers", alRecibirPares);
      socket.off("webrtc:peer-joined", alEntrarPar);
      socket.off("webrtc:peer-left", alSalirPar);
      socket.off("webrtc:signal-error", alErrorSenal);
      socket.off("webrtc:signal", alRecibirSenal);
      socket.off("media:state", alCambiarMedios);
      socket.off("avatar:updated", alActualizarAvatar);
      socket.off("room:joined", alConfirmarIngreso);
      socket.off("room:left", alCerrarSala);
      socket.off("room:deleted", alCerrarSala);
      socket.off("disconnect", cancelarConexion);
      reiniciar();
    },
  };
}

export function useWebRTC(audio: MediaStreamTrack | null, video: MediaStreamTrack | null) {
  const pistas = useRef<Pistas>({ audio, video });
  const sesion = useRef<ReturnType<typeof gestionarLlamada> | null>(null);
  const [pares, setPares] = useState<VistaConexion[]>([]);
  const [errorMultimedia, setErrorMultimedia] = useState("");

  useLayoutEffect(() => {
    pistas.current = { audio, video };
    sesion.current?.actualizarPistas();
  }, [audio, video]);

  const vincularWebRTC = useCallback((
    socket: SocketSala,
    roomId: string,
    mostrarError: MostrarError = setErrorMultimedia,
  ) => {
    sesion.current?.cerrar();
    setPares([]);
    setErrorMultimedia("");
    const nueva = gestionarLlamada(socket, roomId, () => pistas.current, setPares, mostrarError);
    sesion.current = nueva;
    return () => {
      if (sesion.current === nueva) sesion.current = null;
      nueva.cerrar();
    };
  }, []);

  function reintentarPar(socketId: string) {
    sesion.current?.reintentar(socketId);
  }

  return {
    pares,
    errorMultimedia,
    setErrorMultimedia,
    vincularWebRTC,
    reintentarPar,
    actualizarAvatarPar: (uid: string, avatar: string) =>
      sesion.current?.actualizarAvatar(uid, avatar),
    reemplazarPistaVideo: (pista: MediaStreamTrack | null) =>
      sesion.current?.reemplazarPistaVideo(pista) ?? Promise.resolve(),
    restaurarPistaVideo: () =>
      sesion.current?.restaurarPistaVideo() ?? Promise.resolve(),
  };
}
