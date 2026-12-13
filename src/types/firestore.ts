/** Contrato de los siete conjuntos del Excel MauEarning_Estructura.xlsx.
 * Los campos adicionales acordados aparecen comentados como AMPLIACIÓN.
 * La contraseña se guarda SOLO en Firebase Authentication.
 */
export type Id = string;
export type FechaISO = string; // YYYY-MM-DD
export type Hora24 = string; // HH:mm (mostrar 12h en la interfaz)

export interface Usuario {
  id: Id; // uid de Authentication / id del documento
  nombre: string;
  'apellido paterno': string;
  'apellido materno': string;
  correo: string;
  usuario: string;
  foto_perfil?: string | null; // AMPLIACIÓN: foto de perfil
}
export interface Configuracion {
  id_configuracion: Id;
  id_usuario: Id;
  notificaciones_activadas: boolean;
  anticipacion_notificacion: number; // minutos
  voz: string;
  velocidad: number;
  tono: number;
  modo_nocturno?: 'automatico' | 'claro' | 'oscuro'; // AMPLIACIÓN
  vibracion?: boolean; // AMPLIACIÓN
  palabra_activacion?: string; // AMPLIACIÓN
}
export interface Carpeta {
  id_carpeta: Id;
  id_usuario: Id;
  id_carpeta_padre: Id | null; // null => carpeta raíz
  nombre: string;
  icono: string;
  color: string;
  /** Cada carpeta recuerda su modo visual de tablero. */
  vista?: 'disperso' | 'ordenado';
  /** Ubicación del cuadro dentro del lienzo de la carpeta padre. */
  tablero_x?: number;
  tablero_y?: number;
  eliminado?: boolean; // AMPLIACIÓN: borrado lógico
  lote_eliminacion?: Id | null; // AMPLIACIÓN: restauración de árboles
}
export interface Pendiente {
  id_pendiente: Id;
  id_usuario: Id;
  id_carpeta: Id | null;
  titulo: string;
  descripcion: string;
  tipo: 'tarea' | 'recordatorio' | 'alarma';
  fecha: FechaISO;
  hora: Hora24;
  estado: 'pendiente' | 'completado';
  fecha_creacion: string; // ISO timestamp
  fecha_completado: string | null;
  /** Propiedades visuales del Post-it; opcionales para notas anteriores. */
  nota_color?: string;
  nota_tamano?: 'pequena' | 'mediana' | 'grande';
  nota_rotacion?: number;
  nota_x?: number;
  nota_y?: number;
  nota_favorita?: boolean;
  eliminado?: boolean; // AMPLIACIÓN
  lote_eliminacion?: Id | null; // AMPLIACIÓN
}
export interface Notificacion {
  id_notificacion: Id;
  id_pendiente: Id;
  fecha_notificacion: FechaISO;
  hora_notificacion: Hora24;
  estado: 'programada' | 'enviada' | 'cancelada';
  id_usuario: Id; // AMPLIACIÓN: proteger consultas por propietario
}
export interface Historial {
  id_historial: Id;
  id_usuario: Id;
  id_pendiente: Id;
  accion: string;
  fecha: FechaISO;
  hora: Hora24;
  titulo_referencia?: string; // AMPLIACIÓN: mostrar historial sin documento original
}
export interface Papelera {
  id_papelera: Id;
  id_usuario: Id;
  id_elemento: Id;
  tipo_elemento: 'carpeta' | 'subcarpeta' | 'pendiente';
  fecha_eliminacion: string;
  lote_eliminacion?: Id; // AMPLIACIÓN
}
export const COLECCIONES = {
  usuarios: 'USUARIOS',
  configuraciones: 'CONFIGURACIONES',
  carpetas: 'CARPETAS',
  pendientes: 'PENDIENTES',
  notificaciones: 'NOTIFICACIONES',
  historial: 'HISTORIALL', // ortografía del Excel original
  papelera: 'PAPELERA',
} as const;
