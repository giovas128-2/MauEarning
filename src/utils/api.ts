import { Platform } from 'react-native';
import Constants from 'expo-constants';

type ApiAction =
  | 'register'
  | 'login'
  | 'request-password-reset'
  | 'reset-password';

function getApiUrl(action: ApiAction) {
  const configuredUrl = Constants.expoConfig?.extra?.apiUrl;
  const baseUrl =
    typeof configuredUrl === 'string' && configuredUrl.trim()
      ? configuredUrl.replace(/\/+$/, '')
      : null;
  const host =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.location.hostname
      : Platform.OS === 'android'
        ? '10.0.2.2'
        : 'localhost';

  return `${baseUrl ?? `http://${host}:8001`}/api.php?action=${action}`;
}

export async function apiRequest(
  action: ApiAction,
  payload: Record<string, string>,
) {
  let response: Response;
  try {
    response = await fetch(getApiUrl(action), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    console.error(`No se pudo conectar con el backend (${action}).`, error);
    throw new Error(
      'No se pudo conectar al servidor local. Confirma que el backend esté iniciado.',
    );
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch (error) {
    console.error(`El backend respondió con JSON inválido (${action}).`, error);
    throw new Error('El servidor devolvió una respuesta no válida.');
  }

  if (!response.ok) {
    const message =
      typeof result === 'object' &&
      result !== null &&
      'error' in result &&
      typeof result.error === 'string'
        ? result.error
        : 'El servidor no pudo completar la solicitud.';
    throw new Error(message);
  }
}
