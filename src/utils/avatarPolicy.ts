export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_AVATAR_SIZE = 5 * 1024 * 1024;

export function validateAvatarFile(file: Pick<File, 'type' | 'size'>): string | null {
  if (!AVATAR_MIME_TYPES.includes(file.type as (typeof AVATAR_MIME_TYPES)[number])) {
    return 'Ese archivo no es una imagen permitida. Usa una foto JPG, PNG o WebP.';
  }
  if (file.size <= 0) return 'El archivo está vacío. Elige otra imagen.';
  if (file.size > MAX_AVATAR_SIZE) return 'La imagen supera el límite de 5 MB.';
  return null;
}
