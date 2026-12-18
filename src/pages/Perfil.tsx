import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";
import { auth } from "../auth/firebase";
import {
  deletePreviousAvatar,
  deleteUploadedAvatar,
  uploadAvatar,
} from "../auth/avatars";
import { ApiError, getProfile, updateProfile } from "../auth/users";
import type { Profile } from "../auth/users";
import { AvatarSaveError, saveAvatar } from "../utils/avatarFlow";
import { notifyAvatarUpdate } from "../utils/avatarUpdates";
import { AVATAR_MIME_TYPES, validateAvatarFile } from "../utils/avatarPolicy";
import Avatar from "../components/Avatar";
import { avatarOptions } from "../components/avatarOptions";
import Button from "../components/Button";
import EliminarCuenta from "../components/EliminarCuenta";
import { IconoCamara } from "../components/icons";
import Spinner from "../components/Spinner";
import StatusMessage from "../components/StatusMessage";
import TextField from "../components/TextField";

type Fields = {
  nombres: string;
  apellidos: string;
  username: string;
  correo: string;
  avatar: string;
};
type FieldErrors = Partial<Record<keyof Fields, string>>;
type Foto = { file: File; url: string };

const esFoto = (valor: string) => /^(https:\/\/|blob:)/i.test(valor);
const enfocar = (id: string) =>
  window.setTimeout(() => document.getElementById(id)?.focus(), 0);

function desdePerfil(p: Profile): Fields {
  return {
    nombres: p.nombres,
    apellidos: p.apellidos,
    username: p.username,
    correo: p.email,
    avatar: p.avatar,
  };
}

function validar(f: Fields): FieldErrors {
  const next: FieldErrors = {};
  if (!f.nombres.trim()) next.nombres = "Escribe tus nombres.";
  else if (f.nombres.trim().length > 60)
    next.nombres = "Usa hasta 60 caracteres.";
  if (!f.apellidos.trim()) next.apellidos = "Escribe tus apellidos.";
  else if (f.apellidos.trim().length > 60)
    next.apellidos = "Usa hasta 60 caracteres.";
  if (!/^[A-Za-z0-9_]{3,20}$/.test(f.username.trim()))
    next.username =
      "Usa de 3 a 20 caracteres: letras, números o guion bajo (_), sin espacios.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.correo.trim()))
    next.correo = "Escribe un correo válido.";
  return next;
}

