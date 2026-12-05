/** Corre desde la raíz app1: node scripts/configurar-notificaciones.js */
const fs = require('fs');
const path = require('path');
const file = path.resolve(process.cwd(), 'app.json');
if (!fs.existsSync(file)) throw new Error('Ejecuta el script desde la carpeta app1 (donde está app.json).');
const json = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!json.expo) throw new Error('No hay configuración expo en app.json.');
json.expo.plugins ??= [];
const pluginIndex = json.expo.plugins.findIndex(p => p === 'expo-notifications' ||
  (Array.isArray(p) && p[0] === 'expo-notifications'));
const alarmSound = './assets/sounds/mauearning_alarma.wav';
if (pluginIndex === -1) {
  json.expo.plugins.push(['expo-notifications', {sounds: [alarmSound]}]);
} else {
  const existing = json.expo.plugins[pluginIndex];
  const config = Array.isArray(existing) ? (existing[1] ?? {}) : {};
  config.sounds ??= [];
  if (!config.sounds.includes(alarmSound)) config.sounds.push(alarmSound);
  json.expo.plugins[pluginIndex] = ['expo-notifications', config];
}
json.expo.android ??= {};
json.expo.android.permissions ??= [];
for (const permission of ['android.permission.POST_NOTIFICATIONS','android.permission.SCHEDULE_EXACT_ALARM']) {
  if (!json.expo.android.permissions.includes(permission)) json.expo.android.permissions.push(permission);
}
fs.writeFileSync(file, JSON.stringify(json, null, 2) + '\n');
console.log('Expo Notifications habilitado. Se conservaron los demás plugins y ajustes de app.json.');
