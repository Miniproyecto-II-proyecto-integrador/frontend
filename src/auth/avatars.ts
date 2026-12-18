import type { StorageReference } from 'firebase/storage';
import { auth, firebaseApp, firebaseStorageBucket } from './firebase';
import { validateAvatarFile } from '../utils/avatarPolicy';
import { AvatarSaveError } from '../utils/avatarFlow';

async function getStorageService() {
  if (!firebaseApp || !firebaseStorageBucket) return null;
  const sdk = await import('firebase/storage');
  return {
    sdk,
    storage: sdk.getStorage(firebaseApp, `gs://${firebaseStorageBucket}`),
  };
}

export type UploadedAvatar = {
  reference: StorageReference;
  uid: string;
  operationId: string;
  url: string;
};

function isAvatarReference(reference: StorageReference, uid: string) {
  const [folder, owner, filename, ...extra] = reference.fullPath.split('/');
  return reference.bucket === firebaseStorageBucket &&
    folder === 'avatars' &&
    owner === uid &&
    extra.length === 0 &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$/.test(filename ?? '');
}

export async function uploadAvatar(file: File, uid: string): Promise<UploadedAvatar> {
  const validationError = validateAvatarFile(file);
  if (validationError) throw new Error(validationError);
  const service = await getStorageService();
  if (!service) throw new Error('Firebase Storage no está configurado para este proyecto.');
  if (auth?.currentUser?.uid !== uid) throw new Error('Tu sesión cambió. Vuelve a iniciar sesión.');

  const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
  const operationId = crypto.randomUUID();
  const reference = service.sdk.ref(service.storage, `avatars/${uid}/${operationId}.${extension}`);
  const uploaded: UploadedAvatar = { reference, uid, operationId, url: '' };

  await service.sdk.uploadBytes(reference, file, {
    contentType: file.type,
    customMetadata: { ownerUid: uid, operationId },
  });
  try {
    uploaded.url = await service.sdk.getDownloadURL(reference);
  } catch (error) {
    let cleanupFailed = false;
    if (auth?.currentUser?.uid === uid) {
      try {
        await deleteUploadedAvatar(uploaded);
      } catch {
        cleanupFailed = true;
      }
    } else {
      cleanupFailed = true;
    }
    throw new AvatarSaveError(error, cleanupFailed);
  }
  return uploaded;
}

export async function deleteUploadedAvatar(uploaded: UploadedAvatar): Promise<void> {
  const service = await getStorageService();
  if (!service || auth?.currentUser?.uid !== uploaded.uid) return;
  if (!isAvatarReference(uploaded.reference, uploaded.uid)) return;
  const metadata = await service.sdk.getMetadata(uploaded.reference);
  if (
    auth?.currentUser?.uid !== uploaded.uid ||
    metadata.customMetadata?.ownerUid !== uploaded.uid ||
    metadata.customMetadata?.operationId !== uploaded.operationId
  ) return;
  await service.sdk.deleteObject(uploaded.reference);
}

export async function deletePreviousAvatar(uid: string, url: string): Promise<void> {
  if (!firebaseApp || !firebaseStorageBucket || auth?.currentUser?.uid !== uid) return;

  const service = await getStorageService();
  if (!service) return;
  let reference: StorageReference;
  try {
    reference = service.sdk.ref(service.storage, url);
  } catch {
    return;
  }
  if (!isAvatarReference(reference, uid)) return;

  const metadata = await service.sdk.getMetadata(reference);
  if (
    auth?.currentUser?.uid !== uid ||
    metadata.customMetadata?.ownerUid !== uid
  ) return;
  await service.sdk.deleteObject(reference);
}
