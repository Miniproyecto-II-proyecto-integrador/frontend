import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { io, type Socket } from "socket.io-client";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Button from "./Button";
import Modal from "./Modal";
import Spinner from "./Spinner";
import StatusMessage from "./StatusMessage";
import TextField from "./TextField";

const TIMEOUT_CONEXION_MS = 30_000;

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function UnirseSalaModal({ open, onClose }: Props) {
  const { getIdToken } = useAuth();
  const navigate = useNavigate();
  const socketRef = useRef<Socket | null>(null);
  const timeoutRef = useRef<number | undefined>(undefined);
  const [roomId, setRoomId] = useState("");
  const [error, setError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!open) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = undefined;
      socketRef.current?.disconnect();
      socketRef.current = null;
    }
  }, [open]);

  useEffect(
    () => () => {
      window.clearTimeout(timeoutRef.current);
      socketRef.current?.disconnect();
      socketRef.current = null;
    },
    [],
  );

  function cerrar() {
    if (connecting || success) return;
    setError("");
    setRoomId("");
    setSuccess(false);
    onClose();
  }

  async function unir(event: FormEvent) {
    event.preventDefault();
    if (connecting || success) return;
    const limpio = roomId.trim();
    setError("");
    if (!limpio) {
      setError("Escribe el ID de la sala.");
      document.getElementById("unirse-sala-id")?.focus();
      return;
    }

    const realtimeUrl = import.meta.env.VITE_REALTIME_URL;
    if (!realtimeUrl) {
      setError("El servicio de tiempo real no está configurado.");
      return;
    }

    setConnecting(true);
    let tokenTimedOut = false;
    try {
      const token = await Promise.race([
        getIdToken(),
        new Promise<null>((resolve) => {
          timeoutRef.current = window.setTimeout(() => {
            tokenTimedOut = true;
            resolve(null);
          }, TIMEOUT_CONEXION_MS);
        }),
      ]);
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = undefined;
      if (!token) {
        setConnecting(false);
        setError(tokenTimedOut
          ? "La validación de tu sesión tardó demasiado. Inténtalo nuevamente."
          : "Tu sesión no es válida. Inicia sesión de nuevo.");
        return;
      }

      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = undefined;
      socketRef.current?.disconnect();
      const socket = io(realtimeUrl, {
        auth: { token },
        transports: ["websocket", "polling"],
        timeout: TIMEOUT_CONEXION_MS,
      });
      socketRef.current = socket;

      let ingresoSolicitado = false;
      let unido = false;

      function limpiarSocket() {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = undefined;
        if (socketRef.current === socket) {
          socket.removeAllListeners();
          socket.disconnect();
          socketRef.current = null;
        }
      }

      function fallar(mensaje: string) {
        if (socketRef.current !== socket) return;
        limpiarSocket();
        setConnecting(false);
        setError(mensaje);
      }

      function programarTimeout(mensaje: string) {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = window.setTimeout(() => fallar(mensaje), TIMEOUT_CONEXION_MS);
      }

      programarTimeout("No pudimos conectar con el servicio de tiempo real. Comprueba tu conexión e inténtalo nuevamente.");

      socket.on("connect", () => {
        if (unido || ingresoSolicitado) return;
        ingresoSolicitado = true;
        programarTimeout("La sala no confirmó el ingreso a tiempo. Inténtalo nuevamente.");
        socket.emit("room:join", { roomId: limpio });
      });

      socket.on("disconnect", () => {
        if (unido) return;
        ingresoSolicitado = false;
        programarTimeout("No pudimos conectar con el servicio de tiempo real. Comprueba tu conexión e inténtalo nuevamente.");
      });

      socket.once("room:joined", ({ roomId: joinedId }: { roomId: string }) => {
        unido = true;
        limpiarSocket();
        setConnecting(false);
        setSuccess(true);
        window.setTimeout(() => {
          onClose();
          navigate(`/salas/${encodeURIComponent(joinedId)}`);
        }, 700);
      });

      socket.once(
        "room:error",
        ({ code, message }: { code: string; message: string }) => {
          limpiarSocket();
          setConnecting(false);
          setError(
            code === "ROOM_NOT_FOUND"
              ? "Sala no encontrada. Verifica el ID e inténtalo de nuevo."
              : code === "INVALID_TOKEN"
                ? "Tu sesión no es válida. Inicia sesión de nuevo."
                : message || "No pudimos ingresar a la sala.",
          );
        },
      );

      socket.on("connect_error", (connectionError: Error) => {
        if (connectionError.message === "INVALID_TOKEN") {
          fallar("Tu sesión no es válida. Inicia sesión de nuevo.");
        }
      });
    } catch {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = undefined;
      setConnecting(false);
      socketRef.current?.disconnect();
      socketRef.current = null;
      setError(tokenTimedOut
        ? "La validación de tu sesión tardó demasiado. Inténtalo nuevamente."
        : "No pudimos iniciar la conexión. Inténtalo nuevamente.");
    }
  }

  return (
    <Modal
      open={open}
      onClose={cerrar}
      dismissible={!connecting}
      title="Unirse a una sala"
      description="Ingresa el ID compartido por el anfitrión."
    >
      <form onSubmit={unir} noValidate className="space-y-4">
        {success && <StatusMessage type="success">Te uniste correctamente a la sala.</StatusMessage>}
        <TextField
          id="unirse-sala-id"
          label="ID de la sala"
          placeholder="Ej. ALGEBRA-2026"
          helpText="Puedes pegar el ID con espacios; se eliminarán al inicio y al final."
          value={roomId}
          onChange={(event) => {
            setRoomId(event.target.value);
            setError("");
          }}
          error={error || undefined}
          readOnly={connecting || success}
          disabled={success}
          autoComplete="off"
        />
        <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={cerrar} disabled={connecting || success}>
            Cancelar
          </Button>
          <Button
            type="submit"
            aria-busy={connecting}
            aria-disabled={connecting || success || undefined}
            className={connecting ? "cursor-not-allowed opacity-60" : ""}
            disabled={success}
          >
            {connecting && <Spinner />}
            {connecting ? "Ingresando…" : error ? "Reintentar" : "Unirse"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
