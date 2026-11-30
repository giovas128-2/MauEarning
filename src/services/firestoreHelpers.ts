import { auth, db } from '@/config/firebase';

/** Acceso compartido por los servicios: nunca confíes en un UID enviado desde un formulario. */
export function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Debes iniciar sesión para continuar.');
  return uid;
}

export function cleanText(value: string, label: string, max = 160): string {
  const result = value.trim();
  if (!result) throw new Error(`${label} es obligatorio.`);
  if (result.length > max) throw new Error(`${label} supera los ${max} caracteres.`);
  return result;
}

export function validDate(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T12:00:00Z`));
}

export function validHour(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}
