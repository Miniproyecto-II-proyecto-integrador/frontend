export interface Sala {
  id: string;
  nombre: string;
  creadaEn: string; // ISO 8601
  participantesConectados: number | null;
}
