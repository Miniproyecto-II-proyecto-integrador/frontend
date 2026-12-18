export interface SalaReciente {
  id: string;
  nombre: string;
  vistaEn: string;
}

const MAX_SALAS_RECIENTES = 5;

function clave(uid: string) {
  return `studyroom:salas-recientes:${uid}`;
}

export function leerSalasRecientes(uid: string): SalaReciente[] {
  try {
    const bruto = window.localStorage.getItem(clave(uid));
    if (!bruto) return [];
    const datos: unknown = JSON.parse(bruto);
    if (!Array.isArray(datos)) return [];
    return datos.filter(
      (item): item is SalaReciente =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as SalaReciente).id === "string" &&
        typeof (item as SalaReciente).nombre === "string" &&
        typeof (item as SalaReciente).vistaEn === "string" &&
        !Number.isNaN(Date.parse((item as SalaReciente).vistaEn)),
    );
  } catch {
    return [];
  }
}

export function guardarSalaReciente(
  uid: string,
  sala: { id: string; nombre: string },
) {
  const id = sala.id.trim();
  const nombre = sala.nombre.trim();
  if (!id || !nombre) return;
  try {
    const actuales = leerSalasRecientes(uid).filter((item) => item.id !== id);
    const actualizadas: SalaReciente[] = [
      { id, nombre, vistaEn: new Date().toISOString() },
      ...actuales,
    ].slice(0, MAX_SALAS_RECIENTES);
    window.localStorage.setItem(clave(uid), JSON.stringify(actualizadas));
  } catch {
    // Ignorar si el navegador bloquea localStorage.
  }
}

export function eliminarSalaReciente(uid: string, roomId: string) {
  try {
    const actualizadas = leerSalasRecientes(uid).filter(
      (item) => item.id !== roomId,
    );
    window.localStorage.setItem(clave(uid), JSON.stringify(actualizadas));
  } catch {
    // Ignorar si el navegador bloquea localStorage.
  }
}
