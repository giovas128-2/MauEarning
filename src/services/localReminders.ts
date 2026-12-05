/**
 * MauEarning — recordatorios locales de Android/iOS (sin conexión).
 * No usa Expo Push, Firebase Cloud Messaging ni backend PHP.
 * Se reconcilia usando exclusivamente pendientes del usuario que inició sesión.
 * No se requiere guardar identificadores en Firestore ni en SQLite:
 * expo-notifications preserva el calendario nativo y la metadata de cada aviso.
 */
import { Platform } from 'react-native';
import type { Configuracion, Pendiente } from '@/types/firestore';

const PREFIX = 'mauearning-local-v6';
const ANDROID_REMINDER = 'mauearning-recordatorio-v1';
const ANDROID_REMINDER_SILENT = 'mauearning-recordatorio-sin-vibracion-v1';
const ANDROID_ALARM = 'mauearning-alarma-v1';
const ANDROID_ALARM_SILENT = 'mauearning-alarma-sin-vibracion-v1';

// Carga diferida: expo-notifications es nativo. La web no debe importarlo
// al iniciar MauEarning (en web el aviso del sistema se implementará aparte).
type NotificationsAPI = typeof import('expo-notifications');
let apiPromise: Promise<NotificationsAPI> | null = null;
async function getNotifications(): Promise<NotificationsAPI> {
  if (!apiPromise) apiPromise = import('expo-notifications').then(api => {
    // Muestra los avisos también mientras MauEarning está abierta.
    api.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    return api;
  }).catch(error => { apiPromise=null; throw error; });
  return apiPromise;
}

export type ReminderResult = {
  scheduled: number;
  warning: string | null;
  exactAlarmPermission: boolean;
};

let setupPromise: Promise<void> | null = null;
async function ensureChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const Notifications = await getNotifications();
  if (!setupPromise) setupPromise = (async () => {
    const list = [
      [ANDROID_REMINDER, 'Recordatorios MauEarning', Notifications.AndroidImportance.HIGH, true],
      [ANDROID_REMINDER_SILENT, 'Recordatorios sin vibración', Notifications.AndroidImportance.HIGH, false],
      [ANDROID_ALARM, 'Alarmas MauEarning', Notifications.AndroidImportance.MAX, true],
      [ANDROID_ALARM_SILENT, 'Alarmas sin vibración', Notifications.AndroidImportance.MAX, false],
    ] as const;
    for (const [id, name, importance, vibrate] of list) {
      await Notifications.setNotificationChannelAsync(id, {
        name,
        importance,
        ...(id === ANDROID_ALARM || id === ANDROID_ALARM_SILENT
          ? { sound: 'mauearning_alarma.wav' }
        : {}),
        enableVibrate: vibrate,
        ...(vibrate ? { vibrationPattern: [0, 500, 200, 500] } : {}),
        lightColor: '#63BDB5',
      });
    }
  })().catch(error => { setupPromise = null; throw error; });
  return setupPromise;
}

export async function ensureReminderPermission(ask = false): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await ensureChannels(); // Android 13: crear un canal antes de pedir el permiso.
  const Notifications = await getNotifications();
  let status = await Notifications.getPermissionsAsync();
  if (!status.granted && ask && status.canAskAgain) {
    status = await Notifications.requestPermissionsAsync();
  }
  return status.granted;
}

export async function hasExactAlarmPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try { const Notifications = await getNotifications(); return (await Notifications.getExactAlarmPermissionsAsync()).granted; }
  catch { return false; }
}

/** Se llama explícitamente desde Configuraciones; Android puede abrir Ajustes. */
export async function askExactAlarmPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (await hasExactAlarmPermission()) return true;
  try { const Notifications = await getNotifications(); return (await Notifications.requestExactAlarmPermissionsAsync()).granted; }
  catch { return false; }
}

/** Hora local del teléfono: nunca interpretar AAAA-MM-DD como UTC. */
export function dueTimestamp(task: Pick<Pendiente, 'fecha' | 'hora'>): number | null {
  const matched = /^(\d{4})-(\d{2})-(\d{2})$/.exec(task.fecha);
  const tm = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(task.hora);
  if (!matched || !tm) return null;
  const [y, mo, d, h, min] = [...matched.slice(1), ...tm.slice(1)].map(Number);
  const dt = new Date(y, mo - 1, d, h, min, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d ||
      dt.getHours() !== h || dt.getMinutes() !== min) return null;
  return dt.getTime();
}

function wantsReminder(t: Pendiente, now: number): number | null {
  if (t.eliminado || t.estado !== 'pendiente') return null;
  const when = dueTimestamp(t);
  // No enviar avisos ya vencidos ni que ocurran durante la programación.
  return when !== null && when > now + 1_000 ? when : null;
}

function channel(t: Pendiente, vibrate: boolean): string {
  return t.tipo === 'alarma'
    ? (vibrate ? ANDROID_ALARM : ANDROID_ALARM_SILENT)
    : (vibrate ? ANDROID_REMINDER : ANDROID_REMINDER_SILENT);
}

function reminderSignature(t: Pendiente, when: number, vibrate: boolean, exact: boolean): string {
  return JSON.stringify([t.id_pendiente, t.tipo, t.titulo, t.descripcion, when, vibrate, exact]);
}

