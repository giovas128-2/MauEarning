// Import the functions you need from the SDKs you need
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  getReactNativePersistence,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBZnPh19tVoDxoWWbmJo6rX-lv8LNClzIY",
  authDomain: "mauearning.firebaseapp.com",
  projectId: "mauearning",
  storageBucket: "mauearning.firebasestorage.app",
  messagingSenderId: "677474848306",
  appId: "1:677474848306:web:ceca56aef33ab8711ab62b"
};

// Initialize Firebase
export const app = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

function configurarAuth() {
  if (Platform.OS === 'web') {
    return getAuth(app);
  }

  try {
    return initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch (error) {
    // Expo puede reutilizar una instancia previamente inicializada.
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'auth/already-initialized'
    ) {
      return getAuth(app);
    }
    throw error;
  }
}

export const auth = configurarAuth();
export const db = getFirestore(app);

export default app;