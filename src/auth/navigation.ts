import type { User } from 'firebase/auth';

export function destinoAutenticado(from: unknown) {
  if (typeof from === 'string' && from.startsWith('/')) {
    try {
      const base = 'https://study-room.invalid';
      const destino = new URL(from, base);
      if (destino.origin === base && /^\/(?:panel|perfil|dashboard|salas\/[^/]+)\/?$/i.test(destino.pathname)) {
        return destino.pathname + destino.search + destino.hash;
      }
    } catch {
      // Un destino inválido usa el panel.
    }
  }
  return '/panel';
}

export function rutaCompletarPerfil(user: User) {
  return user.providerData.some((provider) => provider.providerId === 'google.com')
    ? '/nombre-de-usuario'
    : '/registro';
}
