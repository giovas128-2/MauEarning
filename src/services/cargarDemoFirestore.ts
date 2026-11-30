/**
 * MauEarning: datos de DEMOSTRACIÓN para mostrar al profesor.
 * Crea documentos faltantes en las 7 colecciones, sin borrar ni sobrescribir existentes.
 * Solo se ejecuta explícitamente desde una sesión de Firebase Authentication.
 * Quitar la llamada temporal después de realizar la demostración.
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '@/config/firebase';
import { COLECCIONES } from '@/types/firestore';



async function crearSiNoExiste(
  coleccion: string,
  id: string,
  datos: Record<string, unknown>,
): Promise<void> {
  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error('Debes iniciar sesión en Firebase.');
  }

  const referencia = doc(db, coleccion, id);

  console.log(`[DEMO] Revisando ${coleccion}...`);

  try {
    if (coleccion === 'CONFIGURACIONES') {
      // Esta colección solo permite consultar el
      // documento cuyo ID coincide con el UID.
      if (id !== uid) {
        throw new Error('ID de configuración incorrecto.');
      }

      const documento = await getDoc(referencia);

      if (documento.exists()) {
        console.log('[DEMO] CONFIGURACIONES ya existe.');
        return;
      }
    } else {
      // Las otras colecciones permiten consultas
      // filtradas por el propietario.
      const consulta = query(
        collection(db, coleccion),
        where('id_usuario', '==', uid),
      );

      const resultado = await getDocs(consulta);

      if (resultado.docs.some((documento) => documento.id === id)) {
        console.log(`[DEMO] ${coleccion} ya existe.`);
        return;
      }
    }

    await setDoc(referencia, datos);

    console.log(`[DEMO] Creado correctamente: ${coleccion}`);
  } catch (error) {
    console.warn(`[DEMO] Falló la colección: ${coleccion}`);
    throw error;
  }
}



export async function cargarDemoFirestore(): Promise<void> {
  const usuario = auth.currentUser;
  if (!usuario) throw new Error('Inicia sesión en Firebase antes de cargar los datos de prueba.');
  const uid = usuario.uid;
  const perfil = await getDoc(doc(db, COLECCIONES.usuarios, uid));
  if (!perfil.exists()) {
    throw new Error('La cuenta no tiene perfil en USUARIOS. Debe completarse antes de crear los datos de demostración.');
  }

  // Identificadores estables: una segunda ejecución no duplica los documentos.
  const trabajoId = `demo_trabajo_${uid}`;
  const presentacionesId = `demo_presentaciones_${uid}`;
  const pendienteId = `demo_pendiente_${uid}`;
  const eliminadoId = `demo_eliminado_${uid}`;
  const loteId = `demo_lote_${uid}`;
  const hoy = new Date().toISOString();

  // 1. USUARIOS ya existe desde el registro; no modificamos perfiles ni contraseñas.
  // 2. CONFIGURACIONES
  await crearSiNoExiste(COLECCIONES.configuraciones, uid, {
    id_configuracion: uid,
    id_usuario: uid,
    notificaciones_activadas: true,
    anticipacion_notificacion: 10,
    voz: 'predeterminada',
    velocidad: 1,
    tono: 1,
    modo_nocturno: 'automatico',
    vibracion: true,
    palabra_activacion: 'Mauricio',
  });

  // 3. CARPETAS: carpeta principal y una subcarpeta relacionada.
  await crearSiNoExiste(COLECCIONES.carpetas, trabajoId, {
    id_carpeta: trabajoId,
    id_usuario: uid,
    id_carpeta_padre: null,
    nombre: 'Trabajo (DEMO)',
    icono: '💼',
    color: '#15656F',
    eliminado: false,
    lote_eliminacion: null,
  });
  await crearSiNoExiste(COLECCIONES.carpetas, presentacionesId, {
    id_carpeta: presentacionesId,
    id_usuario: uid,
    id_carpeta_padre: trabajoId,
    nombre: 'Presentaciones (DEMO)',
    icono: '📁',
    color: '#63BDB5',
    eliminado: false,
    lote_eliminacion: null,
  });

  // 4. PENDIENTES: uno activo y otro marcado como eliminado para ilustrar la papelera.
  await crearSiNoExiste(COLECCIONES.pendientes, pendienteId, {
    id_pendiente: pendienteId,
    id_usuario: uid,
    id_carpeta: presentacionesId,
    titulo: 'Preparar presentación (DEMO)',
    descripcion: 'Ejemplo académico para mostrar Firestore.',
    tipo: 'recordatorio',
    fecha: '2026-12-01',
    hora: '10:00',
    estado: 'pendiente',
    fecha_creacion: hoy,
    fecha_completado: null,
    eliminado: false,
    lote_eliminacion: null,
  });
  await crearSiNoExiste(COLECCIONES.pendientes, eliminadoId, {
    id_pendiente: eliminadoId,
    id_usuario: uid,
    id_carpeta: trabajoId,
    titulo: 'Borrador eliminado (DEMO)',
    descripcion: 'Ejemplo de borrado lógico, no es una tarea real.',
    tipo: 'tarea',
    fecha: '2026-12-01',
    hora: '12:00',
    estado: 'pendiente',
    fecha_creacion: hoy,
    fecha_completado: null,
    eliminado: true,
    lote_eliminacion: loteId,
  });

  // 5. NOTIFICACIONES: registro de aviso; NO programa una notificación en Android.
  const notificacionId = `demo_notificacion_${uid}`;
  await crearSiNoExiste(COLECCIONES.notificaciones, notificacionId, {
    id_notificacion: notificacionId,
    id_usuario: uid,
    id_pendiente: pendienteId,
    fecha_notificacion: '2026-12-01',
    hora_notificacion: '09:50',
    estado: 'programada',
  });

  // 6. HISTORIALL (ortografía conservada del Excel).
  const historialId = `demo_historial_${uid}`;
  await crearSiNoExiste(COLECCIONES.historial, historialId, {
    id_historial: historialId,
    id_usuario: uid,
    id_pendiente: pendienteId,
    accion: 'creado',
    fecha: '2026-11-29',
    hora: '19:00',
    titulo_referencia: 'Preparar presentación (DEMO)',
  });

  // 7. PAPELERA: referencia al pendiente marcado como eliminado.
  const papeleraId = `demo_papelera_${uid}`;
  await crearSiNoExiste(COLECCIONES.papelera, papeleraId, {
    id_papelera: papeleraId,
    id_usuario: uid,
    id_elemento: eliminadoId,
    tipo_elemento: 'pendiente',
    fecha_eliminacion: hoy,
    lote_eliminacion: loteId,
  });

  console.log('✅ DEMO: las siete colecciones tienen al menos un documento.');
}
