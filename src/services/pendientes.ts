import {
  collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { COLECCIONES, Pendiente } from '@/types/firestore';
import { cleanText, requireUid, validDate, validHour } from './firestoreHelpers';

export type CrearPendiente = Pick<Pendiente,
  'titulo' | 'descripcion' | 'tipo' | 'fecha' | 'hora' | 'id_carpeta'>;

export async function crearPendiente(datos: CrearPendiente): Promise<Pendiente> {
  const uid = requireUid();
  if (!['tarea', 'recordatorio', 'alarma'].includes(datos.tipo)) {
    throw new Error('Tipo de pendiente no válido.');
  }
  if (!validDate(datos.fecha) || !validHour(datos.hora)) {
    throw new Error('La fecha (AAAA-MM-DD) o la hora (HH:mm) no es válida.');
  }
  if (datos.id_carpeta) {
    const carpetaSnap = await getDoc(doc(db, COLECCIONES.carpetas, datos.id_carpeta));
    if (!carpetaSnap.exists() || carpetaSnap.data().id_usuario !== uid || carpetaSnap.data().eliminado === true) {
      throw new Error('La carpeta seleccionada no existe o no te pertenece.');
    }
  }
  const ref = doc(collection(db, COLECCIONES.pendientes));
  const pendiente: Pendiente = {
    id_pendiente: ref.id,
    id_usuario: uid,
    id_carpeta: datos.id_carpeta ?? null,
    titulo: cleanText(datos.titulo, 'Título'),
    descripcion: datos.descripcion.trim(),
    tipo: datos.tipo,
    fecha: datos.fecha,
    hora: datos.hora,
    estado: 'pendiente',
    fecha_creacion: new Date().toISOString(),
    fecha_completado: null,
    eliminado: false,
    lote_eliminacion: null,
  };
  await setDoc(ref, pendiente);
  return pendiente;
}

export async function listarPendientes(): Promise<Pendiente[]> {
  const uid = requireUid();
  const snapshot = await getDocs(query(
    collection(db, COLECCIONES.pendientes), where('id_usuario', '==', uid),
  ));
  return snapshot.docs
    .map((d) => d.data() as Pendiente)
    .filter((p) => p.eliminado !== true);
}

export async function completarPendiente(idPendiente: string): Promise<void> {
  const uid = requireUid();
  const ref = doc(db, COLECCIONES.pendientes, idPendiente);
  const snap = await getDoc(ref);
  if (!snap.exists() || snap.data().id_usuario !== uid || snap.data().eliminado === true) {
    throw new Error('Pendiente inexistente o sin permiso.');
  }
  await updateDoc(ref, { estado: 'completado', fecha_completado: new Date().toISOString() });
}