let pendingReconcile: Promise<ReminderResult> = Promise.resolve({scheduled:0,warning:null,exactAlarmPermission:false});
/**
 * Respetar una sola operación de reconciliación a la vez. Crear/editar/completar/
 * borrar/restaurar vuelven a pasar por aquí, también tras reiniciar MauEarning.
 * Nunca hacer await de la nube para agendar avisos locales.
 */
export function reconcileLocalReminders(
  owner: string,
  tasks: Pendiente[],
  settings: Configuracion | null,
  options: { askPermission?: boolean } = {},
): Promise<ReminderResult> {
  // Captura una copia para que una actualización posterior no mute la operación.
  const snapshot = tasks.filter(t => t.id_usuario === owner).map(t => ({...t}));
  const active = settings?.notificaciones_activadas !== false;
  const vibrate = settings?.vibracion !== false;
  const work = async (): Promise<ReminderResult> => {
    if (Platform.OS === 'web') {
      return {scheduled:0, warning:'Los avisos locales de esta versión están disponibles en Android, no en la web.', exactAlarmPermission:false};
    }
    const Notifications = await getNotifications();
    const existing = (await Notifications.getAllScheduledNotificationsAsync()).filter(n =>
      n.content.data?.mauearning === PREFIX,
    );
    const owned = existing.filter(n => n.content.data?.owner === owner);
    const otherAccount = existing.filter(n => n.content.data?.owner !== owner);
    // Evita que una sesión diferente muestre recordatorios de la otra cuenta.
    for (const old of otherAccount) await Notifications.cancelScheduledNotificationAsync(old.identifier);
    if (!active) {
      for (const old of owned) await Notifications.cancelScheduledNotificationAsync(old.identifier);
      return {scheduled:0,warning:null,exactAlarmPermission:await hasExactAlarmPermission()};
    }
    const permitted = await ensureReminderPermission(options.askPermission === true);
    if (!permitted) return {
      scheduled: owned.length,
      warning: 'Android no ha autorizado las notificaciones. Actívalas en Ajustes o en MauEarning.',
      exactAlarmPermission: await hasExactAlarmPermission(),
    };
    const exact = await hasExactAlarmPermission();
    const now = Date.now();
    const needed = new Map<string, {task:Pendiente;when:number;signature:string}>();
    for (const t of snapshot) {
      const when=wantsReminder(t,now);
      if (when === null) continue;
      needed.set(t.id_pendiente, {task:t,when,signature:reminderSignature(t,when,vibrate,exact)});
    }
    for (const old of owned) {
      const taskId=String(old.content.data?.taskId ?? '');
      const expected = needed.get(taskId);
      if (!expected || old.content.data?.signature !== expected.signature) {
        await Notifications.cancelScheduledNotificationAsync(old.identifier);
      } else {
        needed.delete(taskId); // Ya programado y sin cambios.
      }
    }
    for (const {task,when,signature} of needed.values()) {
      const isAlarm = task.tipo === 'alarma';
      await Notifications.scheduleNotificationAsync({
        content: {
          title: isAlarm ? '⏰ Alarma de MauEarning' : '🔔 MauEarning te recuerda',
          body: task.descripcion ? `${task.titulo}\n${task.descripcion}` : task.titulo,
          sound: isAlarm ? 'mauearning_alarma.wav' : 'default',
          data: {mauearning:PREFIX,owner,taskId:task.id_pendiente,signature},
          priority: isAlarm ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(when),
          ...(Platform.OS === 'android' ? {
            channelId: channel(task,vibrate),
            delivery: isAlarm && exact ? 'alarmClock' as const : 'bestEffort' as const,
          } : {}),
        },
      });
    }
    const containsAlarm = snapshot.some(t => t.tipo === 'alarma' && wantsReminder(t,now) !== null);
    return {
      scheduled: (await Notifications.getAllScheduledNotificationsAsync()).filter(n =>
        n.content.data?.mauearning === PREFIX && n.content.data?.owner === owner,
      ).length,
      exactAlarmPermission:exact,
      warning: containsAlarm && Platform.OS === 'android' && !exact
        ? 'Alarmas programadas, pero Android podría retrasarlas. Activa el permiso de alarmas exactas en Configuraciones.'
        : null,
    };
  };
  const next = pendingReconcile.then(work, work);
  pendingReconcile = next.catch(() => ({scheduled:0, warning:'No se pudieron actualizar los avisos locales.',exactAlarmPermission:false}));
  return next;
}

/** Prueba segura que no crea ningún pendiente ni documento en Firestore. */
export async function testNotificationInOneMinute(owner: string): Promise<void> {
  if (!await ensureReminderPermission(true)) throw new Error('No se autorizó mostrar notificaciones en Android.');
  const Notifications = await getNotifications();
  await Notifications.scheduleNotificationAsync({
    content: {
      title:'🔔 Prueba de MauEarning',
      body:'Las notificaciones funcionan sin conexión a internet.',
      sound:'default',
      data:{mauearningTest: PREFIX, owner},
    },
    trigger: {
      type:Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds:60,
      ...(Platform.OS==='android' ? {channelId:ANDROID_REMINDER} : {}),
    },
  });
}

export async function clearLocalRemindersOnSignOut(owner: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const Notifications = await getNotifications();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const entry of scheduled) {
    if (entry.content.data?.owner === owner &&
      (entry.content.data?.mauearning === PREFIX || entry.content.data?.mauearningTest === PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(entry.identifier);
    }
  }
}
