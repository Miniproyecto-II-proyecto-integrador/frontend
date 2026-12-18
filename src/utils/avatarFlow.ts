import { validateAvatarFile } from './avatarPolicy.ts';

export class AvatarSaveError extends Error {
  readonly originalError: unknown;
  readonly cleanupFailed: boolean;

  constructor(
    originalError: unknown,
    cleanupFailed: boolean,
  ) {
    super('No se pudo guardar la nueva foto de perfil.');
    this.name = 'AvatarSaveError';
    this.originalError = originalError;
    this.cleanupFailed = cleanupFailed;
  }
}

export type AvatarSaveDependencies<TUpload, TProfile> = {
  currentUid: () => string | null;
  upload: (file: File, uid: string) => Promise<TUpload & { url: string }>;
  patchAvatar: (body: { avatar: string }) => Promise<TProfile>;
  deleteUploaded: (uploaded: TUpload & { url: string }) => Promise<void>;
  deletePrevious: (uid: string, url: string) => Promise<void>;
};

export async function saveAvatar<TUpload, TProfile>(
  file: File,
  uid: string,
  previousAvatar: string,
  dependencies: AvatarSaveDependencies<TUpload, TProfile>,
): Promise<{ profile: TProfile; previousAvatarCleanupFailed: boolean }> {
  const validationError = validateAvatarFile(file);
  if (validationError) throw new Error(validationError);
  if (dependencies.currentUid() !== uid) {
    throw new Error('Tu sesión cambió. Vuelve a iniciar sesión.');
  }

  const uploaded = await dependencies.upload(file, uid);
  if (uploaded.url.length > 2048) {
    let cleanupFailed = false;
    if (dependencies.currentUid() === uid) {
      try {
        await dependencies.deleteUploaded(uploaded);
      } catch {
        cleanupFailed = true;
      }
    } else {
      cleanupFailed = true;
    }
    throw new AvatarSaveError(
      new Error('La URL de la foto excede el límite permitido por el perfil.'),
      cleanupFailed,
    );
  }

  if (dependencies.currentUid() !== uid) {
    throw new AvatarSaveError(new Error('Tu sesión cambió. Vuelve a iniciar sesión.'), true);
  }

  let profile: TProfile;
  try {
    profile = await dependencies.patchAvatar({ avatar: uploaded.url });
  } catch (error) {
    let cleanupFailed = false;
    if (dependencies.currentUid() === uid) {
      try {
        await dependencies.deleteUploaded(uploaded);
      } catch {
        cleanupFailed = true;
      }
    } else {
      cleanupFailed = true;
    }
    throw new AvatarSaveError(error, cleanupFailed);
  }

  let previousAvatarCleanupFailed = false;
  if (previousAvatar && previousAvatar !== uploaded.url) {
    if (dependencies.currentUid() !== uid) {
      previousAvatarCleanupFailed = true;
    } else {
      try {
        await dependencies.deletePrevious(uid, previousAvatar);
      } catch {
        previousAvatarCleanupFailed = true;
      }
    }
  }

  return { profile, previousAvatarCleanupFailed };
}