function Dato({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">
        {label}
      </dt>
      <dd
        className={`mt-1 break-words text-base text-slate-100 ${mono ? "font-mono" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}

export default function Perfil() {
  const { user, setProfileSummary } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadState, setLoadState] = useState<"cargando" | "error" | "listo">(
    "cargando",
  );
  const [loadError, setLoadError] = useState("");
  const [intento, setIntento] = useState(0);

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Fields>({
    nombres: "",
    apellidos: "",
    username: "",
    correo: "",
    avatar: "avatar-1",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");
  const [cleanupWarning, setCleanupWarning] = useState(false);
  const [avatarSyncWarning, setAvatarSyncWarning] = useState("");

  const [foto, setFoto] = useState<Foto | null>(null);
  const [fotoError, setFotoError] = useState("");
  const [fotoAnuncio, setFotoAnuncio] = useState("");
  const inputFoto = useRef<HTMLInputElement>(null);
  const urlsCreadas = useRef<string[]>([]);

  useEffect(() => {
    document.title = "Perfil | Study Room";
  }, []);

  // Libera las URLs locales de las fotos al salir de la página
  useEffect(() => {
    const urls = urlsCreadas.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    let active = true;
    getProfile()
      .then((data) => {
        if (active) {
          setProfile(data);
          setLoadState("listo");
        }
      })
      .catch((error) => {
        if (!active) return;
        setLoadError(
          error instanceof ApiError
            ? error.detail.mensaje
            : "No pudimos cargar tu perfil. Inténtalo de nuevo.",
        );
        setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, [intento]);

  function reintentarCarga() {
    setLoadState("cargando");
    setIntento((n) => n + 1);
  }

  function change(field: keyof Fields, value: string) {
    setForm((old) => ({ ...old, [field]: value }));
    setErrors((old) => ({ ...old, [field]: undefined }));
  }

  function descartarFoto() {
    if (foto) URL.revokeObjectURL(foto.url);
    setFoto(null);
  }

  function elegirAvatar(id: string) {
    descartarFoto();
    setFotoError("");
    change("avatar", id);
  }

  function elegirFoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // permite volver a elegir el mismo archivo
    if (!file) return;
    const validationError = validateAvatarFile(file);
    if (validationError) {
      setFotoError(validationError);
      return;
    }
    const url = URL.createObjectURL(file);
    urlsCreadas.current.push(url);
    if (foto) URL.revokeObjectURL(foto.url);
    setFoto({ file, url });
    setFotoAnuncio(`Foto seleccionada: ${file.name}`);
    setFotoError("");
  }

  function quitarFoto() {
    setFotoError("");
    if (foto) descartarFoto();
    else if (esFoto(form.avatar)) change("avatar", "avatar-1");
    setFotoAnuncio("Foto de perfil quitada.");
    enfocar("perfil-subir-foto");
  }

  function empezarEdicion() {
    if (!profile) return;
    setForm(desdePerfil(profile));
    setErrors({});
    setGeneral("");
    setSaved(false);
    setCleanupWarning(false);
    setAvatarSyncWarning("");
    setFoto(null);
    setFotoError("");
    setFotoAnuncio("");
    setEditing(true);
    enfocar("perfil-nombres");
  }

  function cancelar() {
    descartarFoto();
    setFotoError("");
    setEditing(false);
    setErrors({});
    setGeneral("");
    enfocar("perfil-editar");
  }

  async function guardar() {
    if (!profile) return;
    const next = validar(form);
    setErrors(next);
    setGeneral("");
    const first = Object.keys(next)[0];
    if (first) {
      enfocar(`perfil-${first}`);
      return;
    }
    if (foto && !user?.uid) {
      setFotoError("Tu sesión no es válida. Vuelve a iniciar sesión.");
      return;
    }
    setSaving(true);
    setFotoError("");
    setAvatarSyncWarning("");
    let profileFieldsSaved = false;
    let avatarToSync: string | null = null;
    try {
      const actualizado = await updateProfile({
        nombres: form.nombres.trim(),
        apellidos: form.apellidos.trim(),
        username: form.username.trim(),
        email: form.correo.trim(),
        avatar: foto ? profile.avatar : form.avatar,
      });
      setProfile(actualizado);
      setProfileSummary(actualizado);
      profileFieldsSaved = true;

      let falloLimpiezaFotoAnterior = false;
      if (foto && user?.uid) {
        setUploadingPhoto(true);
        const resultado = await saveAvatar(foto.file, user.uid, profile.avatar, {
          currentUid: () => auth?.currentUser?.uid ?? null,
          upload: uploadAvatar,
          patchAvatar: (body) => updateProfile(body),
          deleteUploaded: deleteUploadedAvatar,
          deletePrevious: deletePreviousAvatar,
        });
        setProfile(resultado.profile);
        setProfileSummary(resultado.profile);
        falloLimpiezaFotoAnterior = resultado.previousAvatarCleanupFailed;
        avatarToSync = resultado.profile.avatar;
      } else if (profile.avatar !== actualizado.avatar) {
        avatarToSync = actualizado.avatar;
        try {
          await deletePreviousAvatar(profile.uid, profile.avatar);
        } catch {
          falloLimpiezaFotoAnterior = true;
        }
      }

      if (avatarToSync && user?.uid) {
        try {
          const response = await notifyAvatarUpdate({
            uid: user.uid,
            avatar: avatarToSync,
          });
          if (!response.ok) setAvatarSyncWarning(response.message);
        } catch {
          setAvatarSyncWarning(
            "El perfil se guardó, pero no se pudo notificar el avatar a una sala activa. Se sincronizará al reconectar.",
          );
        }
      }

      if (foto) descartarFoto();
      setEditing(false);
      setSaved(true);
      setSavedMessage(
        foto
          ? "La foto de perfil se actualizó correctamente."
          : "Tu perfil se actualizó correctamente.",
      );
      setCleanupWarning(falloLimpiezaFotoAnterior);
      enfocar("perfil-editar");
    } catch (error) {
      if (error instanceof AvatarSaveError || (foto && profileFieldsSaved)) {
        const originalError = error instanceof AvatarSaveError
          ? error.originalError
          : error;
        const mensaje = originalError instanceof ApiError
          ? originalError.detail.mensaje
          : originalError instanceof Error && originalError.message
            ? originalError.message
            : "No pudimos subir o guardar la foto. Comprueba tu conexión y la configuración de Firebase Storage.";
        const avisoLimpieza = error instanceof AvatarSaveError && error.cleanupFailed
          ? " La foto anterior se conserva, pero no se pudo confirmar la eliminación del archivo nuevo."
          : "";
        setFotoError(`${mensaje}${avisoLimpieza}`);
        enfocar("perfil-subir-foto");
        return;
      }
      const correoEnUso =
        error instanceof ApiError &&
        error.detail.codigo === "CORREO_YA_REGISTRADO";
      if (
        error instanceof ApiError &&
        (error.detail.campos || correoEnUso)
      ) {
        const campos = error.detail.campos ?? {};
        const nextErrors: FieldErrors = {
          nombres: campos.nombres,
          apellidos: campos.apellidos,
          username: campos.username,
          correo: correoEnUso
            ? "Este correo está en uso, intenta con otro."
            : campos.email ?? campos.correo,
          avatar: campos.avatar,
        };
        setErrors(nextErrors);
        const firstCampo = Object.keys(nextErrors).find(
          (campo) => nextErrors[campo as keyof Fields],
        );
        if (firstCampo) enfocar(`perfil-${firstCampo}`);
        else setGeneral(error.detail.mensaje);
      } else {
        setGeneral(
          error instanceof ApiError
            ? error.detail.mensaje
            : "No pudimos guardar tus cambios. Inténtalo de nuevo.",
        );
      }
    } finally {
      setSaving(false);
      setUploadingPhoto(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void guardar();
  }

  const fotoActual = esFoto(form.avatar) ? form.avatar : null;
  const vistaPrevia = foto?.url ?? fotoActual;
  const primerError = (
    ["nombres", "apellidos", "username", "correo"] as const
  ).find((campo) => Boolean(errors[campo]));

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-4 border-b border-[#1c2b3c] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
            Ajustes de cuenta
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Mi perfil
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Gestiona tu identidad pública y tu correo de estudio.
          </p>
        </div>
        {loadState === "listo" && !editing && (
          <Button
            id="perfil-editar"
            variant="secondary"
            onClick={empezarEdicion}
          >
            Editar perfil
          </Button>
        )}
      </header>

      <div className="mt-6 space-y-6">
        {loadState === "cargando" && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-lg border border-[#1c2b3c] bg-[#0d1c2d] p-6 text-sm text-slate-300"
          >
            <Spinner className="size-5" /> Cargando tu perfil…
          </div>
        )}

        {loadState === "error" && (
          <div className="space-y-4">
            <StatusMessage type="error">{loadError}</StatusMessage>
            <div className="flex justify-center">
              <Button onClick={reintentarCarga}>Reintentar</Button>
            </div>
          </div>
        )}

        {loadState === "listo" && profile && (
          <>
            <div role="status" aria-live="polite" aria-atomic="true">
              {saved && !editing && (
                <StatusMessage type="success" live={false}>
                  {savedMessage}
                  {cleanupWarning && (
                    <> La foto anterior no se pudo eliminar; tu avatar nuevo ya está guardado.</>
                  )}
                </StatusMessage>
              )}
            </div>
            <div role="alert" aria-live="assertive" aria-atomic="true">
              {avatarSyncWarning && !editing && (
                <StatusMessage type="error" live={false}>{avatarSyncWarning}</StatusMessage>
              )}
            </div>

            <div className="rounded-lg border border-[#1c2b3c] bg-[#0d1c2d] p-6 sm:p-8">
              {!editing ? (
                <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                  <Avatar
                    value={profile.avatar}
                    className="size-20 shrink-0 border-2 border-[#273647]"
                  />
                  <dl className="grid flex-1 gap-5 sm:grid-cols-2">
                    <Dato label="Nombres" value={profile.nombres} />
                    <Dato label="Apellidos" value={profile.apellidos} />
                    <Dato
                      label="Nombre de usuario"
                      value={`@${profile.username}`}
                      mono
                    />
                    <Dato
                      label="Correo electrónico"
                      value={profile.email}
                      mono
                    />
                  </dl>
                </div>
              ) : (
                <form
                  onSubmit={submit}
                  noValidate
                  className="space-y-5"
                  aria-label="Editar perfil"
                >
                  {general && (
                    <StatusMessage type="error">{general}</StatusMessage>
                  )}

                  <div className="grid gap-5 sm:grid-cols-2">
                    <fieldset disabled={saving} className="min-w-0 space-y-3">
                      <legend className="text-sm font-medium text-slate-300">
                        Avatar de perfil
                      </legend>
                      <p className="text-xs text-slate-400">
                        Elige un avatar predeterminado o sube tu propia foto.
                      </p>

                      <div className="flex flex-wrap gap-2">
                        {avatarOptions.map((avatar) => (
                          <label
                            key={avatar.id}
                            className={`flex size-12 cursor-pointer items-center justify-center rounded-full border-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-300 ${!foto && form.avatar === avatar.id ? "border-blue-300" : "border-transparent"}`}
                          >
                            <input
                              className="sr-only"
                              aria-label={`Avatar: ${avatar.label}`}
                              type="radio"
                              name="avatar"
                              value={avatar.id}
                              checked={!foto && form.avatar === avatar.id}
                              onChange={() => elegirAvatar(avatar.id)}
                            />
                            <Avatar value={avatar.id} className="size-10" />
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    <div className="flex min-w-0 flex-col gap-3 border-t border-[#1c2b3c] pt-4 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
                      <div className="flex flex-row items-start gap-3 sm:items-center">
                        {vistaPrevia ? (
                          <img
                            src={vistaPrevia}
                            alt=""
                            className="size-14 shrink-0 rounded-full border-2 border-blue-300 object-cover"
                          />
                        ) : (
                          <div
                            aria-hidden="true"
                            className="flex size-14 shrink-0 items-center justify-center rounded-full border border-dashed border-[#273647] text-slate-400"
                          >
                            <IconoCamara className="size-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap gap-2">
                            <Button
                              id="perfil-subir-foto"
                              variant="secondary"
                              onClick={() => inputFoto.current?.click()}
                              aria-describedby="perfil-foto-ayuda"
                              disabled={saving}
                            >
                              <IconoCamara className="size-4" />
                              {vistaPrevia ? "Cambiar foto" : "Subir foto"}
                            </Button>
                            {vistaPrevia && (
                              <Button
                                variant="secondary"
                                className="!border-red-400/60 !text-red-300 hover:!bg-red-500/10"
                                onClick={quitarFoto}
                                disabled={saving}
                              >
                                Quitar foto
                              </Button>
                            )}
                          </div>
                          <p
                            id="perfil-foto-ayuda"
                            className="text-xs text-slate-400"
                          >
                            JPG, PNG o WebP, hasta 5 MB.
                          </p>
                          {foto && (
                            <p className="truncate text-xs text-emerald-300">
                              Foto seleccionada: {foto.file.name}
                            </p>
                          )}
                          <div role="alert" aria-live="assertive" aria-atomic="true">
                            {fotoError && (
                              <p className="text-xs font-medium text-red-300">
                                {fotoError}
                              </p>
                            )}
                          </div>
                          {uploadingPhoto && (
                            <p role="status" className="text-xs text-blue-200">
                              <Spinner className="mr-2 inline-flex size-3" />
                              Subiendo y guardando foto…
                            </p>
                          )}
                          <span
                            role="status"
                            aria-live="polite"
                            aria-atomic="true"
                            className="sr-only"
                          >
                            {fotoAnuncio}
                          </span>
                        </div>
                        <input
                          ref={inputFoto}
                          type="file"
                          accept={AVATAR_MIME_TYPES.join(",")}
                          aria-hidden="true"
                          className="hidden"
                          tabIndex={-1}
                          disabled={saving}
                          onChange={elegirFoto}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      id="perfil-nombres"
                      label="Nombres"
                      autoComplete="given-name"
                      value={form.nombres}
                      onChange={(e) => change("nombres", e.target.value)}
                      error={errors.nombres}
                      announceError={primerError === "nombres"}
                      disabled={saving}
                    />
                    <TextField
                      id="perfil-apellidos"
                      label="Apellidos"
                      autoComplete="family-name"
                      value={form.apellidos}
                      onChange={(e) => change("apellidos", e.target.value)}
                      error={errors.apellidos}
                      announceError={primerError === "apellidos"}
                      disabled={saving}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      id="perfil-username"
                      label="Nombre de usuario"
                      autoComplete="username"
                      helpText="De 3 a 20 letras, números o guion bajo (_), sin espacios."
                      value={form.username}
                      onChange={(e) => change("username", e.target.value)}
                      error={errors.username}
                      announceError={primerError === "username"}
                      disabled={saving}
                    />
                    <TextField
                      id="perfil-correo"
                      label="Correo electrónico"
                      type="email"
                      autoComplete="email"
                      helpText="Se usa para invitaciones y recuperación de cuenta."
                      value={form.correo}
                      onChange={(e) => change("correo", e.target.value)}
                      error={errors.correo}
                      announceError={primerError === "correo"}
                      disabled={saving}
                    />
                  </div>

                  <div className="flex flex-col-reverse gap-2.5 border-t border-[#1c2b3c] pt-5 sm:flex-row sm:justify-end">
                    <Button
                      variant="secondary"
                      onClick={cancelar}
                      disabled={saving}
                    >
                      Cancelar
                    </Button>
                    <Button type="submit" disabled={saving}>
                      {saving && <Spinner />}
                      {saving
                        ? "Guardando cambios…"
                        : general
                          ? "Reintentar"
                          : "Guardar cambios"}
                    </Button>
                  </div>
                </form>
              )}
            </div>

            <EliminarCuenta />
          </>
        )}
      </div>
    </section>
  );
}
