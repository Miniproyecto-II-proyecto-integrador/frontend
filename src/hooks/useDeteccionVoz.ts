import { useEffect, useState } from "react";

type ActividadVoz = {
  pista: MediaStreamTrack;
  hablando: boolean;
};

let contextoCompartido: AudioContext | null = null;
let referenciasContexto = 0;

function adquirirContexto() {
  if (!contextoCompartido || contextoCompartido.state === "closed") {
    contextoCompartido = new AudioContext();
  }
  referenciasContexto += 1;
  return contextoCompartido;
}

function liberarContexto(contexto: AudioContext) {
  referenciasContexto -= 1;
  if (referenciasContexto === 0 && contextoCompartido === contexto) {
    contextoCompartido = null;
    void contexto.close();
  }
}

export function useDeteccionVoz(pista: MediaStreamTrack | null) {
  const [actividad, setActividad] = useState<ActividadVoz | null>(null);

  useEffect(() => {
    if (!pista || pista.readyState !== "live" || !pista.enabled) return;

    const contexto = adquirirContexto();
    const fuente = contexto.createMediaStreamSource(new MediaStream([pista]));
    const analizador = contexto.createAnalyser();
    analizador.fftSize = 512;
    fuente.connect(analizador);

    const muestras = new Uint8Array(analizador.fftSize);
    let vozAnterior = false;
    let frame = 0;
    let cerrado = false;
    const limpiar = () => {
      if (cerrado) return;
      cerrado = true;
      if (frame) window.cancelAnimationFrame(frame);
      pista.removeEventListener("ended", alTerminar);
      fuente.disconnect();
      analizador.disconnect();
      liberarContexto(contexto);
    };
    const alTerminar = () => {
      setActividad({ pista, hablando: false });
      limpiar();
    };
    const medir = () => {
      analizador.getByteTimeDomainData(muestras);
      let energia = 0;
      for (const muestra of muestras) {
        const amplitud = (muestra - 128) / 128;
        energia += amplitud * amplitud;
      }
      const nivel = Math.sqrt(energia / muestras.length);
      const detectada = vozAnterior ? nivel > 0.025 : nivel > 0.045;
      if (detectada !== vozAnterior) {
        vozAnterior = detectada;
        setActividad({ pista, hablando: detectada });
      }
      frame = window.requestAnimationFrame(medir);
    };

    pista.addEventListener("ended", alTerminar);
    frame = window.requestAnimationFrame(medir);

    return limpiar;
  }, [pista]);

  return Boolean(pista && actividad?.pista === pista && actividad.hablando);
}
