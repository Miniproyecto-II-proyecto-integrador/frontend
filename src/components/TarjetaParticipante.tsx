import { useEffect, useRef, useState } from "react";
import Avatar from "./Avatar";
import Button from "./Button";
import IconoSalaUX from "./IconoSalaUX";

type Props = {
  nombre: string;
  avatar?: string | null;
  stream: MediaStream | null;
  camara: boolean | null;
  microfono: boolean | null;
  estado?: string;
  local?: boolean;
  anfitrion?: boolean;
  reintentar?: () => void;
  compartiendoPantalla?: boolean;
  camaraPausada?: boolean;
  className?: string;
};

export default function TarjetaParticipante({
  nombre,
  avatar,
  stream,
  camara,
  microfono,
  estado,
  local = false,
  anfitrion,
  reintentar,
  compartiendoPantalla = false,
  camaraPausada = false,
  className = "",
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [audioBloqueado, setAudioBloqueado] = useState<MediaStream | null>(null);
  const nombreVisible = nombre.trim() || "Usuario";
  const visible = Boolean(!compartiendoPantalla && !camaraPausada && camara && stream?.getVideoTracks().length);
  const estadoCamara = camaraPausada
    ? "cámara pausada mientras presenta"
    : camara === null ? "cámara sin informar" : camara ? "cámara encendida" : "cámara apagada";
  const estadoMicrofono = microfono === null ? "micrófono sin informar" : microfono ? "micrófono encendido" : "micrófono apagado";
  const iniciales = nombreVisible.split(/\s+/).filter((parte) => !parte.startsWith("(")).slice(0, 2).map((parte) => Array.from(parte)[0]).join("").toLocaleUpperCase("es-CO");

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    let vigente = true;
    video.srcObject = stream;
    void video.play().catch((error: unknown) => {
      if (
        vigente &&
        !local &&
        stream.getAudioTracks().some((track) => track.readyState === "live") &&
        error instanceof DOMException &&
        error.name === "NotAllowedError"
      ) {
        setAudioBloqueado(stream);
      }
    });
    const audio = audioRef.current;
    const reproducirAudioDisponible = () => {
      if (!audio || !stream.getAudioTracks().some((track) => track.readyState === "live")) return;
      void audio.play().then(() => {
        if (vigente) setAudioBloqueado(null);
      }).catch((error: unknown) => {
        if (vigente && error instanceof DOMException && error.name === "NotAllowedError") {
          setAudioBloqueado(stream);
        }
      });
    };
    if (audio && !local) {
      audio.srcObject = stream;
      stream.addEventListener("addtrack", reproducirAudioDisponible);
      reproducirAudioDisponible();
    }
    return () => {
      vigente = false;
      video.srcObject = null;
      if (audio) {
        stream.removeEventListener("addtrack", reproducirAudioDisponible);
        audio.srcObject = null;
      }
    };
  }, [stream, local]);

  async function reproducir() {
    try {
      await audioRef.current?.play();
      setAudioBloqueado(null);
    } catch {
      setAudioBloqueado(stream);
    }
  }

  return (
    <article role="group" aria-label={`Video de ${nombreVisible}, ${estadoCamara}, ${estadoMicrofono}${compartiendoPantalla ? ", está presentando pantalla" : ""}`}
      className={`flex min-w-0 flex-col overflow-hidden rounded-xl border bg-[#112132] ${local ? "border-blue-500/45" : "border-[#26384b]"} ${className}`}>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {stream && (
          <video ref={videoRef} autoPlay playsInline muted
            aria-label={local ? "Vista previa de tu cámara" : `Video de ${nombreVisible}`}
            className={`absolute inset-0 h-full w-full bg-[#051424] object-contain md:object-cover ${local ? "-scale-x-100" : ""} ${visible ? "" : "opacity-0"}`}
          />
        )}
        {!local && stream && (
          <audio
            ref={audioRef}
            autoPlay
            aria-label={`Audio de ${nombreVisible}`}
            className="sr-only"
          />
        )}
        {!visible && <div className="flex flex-col items-center gap-2 px-1 text-center">
          {avatar ? <Avatar value={avatar} className="size-10 border-2 border-white/10 sm:size-14" /> : (
            <span aria-hidden="true" className={`grid size-10 place-items-center rounded-full border-2 border-white/10 text-sm font-bold text-white sm:size-14 ${local ? "bg-blue-600" : "bg-violet-700"}`}>{iniciales}</span>
          )}
          {!estado && <span className="rounded-full bg-[#051424] px-2 py-0.5 text-xs text-slate-300">
            {camaraPausada ? "Cámara pausada" : compartiendoPantalla ? "Presentando pantalla" : "Sin transmisión de video"}
          </span>}
        </div>}
        {estado && <div role="status" className="absolute inset-x-1 bottom-1 flex flex-wrap items-center justify-center gap-x-2 rounded-md bg-[#051424]/95 p-1 text-center text-xs text-slate-200">
          <span>{estado}</span>
          {reintentar && <Button onClick={reintentar} className="!min-h-8 !px-2 !py-1 !text-xs" aria-label={`Reintentar conexión con ${nombreVisible}`}>Reintentar</Button>}
        </div>}
        {!local && stream && audioBloqueado === stream && (
          <Button className="absolute bottom-2 !py-1.5" onClick={() => void reproducir()} aria-label={`Reproducir audio de ${nombreVisible}`}>
            Reproducir audio
          </Button>
        )}
      </div>
      <div className="flex min-h-8 shrink-0 items-center justify-between gap-1.5 bg-[#051424] px-2 py-1 sm:px-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5">
          <h3 className="truncate text-sm font-semibold text-white" title={nombreVisible}>{nombreVisible}</h3>
          {anfitrion && <span className="hidden rounded border border-blue-500/40 bg-blue-500/10 px-1.5 text-xs text-blue-200 sm:inline">Anfitrión</span>}
        </div>
        <div className="flex shrink-0 gap-1">
          <span role="img" aria-label={estadoCamara} title={estadoCamara} className={`rounded border px-1 ${camara ? "border-emerald-600/60 bg-emerald-950 text-emerald-300" : "border-[#26384b] text-slate-400"}`}>
            <IconoSalaUX nombre={camara ? "videocam" : "videocam_off"} />
          </span>
          <span role="img" aria-label={estadoMicrofono} title={estadoMicrofono} className={`inline-flex items-center gap-1 rounded border px-1 ${microfono ? "border-emerald-600/60 bg-emerald-950 text-emerald-300" : microfono === false ? "border-red-500/40 bg-red-950/50 text-red-300" : "border-[#26384b] text-slate-400"}`}>
            <IconoSalaUX nombre={microfono ? "mic" : "mic_off"} />
            <span aria-hidden="true" className="hidden text-[10px] lg:inline">{microfono === null ? "Sin informar" : microfono ? "Voz" : "Silencio"}</span>
          </span>
        </div>
      </div>
    </article>
  );
}
