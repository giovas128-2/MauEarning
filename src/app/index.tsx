import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View, ActivityIndicator } from 'react-native';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from '@/config/firebase';
import Carga from '@/components/carga';
import Login from '@/components/login';
import Register from '@/components/register';
import RecuperacionContrasena from '@/components/recuperacionContraseña';
import EnvioCorreoContrasena from '@/components/envioCorreoContraseña';
import MauEarningDashboard from '@/components/mauearning/MauEarningDashboard';

const CARGA_COMPLETADA_KEY = 'cargaCompletada';

function actualizarHash(pantalla: 'carga' | 'login' | 'register' | 'recuperacionContraseña' | 'envioCorreoContraseña') {
  if (Platform.OS !== 'web') return;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/${pantalla}`);
}

export default function Index() {
  const [mostrarCarga, setMostrarCarga] = useState<boolean | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [mostrarRegistro, setMostrarRegistro] = useState(false);
  const [mostrarRecuperacion, setMostrarRecuperacion] = useState(false);
  const [mostrarCorreoEnviado, setMostrarCorreoEnviado] = useState(false);
  const [correoRecuperacion, setCorreoRecuperacion] = useState('');

  useEffect(() => onAuthStateChanged(auth, (next) => {
    setUser(next);
    setAuthReady(true);
  }), []);

  useEffect(() => {
    const temporizador = setTimeout(() => {
      if (Platform.OS !== 'web') {
        setMostrarCarga(true);
        return;
      }
      let cargaYaMostrada = false;
      try {
        cargaYaMostrada = window.sessionStorage.getItem(CARGA_COMPLETADA_KEY) === 'true';
        if (!cargaYaMostrada) window.sessionStorage.setItem(CARGA_COMPLETADA_KEY, 'true');
      } catch (error) {
        console.warn('No se pudo consultar el estado de carga:', error);
      }
      setMostrarCarga(!cargaYaMostrada);
      actualizarHash(cargaYaMostrada ? 'login' : 'carga');
    }, 0);
    return () => clearTimeout(temporizador);
  }, []);

  const mostrarLogin = useCallback(() => {
    setMostrarCarga(false);
    actualizarHash('login');
  }, []);
  const abrirLogin = useCallback(() => {
    setMostrarRegistro(false);
    setMostrarRecuperacion(false);
    setMostrarCorreoEnviado(false);
    actualizarHash('login');
  }, []);
  const abrirRegistro = useCallback(() => {
    setMostrarRegistro(true);
    setMostrarRecuperacion(false);
    actualizarHash('register');
  }, []);
  const abrirRecuperacion = useCallback(() => {
    setMostrarRegistro(false);
    setMostrarRecuperacion(true);
    setMostrarCorreoEnviado(false);
    actualizarHash('recuperacionContraseña');
  }, []);
  const mostrarVistaCorreo = useCallback((email: string) => {
    setCorreoRecuperacion(email);
    setMostrarRecuperacion(false);
    setMostrarCorreoEnviado(true);
    actualizarHash('envioCorreoContraseña');
  }, []);

  if (!authReady || mostrarCarga === null) {
    return <View style={styles.centrado}><ActivityIndicator color="#15656F" size="large" /></View>;
  }

  // No cambiamos el login ni el registro ya existente: Firebase determina
  // cuándo mostrar el espacio de trabajo de un usuario autenticado.
  if (user && !mostrarRegistro) return <MauEarningDashboard />;

  return (
    <View style={styles.contenedor}>
      {mostrarCarga ? (
        <Carga onFinish={mostrarLogin} />
      ) : mostrarRegistro ? (
        <Register onCancel={abrirLogin} onLogin={abrirLogin} onAccountCreated={abrirLogin} />
      ) : mostrarCorreoEnviado ? (
        <EnvioCorreoContrasena email={correoRecuperacion} onBackToLogin={abrirLogin} />
      ) : mostrarRecuperacion ? (
        <RecuperacionContrasena mode="request" onCancel={abrirLogin} onEmailSent={mostrarVistaCorreo} />
      ) : (
        <Login onRegister={abrirRegistro} onForgotPassword={abrirRecuperacion} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, width: '100%', alignSelf: 'stretch' },
  centrado: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
