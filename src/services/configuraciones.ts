import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { COLECCIONES, Configuracion } from '@/types/firestore';
import { requireUid } from './firestoreHelpers';

export async function obtenerConfiguracion(): Promise<Configuracion | null> {
  const uid = requireUid();
  const snap = await getDoc(doc(db, COLECCIONES.configuraciones, uid));
  return snap.exists() ? (snap.data() as Configuracion) : null;
}

export async function guardarConfiguracion(
  cambios: Partial<Omit<Configuracion, 'id_usuario' | 'id_configuracion'>>,
): Promise<Configuracion> {
  const uid = requireUid();
  const ref = doc(db, COLECCIONES.configuraciones, uid);
  const actual = await getDoc(ref);
  const base: Configuracion = actual.exists()
    ? (actual.data() as Configuracion)
    : {
        id_configuracion: uid, id_usuario: uid,
        notificaciones_activadas: true, anticipacion_notificacion: 10,
        voz: 'predeterminada', velocidad: 1, tono: 1,
        modo_nocturno: 'automatico', vibracion: true,
        palabra_activacion: 'Mauricio',
      };
  const guardada = { ...base, ...cambios, id_configuracion: uid, id_usuario: uid };
  await setDoc(ref, guardada);
  return guardada;
}
