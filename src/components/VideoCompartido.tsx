import { useEffect, useRef, useState } from "react";
import Button from "./Button";
import Spinner from "./Spinner";

type Props = {
  stream: MediaStream | null;
  nombre: string;
};

export default function VideoCompartido({ stream, nombre }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [listo, setListo] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) {
      setListo(false);
      setError(false);
      return;
    }

    let vigente = true;
    setListo(false);
    setError(false);
    video.srcObject = stream;
    void video.play().catch(() => {
      if (vigente) setError(true);
    });
    return () => {
      vigente = false;
      video.srcObject = null;
    };
  }, [stream]);

  async function reproducir() {
    try {
      await videoRef.current?.play();
      setError(false);
    } catch {
      setError(true);
    }
  }

  return (
    <div className="relative flex min-h-32 min-w-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-[var(--sala-borde)] bg-[#020a12]">
      {stream && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label={`Pantalla compartida por ${nombre}`}
          className="absolute inset-0 size-full object-contain"
          onLoadedData={() => setListo(true)}
          onPlaying={() => setListo(true)}
        />
      )}
      {(!stream || !listo || error) && (
        <div className="relative z-10 flex max-w-sm flex-col items-center gap-2 px-4 py-6 text-center">
          {error ? (
            <>
              <p role="alert" className="text-sm text-red-200">
                No se pudo mostrar la pantalla compartida.
              </p>
              <Button variant="secondary" onClick={() => void reproducir()}>
                Reintentar reproducción
              </Button>
            </>
          ) : (
            <p role="status" className="flex items-center gap-2 text-sm text-slate-300">
              <Spinner />
              {stream ? "Conectando con la pantalla compartida…" : "Esperando la transmisión de pantalla…"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
