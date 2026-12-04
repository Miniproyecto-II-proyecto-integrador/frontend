import { useEffect, useRef, useState } from "react";
import Avatar from "./Avatar";
import Button from "./Button";
import { IconoCamara, IconoCamaraApagada, IconoMicrofono } from "./icons";

type Props = {
  nombre: string;
  avatar?: string | null;
  stream: MediaStream | null;
  camara: boolean | null;
  microfono: boolean | null;
  estado?: string;
  local?: boolean;
};

function etiqueta(dispositivo: string, estado: boolean | null) {
  return `${dispositivo} ${estado === null ? "sin informar" : estado ? "activo" : "apagado"}`;
}

export default function TarjetaParticipante({ nombre, avatar, stream, camara, microfono, estado, local = false }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [audioBloqueado, setAudioBloqueado] = useState<MediaStream | null>(null);
  const Camara = camara ? IconoCamara : IconoCamaraApagada;
  const nombreVisible = nombre.trim() || "Usuario";
  const visible = Boolean(camara && stream?.getVideoTracks().length);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    let vigente = true;
    video.srcObject = stream;
    void video.play().catch((error: unknown) => {
      if (vigente && !local && error instanceof DOMException && error.name === "NotAllowedError") setAudioBloqueado(stream);
    });
    return () => {
      vigente = false;
      video.srcObject = null;
    };
  }, [stream, local]);

  async function reproducir() {
    try {
      await videoRef.current?.play();
      setAudioBloqueado(null);
    } catch {
      setAudioBloqueado(stream);
    }
  }

  return (
    <article className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-[#26384b] bg-[#111c2f]">
      <div className="relative flex min-h-28 flex-1 items-center justify-center overflow-hidden bg-[#051424]">
        {stream && (
          <video ref={videoRef} autoPlay playsInline muted={local}
            aria-label={local ? "Vista previa de tu cámara" : `Audio y video de ${nombreVisible}`}
            className={`absolute inset-0 h-full w-full object-contain ${visible ? "" : "opacity-0"}`}
            onPlaying={() => setAudioBloqueado(null)}
          />
        )}
        {!visible && (avatar ? <Avatar value={avatar} className="size-12 sm:size-16" /> : (
          <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-[#172536] text-lg font-semibold text-white sm:size-16">
            {Array.from(nombreVisible)[0].toLocaleUpperCase("es-CO")}
          </span>
        ))}
        {!local && stream && audioBloqueado === stream && (
          <Button className="absolute bottom-2 !py-1.5" onClick={() => void reproducir()} aria-label={`Reproducir audio de ${nombreVisible}`}>
            Reproducir audio
          </Button>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-white" title={nombreVisible}>{nombreVisible}</h3>
          {estado && <p role="status" className="text-xs text-slate-400">{estado}</p>}
        </div>
        <div className="flex shrink-0 gap-2">
          <span role="img" aria-label={etiqueta("Video", camara)} title={etiqueta("Video", camara)} className={camara ? "text-emerald-400" : "text-slate-400"}>
            <Camara className="size-4" />
          </span>
          <span role="img" aria-label={etiqueta("Micrófono", microfono)} title={etiqueta("Micrófono", microfono)} className={microfono ? "text-emerald-400" : "text-slate-400"}>
            <IconoMicrofono className="size-4" />
          </span>
        </div>
      </div>
    </article>
  );
}
