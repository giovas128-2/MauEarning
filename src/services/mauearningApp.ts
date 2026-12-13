/**
 * MauEarning offline-first data service.
 * Existing exported functions retain their signatures: no dashboard redesign needed.
 * Native SQLite is the source for immediate UI updates; Firestore is the sync target.
 * All document IDs are generated before network access, for idempotent retries.
 */
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import * as Network from 'expo-network';
import { auth, db } from '@/config/firebase';
import { reconcileLocalReminders } from './localReminders';
import {
  COLECCIONES, Carpeta, Configuracion, Historial, Notificacion, Papelera, Pendiente, Usuario,
} from '@/types/firestore';
import {
  acceptRemote, acknowledge, cachedDoc, cachedDocs, cacheSize, listPending,
  OfflineRecord, pendingCount, queueChanges,
} from './offlineStore';

function uid() {
  const id = auth.currentUser?.uid;
  if (!id) throw new Error('Necesitas iniciar sesión. Sin conexión puedes seguir usando la sesión guardada.');
  return id;
}
function stamp() { return new Date().toISOString(); }
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
export function localTime(date = new Date()) {
  return `${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;
}
const record = <T extends object>(collectionName: OfflineRecord['collection'], id: string, data:T):OfflineRecord =>
  ({ collection: collectionName, id, data: data as Record<string, unknown> });
const nextId = (collectionName: OfflineRecord['collection']) => doc(collection(db, collectionName)).id;

let lastSyncError: string | null = null;
let lastReminderWarning: string | null = null;
export function getReminderWarning(): string | null { return lastReminderWarning; }
let lastCloudCheck = false;
let activeFlush: Promise<void> | null = null;

async function connected(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    return state.isConnected !== false && state.isInternetReachable !== false;
  } catch {
    // Some platforms do not report internet reachability; a Firestore attempt will verify it.
    return true;
  }
}
function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'No fue posible conectar con Firebase.';
}

/**
 * Retry queued writes oldest-first. An acknowledgement only removes the version
 * actually written; a newer unsent local edit cannot be lost.
 */
export async function syncPending(): Promise<void> {
  if (activeFlush) return activeFlush;
  if (!await connected()) { lastCloudCheck = false; return; }
  const owner = uid();
  activeFlush = (async () => {
    const ops = await listPending(owner);
    for (const op of ops) {
      // Stop if user signed out or switched users mid-sync.
      if (auth.currentUser?.uid !== owner) return;
      try {
        await setDoc(doc(db, op.collection, op.id), op.data);
        await acknowledge(owner, op);
      } catch (error) {
        lastSyncError = describeError(error);
        lastCloudCheck = false;
        return; // keep this and the remaining writes safely on the phone
      }
    }
    lastSyncError = null;
    lastCloudCheck = true;
  })();
  try { await activeFlush; } finally { activeFlush = null; }
}

/** Called from UI; being connected to Wi-Fi alone does NOT mean the writes reached Firebase. */
export async function getSyncStatus(): Promise<{
  online: boolean; pending: number; error: string | null; hasCachedData: boolean; verified: boolean;
}> {
  const owner = uid();
  const online = await connected();
  return {
    online, pending: await pendingCount(owner),
    error: online ? lastSyncError : null,
    hasCachedData: (await cacheSize(owner)) > 0,
    verified: lastCloudCheck,
  };
}

/** Never fail a saved task just because Android denied the notification permission. */
async function reconcileCachedReminders(owner: string, askPermission = false): Promise<void> {
  try {
    const settings = await cachedDoc(owner, COLECCIONES.configuraciones, owner) as unknown as Configuracion | null;
    const tasks = (await cachedDocs(owner, COLECCIONES.pendientes)).map(row => row.data as unknown as Pendiente);
    const result = await reconcileLocalReminders(owner, tasks, settings, {askPermission});
    lastReminderWarning = result.warning;
  } catch (error) {
    lastReminderWarning = 'No se pudieron programar los avisos en este teléfono: ' + describeError(error);
  }
}
async function enqueue(records: OfflineRecord[], askPermission = false): Promise<void> {
  const owner = uid();
  await queueChanges(owner, records);
  // Primero se guarda en SQLite: el éxito no depende de Firebase ni del permiso de notificaciones.
  await reconcileCachedReminders(owner, askPermission);
  void syncPending().catch(error => { lastSyncError = describeError(error); });
}

async function remoteOwned<T extends object>(name: OfflineRecord['collection']): Promise<T[]> {
  const result = await getDocs(query(collection(db, name), where('id_usuario','==',uid())));
  return result.docs.map(d => d.data() as T);
}
async function fetchRemote(): Promise<OfflineRecord[]> {
  const owner = uid();
  const [profile,settings,folders,tasks,history,trash,notifications] = await Promise.all([
    getDoc(doc(db,COLECCIONES.usuarios,owner)),
    getDoc(doc(db,COLECCIONES.configuraciones,owner)),
    remoteOwned<Carpeta>(COLECCIONES.carpetas),
    remoteOwned<Pendiente>(COLECCIONES.pendientes),
    remoteOwned<Historial>(COLECCIONES.historial),
    remoteOwned<Papelera>(COLECCIONES.papelera),
    remoteOwned<Notificacion>(COLECCIONES.notificaciones),
  ]);
  const out:OfflineRecord[] = [];
  if (profile.exists()) out.push(record(COLECCIONES.usuarios,owner,profile.data() as unknown as Usuario));
  if (settings.exists()) out.push(record(COLECCIONES.configuraciones,owner,settings.data() as unknown as Configuracion));
  for (const f of folders) out.push(record(COLECCIONES.carpetas,f.id_carpeta,f));
  for (const t of tasks) out.push(record(COLECCIONES.pendientes,t.id_pendiente,t));
  for (const h of history) out.push(record(COLECCIONES.historial,h.id_historial,h));
  for (const p of trash) out.push(record(COLECCIONES.papelera,p.id_papelera,p));
  for (const n of notifications) out.push(record(COLECCIONES.notificaciones,n.id_notificacion,n));
  return out;
}

async function workspaceFromCache(owner: string) {
  const [profile,settings,folders,tasks,history,trash] = await Promise.all([
    cachedDoc(owner,COLECCIONES.usuarios,owner),
    cachedDoc(owner,COLECCIONES.configuraciones,owner),
    cachedDocs(owner,COLECCIONES.carpetas),
    cachedDocs(owner,COLECCIONES.pendientes),
    cachedDocs(owner,COLECCIONES.historial),
    cachedDocs(owner,COLECCIONES.papelera),
  ]);
  return {
    profile: profile as unknown as Usuario | null,
    settings: settings as unknown as Configuracion | null,
    folders: folders.map(f => f.data as unknown as Carpeta),
    tasks: tasks.map(t => t.data as unknown as Pendiente),
    history: history.map(h => h.data as unknown as Historial),
    trash: trash.map(p => p.data as unknown as Papelera),
  };
}

/** Always returns cached state, even with airplane mode; refreshes the cache when online. */
export async function loadWorkspace() {
  const owner = uid();
  if (await connected()) {
    await syncPending();
    try {
      const server = await fetchRemote();
      // Ignore response if the user changed during the network request.
      if (auth.currentUser?.uid === owner) {
        await acceptRemote(owner,server);
        lastCloudCheck = true;
        // Do not clear an outbox error if server reads worked but writes were rejected.
      }
    } catch (error) {
      if (!lastSyncError) lastSyncError = describeError(error);
      lastCloudCheck = false;
    }
  } else {
    lastCloudCheck = false;
  }
  const workspace = await workspaceFromCache(owner);
  await reconcileCachedReminders(owner); // recupera avisos después de cerrar/abrir la app
  return workspace;
}

async function localItem<T>(name:OfflineRecord['collection'], id:string):Promise<T|null> {
  return (await cachedDoc(uid(),name,id)) as unknown as T | null;
}
async function localList<T>(name: OfflineRecord['collection']):Promise<T[]> {
  return (await cachedDocs(uid(),name)).map(row=>row.data as unknown as T);
}
function historyFor(taskId:string, action:string, title:string):Historial {
  return { id_historial:nextId(COLECCIONES.historial), id_usuario:uid(), id_pendiente:taskId,
    accion:action, fecha:localDate(), hora:localTime(), titulo_referencia:title };
}

export async function saveFolder(data:{ name:string; icon:string; color:string; parent?:string|null; vista?:'disperso'|'ordenado' }):Promise<Carpeta> {
  const owner=uid();
  if (!data.name.trim()) throw new Error('Escribe el nombre de la carpeta.');
  if (data.parent) {
    const parent=await localItem<Carpeta>(COLECCIONES.carpetas,data.parent);
    if (!parent || parent.id_usuario!==owner || parent.eliminado) throw new Error('La carpeta padre no está disponible en este dispositivo.');
  }
  const folder:Carpeta = { id_carpeta:nextId(COLECCIONES.carpetas), id_usuario:owner,
    id_carpeta_padre:data.parent||null, nombre:data.name.trim(), icono:data.icon, color:data.color,
    vista:data.vista==='ordenado'?'ordenado':'disperso',
    eliminado:false,lote_eliminacion:null };
  await enqueue([record(COLECCIONES.carpetas,folder.id_carpeta,folder)]);
  return folder;
}
/** Actualiza una carpeta sin afectar sus subcarpetas ni su contenido. */
export async function updateFolderView(folderId:string, vista:'disperso'|'ordenado'):Promise<void> {
  const owner=uid();
  const current=await localItem<Carpeta>(COLECCIONES.carpetas,folderId);
  if(!current||current.eliminado||current.id_usuario!==owner)throw new Error('Carpeta no disponible.');
  await enqueue([record(COLECCIONES.carpetas,folderId,{...current,vista})]);
}

/** Actualiza las coordenadas de un cuadro dentro del lienzo de su carpeta padre. */
export async function updateFolderPosition(folderId:string,x:number,y:number):Promise<void> {
  const owner=uid();
  const current=await localItem<Carpeta>(COLECCIONES.carpetas,folderId);
  if(!current||current.eliminado||current.id_usuario!==owner)throw new Error('Carpeta no disponible.');
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>10000||y>10000)
    throw new Error('Posición inválida.');
  await enqueue([record(COLECCIONES.carpetas,folderId,{
    ...current,tablero_x:Math.round(x),tablero_y:Math.round(y),
  })]);
}

/** Guarda la apariencia de una nota; no modifica fecha, hora ni avisos programados. */
export async function updateTaskAppearance(
  taskId:string,
  changes:Partial<Pick<Pendiente,'nota_color'|'nota_tamano'|'nota_rotacion'|'nota_x'|'nota_y'|'nota_favorita'>>,
):Promise<void> {
  const owner=uid();
  const current=await localItem<Pendiente>(COLECCIONES.pendientes,taskId);
  if(!current||current.eliminado||current.id_usuario!==owner)throw new Error('Nota no disponible.');
  if(changes.nota_color!==undefined && !/^#[0-9a-fA-F]{6}$/.test(changes.nota_color))throw new Error('Color no válido.');
  if(changes.nota_tamano!==undefined && !['pequena','mediana','grande'].includes(changes.nota_tamano))throw new Error('Tamaño no válido.');
  if(changes.nota_rotacion!==undefined && (!Number.isFinite(changes.nota_rotacion)||Math.abs(changes.nota_rotacion)>30))throw new Error('Rotación no válida.');
  for(const v of [changes.nota_x,changes.nota_y])if(v!==undefined && (!Number.isFinite(v)||v<0||v>10000))throw new Error('Posición no válida.');
  if(changes.nota_favorita!==undefined && typeof changes.nota_favorita!=='boolean')throw new Error('Favorito no válido.');
  if(Object.keys(changes).length)await enqueue([record(COLECCIONES.pendientes,taskId,{...current,...changes})]);
}

export async function saveTask(data:{title:string;description:string;type:Pendiente['tipo'];date:string;time:string;folderId:string|null;noteColor?:string}):Promise<Pendiente> {
  const owner=uid();
  if (!data.title.trim()) throw new Error('Escribe el pendiente.');
  if (!['tarea','recordatorio','alarma'].includes(data.type)) throw new Error('Tipo de pendiente inválido.');
  const parsedDate=new Date(`${data.date}T12:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date) || Number.isNaN(parsedDate.valueOf()) || localDate(parsedDate)!==data.date ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)) throw new Error('Utiliza fecha AAAA-MM-DD y hora HH:mm.');
  if (data.folderId) {
    const folder=await localItem<Carpeta>(COLECCIONES.carpetas,data.folderId);
    if (!folder || folder.eliminado || folder.id_usuario!==owner) throw new Error('Carpeta no disponible.');
  }
  const item:Pendiente={
    id_pendiente:nextId(COLECCIONES.pendientes), id_usuario:owner, id_carpeta:data.folderId,
    titulo:data.title.trim(), descripcion:data.description.trim(),tipo:data.type,
    fecha:data.date,hora:data.time,estado:'pendiente',fecha_creacion:stamp(),fecha_completado:null,
    nota_color:/^#[0-9a-fA-F]{6}$/.test(data.noteColor??'')?data.noteColor:'#B6E6DD',nota_tamano:'mediana',
    nota_rotacion:0,nota_favorita:false,
    eliminado:false,lote_eliminacion:null,
  };
  const entries:OfflineRecord[]=[record(COLECCIONES.pendientes,item.id_pendiente,item)];
  if (item.tipo!=='tarea') {
    const notice:Notificacion={id_notificacion:nextId(COLECCIONES.notificaciones),id_usuario:owner,
      id_pendiente:item.id_pendiente,fecha_notificacion:item.fecha,hora_notificacion:item.hora,estado:'programada'};
    entries.push(record(COLECCIONES.notificaciones,notice.id_notificacion,notice));
  }
  const h=historyFor(item.id_pendiente,'creado',item.titulo);
  entries.push(record(COLECCIONES.historial,h.id_historial,h));
  await enqueue(entries, true); // usuario acaba de guardar un pendiente: pedir permiso si falta
  return item;
}
export async function addHistory(taskId:string,action:string,title:string):Promise<void> {
  const h=historyFor(taskId,action,title);
  await enqueue([record(COLECCIONES.historial,h.id_historial,h)]);
}
export async function finishTask(task:Pendiente):Promise<void> {
  if(task.id_usuario!==uid()||task.eliminado)throw new Error('Pendiente no disponible.');
  const fresh=await localItem<Pendiente>(COLECCIONES.pendientes,task.id_pendiente);
  if(!fresh||fresh.eliminado)throw new Error('No se encontró el pendiente.');
  const changed:Pendiente={...fresh,estado:'completado',fecha_completado:stamp()};
  const h=historyFor(fresh.id_pendiente,'completado',fresh.titulo);
  await enqueue([record(COLECCIONES.pendientes,changed.id_pendiente,changed),record(COLECCIONES.historial,h.id_historial,h)]);
}
export async function saveSettings(changes:Partial<Configuracion>):Promise<void> {
  const owner=uid();
  const previous=await localItem<Configuracion>(COLECCIONES.configuraciones,owner);
  const defaultSettings:Configuracion={id_configuracion:owner,id_usuario:owner,notificaciones_activadas:true,
    anticipacion_notificacion:10,voz:'predeterminada',velocidad:1,tono:1,
    modo_nocturno:'automatico',vibracion:true,palabra_activacion:'Mauricio'};
  const next:Configuracion={...(previous??defaultSettings),...changes,id_configuracion:owner,id_usuario:owner};
  await enqueue([record(COLECCIONES.configuraciones,owner,next)], changes.notificaciones_activadas === true);
}
export async function updateDisplayName(name:string):Promise<void> {
  if (!name.trim()) throw new Error('Escribe un nombre.');
  const owner=uid();
  const previous=await localItem<Usuario>(COLECCIONES.usuarios,owner);
  if(!previous)throw new Error('Abre tu perfil una vez con internet antes de editarlo sin conexión.');
  await enqueue([record(COLECCIONES.usuarios,owner,{...previous,nombre:name.trim()})]);
}
export async function moveTaskToTrash(task:Pendiente):Promise<void> {
  if(task.id_usuario!==uid())throw new Error('Pendiente de otra cuenta.');
  const batchId=nextId(COLECCIONES.papelera);
  const changed:Pendiente={...task,eliminado:true,lote_eliminacion:batchId};
  const trash:Papelera={id_papelera:nextId(COLECCIONES.papelera),id_usuario:uid(),id_elemento:task.id_pendiente,
    tipo_elemento:'pendiente',fecha_eliminacion:stamp(),lote_eliminacion:batchId};
  await enqueue([record(COLECCIONES.pendientes,changed.id_pendiente,changed),record(COLECCIONES.papelera,trash.id_papelera,trash)]);
}
export async function moveFolderToTrash(folder:Carpeta,allFolders:Carpeta[],tasks:Pendiente[]):Promise<void> {
  if(folder.id_usuario!==uid())throw new Error('Carpeta de otra cuenta.');
  const descendants=new Set<string>([folder.id_carpeta]);
  let changed=true;
  while(changed){changed=false;for(const item of allFolders){
    if(item.id_carpeta_padre&&descendants.has(item.id_carpeta_padre)&&!descendants.has(item.id_carpeta)){
      descendants.add(item.id_carpeta);changed=true;
    }
  }}
  const batchId=nextId(COLECCIONES.papelera);
  const records:OfflineRecord[]=[];
  for(const child of allFolders.filter(f=>descendants.has(f.id_carpeta)&&!f.eliminado)){
    records.push(record(COLECCIONES.carpetas,child.id_carpeta,{...child,eliminado:true,lote_eliminacion:batchId}));
    const trash:Papelera={id_papelera:nextId(COLECCIONES.papelera),id_usuario:uid(),id_elemento:child.id_carpeta,
      tipo_elemento:child.id_carpeta===folder.id_carpeta?'carpeta':'subcarpeta',fecha_eliminacion:stamp(),lote_eliminacion:batchId};
    records.push(record(COLECCIONES.papelera,trash.id_papelera,trash));
  }
  for(const task of tasks.filter(t=>t.id_carpeta&&descendants.has(t.id_carpeta)&&!t.eliminado)){
    records.push(record(COLECCIONES.pendientes,task.id_pendiente,{...task,eliminado:true,lote_eliminacion:batchId}));
    const trash:Papelera={id_papelera:nextId(COLECCIONES.papelera),id_usuario:uid(),id_elemento:task.id_pendiente,
      tipo_elemento:'pendiente',fecha_eliminacion:stamp(),lote_eliminacion:batchId};
    records.push(record(COLECCIONES.papelera,trash.id_papelera,trash));
  }
  await enqueue(records);
}

