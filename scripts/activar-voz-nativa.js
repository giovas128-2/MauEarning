/**
 * Agrega el plugin de reconocimiento de voz a app.json sin borrar el resto
 * de la configuración Expo. Ejecutar desde la raíz: node scripts/activar-voz-nativa.js
 */
const fs = require('node:fs');
const path = require('node:path');
const appJson = path.join(process.cwd(), 'app.json');
const content = JSON.parse(fs.readFileSync(appJson, 'utf8'));
if (!content.expo) throw new Error('El archivo app.json no contiene la propiedad expo.');
content.expo.plugins = Array.isArray(content.expo.plugins) ? content.expo.plugins : [];
const pluginName = 'expo-speech-recognition';
if (!content.expo.plugins.some(p => (typeof p === 'string' ? p : p[0]) === pluginName)) {
  content.expo.plugins.push([pluginName, {
    microphonePermission: 'MauEarning necesita el micrófono para escuchar tus pendientes.',
    speechRecognitionPermission: 'MauEarning convierte tu voz en texto para crear recordatorios.',
  }]);
  fs.writeFileSync(appJson, JSON.stringify(content, null, 2) + '\n');
  process.stdout.write('Plugin agregado a app.json.\n');
} else {
  process.stdout.write('El plugin ya está configurado en app.json.\n');
}
