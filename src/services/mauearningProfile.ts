import { auth } from '@/config/firebase';
import { COLECCIONES, Usuario } from '@/types/firestore';
import { cachedDoc, queueChanges } from './offlineStore';
import { syncPending } from './mauearningApp';

/** Preserves email/uid and stores profile edits locally; syncs after reconnection. */
export async function guardarPerfil(datos:{nombre:string;paterno:string;materno:string;usuario:string}):Promise<void> {
  const uid=auth.currentUser?.uid;
  if(!uid)throw new Error('Inicia sesión para modificar tu perfil.');
  const values=Object.values(datos).map(v=>v.trim());
  if(values.some(v=>!v))throw new Error('Completa nombre, apellidos y usuario.');
  if(values.some(v=>v.length>100))throw new Error('Un campo supera 100 caracteres.');
  const original=await cachedDoc(uid,COLECCIONES.usuarios,uid) as unknown as Usuario|null;
  if(!original)throw new Error('Conecta internet una vez para cargar tu perfil antes de editarlo sin conexión.');
  const updated:Usuario={...original,nombre:datos.nombre.trim(),
    'apellido paterno':datos.paterno.trim(),
    'apellido materno':datos.materno.trim(),usuario:datos.usuario.trim()};
  await queueChanges(uid,[{collection:COLECCIONES.usuarios,id:uid,data:updated as unknown as Record<string,unknown>}]);
  void syncPending().catch(()=>{});
}
