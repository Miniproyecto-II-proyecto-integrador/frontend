import { useCallback, useLayoutEffect, useRef, useState } from "react";

export type Dispositivo = "camara" | "microfono";

export type EstadoMedio =
  | { estado: "apagado" | "solicitando" }
  | { estado: "activo"; stream: MediaStream }
  | { estado: "error"; mensaje: string };

type Sesion = { clave: string };
type Control = {
  solicitud?: Sesion;
  detener?: () => void;
};

const APAGADOS: Record<Dispositivo, EstadoMedio> = {
  camara: { estado: "apagado" },
  microfono: { estado: "apagado" },
};

function mensajeDeError(error: unknown, dispositivo: string): string {
  const nombre = error instanceof Error || error instanceof DOMException ? error.name : "";
  switch (nombre) {
    case "NotAllowedError":
      return `Permiso denegado para ${dispositivo}. Habilita el acceso en los permisos de este sitio en tu navegador y vuelve a intentarlo.`;
    case "NotFoundError":
      return `No se encontró ${dispositivo}. Conecta el dispositivo e inténtalo de nuevo.`;
    case "NotReadableError":
    case "AbortError":
      return `No se pudo acceder a ${dispositivo}. Comprueba que el dispositivo esté conectado y cierra otras aplicaciones que lo estén usando.`;
    case "SecurityError":
      return `El navegador bloqueó el acceso a ${dispositivo}. Revisa los permisos de este sitio en el navegador y en el sistema.`;
    default:
      return `No se pudo activar ${dispositivo}. Inténtalo de nuevo.`;
  }
}

function detenerPistas(stream: MediaStream) {
  stream.getTracks().forEach((pista) => pista.stop());
}

export function useMediosLocales(clave: string | null) {
  const sesionRef = useRef<Sesion | null>(null);
  const controlesRef = useRef<Record<Dispositivo, Control>>({ camara: {}, microfono: {} });
  const [vista, setVista] = useState({ clave, ...APAGADOS });
  if (vista.clave !== clave) setVista({ clave, ...APAGADOS });

  const liberarTodos = useCallback(() => {
    sesionRef.current = null;
    for (const control of Object.values(controlesRef.current)) {
      control.detener?.();
      control.detener = undefined;
    }
  }, []);

  useLayoutEffect(() => {
    if (clave !== null) sesionRef.current = { clave };
    return liberarTodos;
  }, [clave, liberarTodos]);

  async function alternar(dispositivo: Dispositivo) {
    const sesion = sesionRef.current;
    if (!sesion || sesion.clave !== clave) return;

    const control = controlesRef.current[dispositivo];
    const nombre = dispositivo === "camara" ? "la cámara" : "el micrófono";
    const actualizar = (nuevo: EstadoMedio) => {
      setVista((actual) => actual.clave === clave ? { ...actual, [dispositivo]: nuevo } : actual);
    };

    if (control.solicitud) {
      if (control.solicitud !== sesion) {
        actualizar({ estado: "error", mensaje: `Todavía hay una solicitud para ${nombre} pendiente. Responde en el navegador y vuelve a intentarlo.` });
      }
      return;
    }
    if (control.detener) {
      control.detener();
      control.detener = undefined;
      actualizar({ estado: "apagado" });
      return;
    }

    const mediaDevices = navigator.mediaDevices;
    if (!window.isSecureContext || typeof mediaDevices?.getUserMedia !== "function") {
      const mensaje = window.isSecureContext
        ? `Este navegador no permite acceder a ${nombre}. Prueba con otro navegador.`
        : `El acceso a ${nombre} requiere abrir la sala mediante HTTPS o en localhost.`;
      actualizar({ estado: "error", mensaje });
      return;
    }

    control.solicitud = sesion;
    actualizar({ estado: "solicitando" });
    try {
      const esCamara = dispositivo === "camara";
      const stream = await mediaDevices.getUserMedia({ video: esCamara, audio: !esCamara });
      // El navegador puede resolver la solicitud después de que se cierre la sala.
      if (sesionRef.current !== sesion) {
        detenerPistas(stream);
        return;
      }

      const [pista] = esCamara ? stream.getVideoTracks() : stream.getAudioTracks();
      const dispositivoPerdido = () => {
        control.detener?.();
        control.detener = undefined;
        actualizar({ estado: "error", mensaje: `Se perdió el acceso a ${nombre}. Comprueba que el dispositivo siga conectado e inténtalo de nuevo.` });
      };
      if (!pista || pista.readyState === "ended") {
        detenerPistas(stream);
        dispositivoPerdido();
        return;
      }
      control.detener = () => {
        pista.removeEventListener("ended", dispositivoPerdido);
        detenerPistas(stream);
      };
      pista.addEventListener("ended", dispositivoPerdido);
      actualizar({ estado: "activo", stream });
    } catch (error) {
      if (sesionRef.current === sesion) actualizar({ estado: "error", mensaje: mensajeDeError(error, nombre) });
    } finally {
      control.solicitud = undefined;
    }
  }

  const medios = vista.clave === clave ? vista : APAGADOS;
  return { camara: medios.camara, microfono: medios.microfono, alternar, liberarTodos };
}
