import {
  collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { Carpeta, COLECCIONES } from '@/types/firestore';
import { cleanText, requireUid } from './firestoreHelpers';

export type CrearCarpeta = Pick<Carpeta, 'nombre' | 'icono' | 'color'> & {
  id_carpeta_padre?: string | null;
};

export async function crearCarpeta(datos: CrearCarpeta): Promise<Carpeta> {
  const uid = requireUid();
  const padre = datos.id_carpeta_padre ?? null;
  if (padre) {
    const padreSnap = await getDoc(doc(db, COLECCIONES.carpetas, padre));
    if (!padreSnap.exists() || padreSnap.data().id_usuario !== uid || padreSnap.data().eliminado === true) {
      throw new Error('La carpeta padre no existe o no te pertenece.');
    }
  }

  const ref = doc(collection(db, COLECCIONES.carpetas));
  const carpeta: Carpeta = {
    id_carpeta: ref.id,
    id_usuario: uid,
    id_carpeta_padre: padre,
    nombre: cleanText(datos.nombre, 'El nombre de la carpeta'),
    icono: cleanText(datos.icono, 'El icono', 60),
    color: cleanText(datos.color, 'El color', 30),
    eliminado: false,
    lote_eliminacion: null,
  };
  await setDoc(ref, carpeta);
  return carpeta;
}

/** Firestore exige filtrar por propietario: las reglas NO filtran por ti. */
export async function listarCarpetas(): Promise<Carpeta[]> {
  const uid = requireUid();
  const snapshot = await getDocs(query(
    collection(db, COLECCIONES.carpetas), where('id_usuario', '==', uid),
  ));
  return snapshot.docs
    .map((d) => d.data() as Carpeta)
    .filter((c) => c.eliminado !== true);
}

/** Solo edita datos visuales; mover árboles se implementará con control de ciclos. */
export async function editarCarpeta(
  idCarpeta: string,
  cambios: Partial<Pick<Carpeta, 'nombre' | 'icono' | 'color'>>,
): Promise<void> {
  const uid = requireUid();
  const ref = doc(db, COLECCIONES.carpetas, idCarpeta);
  const snap = await getDoc(ref);
  if (!snap.exists() || snap.data().id_usuario !== uid || snap.data().eliminado === true) {
    throw new Error('La carpeta no existe o no te pertenece.');
  }
  const patch: Record<string, string> = {};
  if (cambios.nombre !== undefined) patch.nombre = cleanText(cambios.nombre, 'Nombre');
  if (cambios.icono !== undefined) patch.icono = cleanText(cambios.icono, 'Icono', 60);
  if (cambios.color !== undefined) patch.color = cleanText(cambios.color, 'Color', 30);
  if (Object.keys(patch).length) await updateDoc(ref, patch);
}