export async function restoreTrash(entry:Papelera, allFolders:Carpeta[],tasks:Pendiente[]):Promise<void> {
  if(entry.id_usuario!==uid())throw new Error('Elemento de otra cuenta.');
  const records:OfflineRecord[]=[];
  for(const folder of allFolders.filter(f=>f.eliminado&&(entry.lote_eliminacion
     ? f.lote_eliminacion===entry.lote_eliminacion : f.id_carpeta===entry.id_elemento))){
    records.push(record(COLECCIONES.carpetas,folder.id_carpeta,{...folder,eliminado:false,lote_eliminacion:null}));
  }
  for(const task of tasks.filter(t=>t.eliminado&&(entry.lote_eliminacion
     ? t.lote_eliminacion===entry.lote_eliminacion : t.id_pendiente===entry.id_elemento))){
    records.push(record(COLECCIONES.pendientes,task.id_pendiente,{...task,eliminado:false,lote_eliminacion:null}));
  }
  await enqueue(records);
}

export async function updateTask(task:Pendiente,changes:{title:string;description:string;type:Pendiente['tipo'];date:string;time:string;folderId:string|null;noteColor?:string}):Promise<void> {
  const owner=uid();
  if(task.id_usuario!==owner||task.eliminado)throw new Error('No puedes editar este pendiente.');
  const title=changes.title.trim();
  if(!title)throw new Error('Escribe el pendiente.');
  if(!['tarea','recordatorio','alarma'].includes(changes.type))throw new Error('Tipo inválido.');
  const d=new Date(`${changes.date}T12:00:00`);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(changes.date)||Number.isNaN(d.valueOf())||localDate(d)!==changes.date||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(changes.time))throw new Error('Fecha u hora inválida.');
  if(changes.folderId){
    const folder=await localItem<Carpeta>(COLECCIONES.carpetas,changes.folderId);
    if(!folder||folder.id_usuario!==owner||folder.eliminado)throw new Error('La carpeta no está disponible.');
  }
  const fresh=await localItem<Pendiente>(COLECCIONES.pendientes,task.id_pendiente);
  if(!fresh||fresh.eliminado)throw new Error('El pendiente no está disponible.');
  const next:Pendiente={...fresh,titulo:title,descripcion:changes.description.trim(),tipo:changes.type,
    fecha:changes.date,hora:changes.time,id_carpeta:changes.folderId,
     nota_color:/^#[0-9a-fA-F]{6}$/.test(changes.noteColor??'')?changes.noteColor:fresh.nota_color};
  const records:OfflineRecord[]=[record(COLECCIONES.pendientes,next.id_pendiente,next)];
  const notices=(await localList<Notificacion>(COLECCIONES.notificaciones)).filter(n=>n.id_pendiente===task.id_pendiente);
  for(const n of notices){
    records.push(record(COLECCIONES.notificaciones,n.id_notificacion,{...n,fecha_notificacion:changes.date,
      hora_notificacion:changes.time,estado:changes.type==='tarea'?'cancelada':'programada'}));
  }
  if(changes.type!=='tarea' && notices.length===0){
    const n:Notificacion={id_notificacion:nextId(COLECCIONES.notificaciones),id_usuario:owner,
      id_pendiente:next.id_pendiente,fecha_notificacion:next.fecha,hora_notificacion:next.hora,estado:'programada'};
    records.push(record(COLECCIONES.notificaciones,n.id_notificacion,n));
  }
  const h=historyFor(next.id_pendiente,'editado',next.titulo);
  records.push(record(COLECCIONES.historial,h.id_historial,h));
  await enqueue(records, true);
}

