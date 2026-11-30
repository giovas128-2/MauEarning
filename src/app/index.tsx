
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import Carga from '@/components/carga';
import Login from '@/components/login';
import Register from '@/components/register';
import RecuperacionContrasena from '@/components/recuperacionContraseña';
import EnvioCorreoContrasena from '@/components/envioCorreoContraseña';

const CARGA_COMPLETADA_KEY = 'cargaCompletada';

function actualizarHash(
  pantalla:
    | 'carga'
    | 'login'
    | 'register'
    | 'recuperacionContraseña'
    | 'envioCorreoContraseña',
) {
  if (Platform.OS !== 'web') return;

  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${window.location.search}#/${pantalla}`,
  );
}

export default function Index() {
  const [mostrarCarga, setMostrarCarga] = useState<boolean | null>(null);
  const [mostrarRegistro, setMostrarRegistro] = useState(false);
  const [mostrarRecuperacion, setMostrarRecuperacion] = useState(false);
  const [mostrarCorreoEnviado, setMostrarCorreoEnviado] = useState(false);
  const [correoRecuperacion, setCorreoRecuperacion] = useState('');

  useEffect(() => {
    const temporizador = setTimeout(() => {
      if (Platform.OS !== 'web') {
        setMostrarCarga(true);
        return;
      }

      let cargaYaMostrada = false;

      try {
        cargaYaMostrada =
          window.sessionStorage.getItem(CARGA_COMPLETADA_KEY) === 'true';

        if (!cargaYaMostrada) {
          window.sessionStorage.setItem(CARGA_COMPLETADA_KEY, 'true');
        }
      } catch (error) {
        console.error(
          'No se pudo consultar o guardar el estado de carga.',
          error,
        );
      }

      setMostrarCarga(!cargaYaMostrada);
      actualizarHash(cargaYaMostrada ? 'login' : 'carga');
    }, 0);

    return () => clearTimeout(temporizador);
  }, []);

  const mostrarTema = useCallback(() => {
    setMostrarCarga(false);
    actualizarHash('login');
  }, []);

  const abrirRegistro = useCallback(() => {
    setMostrarRegistro(true);
    setMostrarRecuperacion(false);
    actualizarHash('register');
  }, []);

  const abrirLogin = useCallback(() => {
    setMostrarRegistro(false);
    setMostrarRecuperacion(false);
    setMostrarCorreoEnviado(false);
    actualizarHash('login');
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

  const cuentaCreada = useCallback(() => {
    abrirLogin();
  }, [abrirLogin]);

  if (mostrarCarga === null) {
    return null;
  }

  return (
    <View style={styles.contenedor}>
      {mostrarCarga ? (
        <Carga onFinish={mostrarTema} />
      ) : mostrarRegistro ? (
        <Register
          onCancel={abrirLogin}
          onLogin={abrirLogin}
          onAccountCreated={cuentaCreada}
        />
      ) : mostrarCorreoEnviado ? (
        <EnvioCorreoContrasena
          email={correoRecuperacion}
          onBackToLogin={abrirLogin}
        />
      ) : mostrarRecuperacion ? (
        <RecuperacionContrasena
          mode="request"
          onCancel={abrirLogin}
          onEmailSent={mostrarVistaCorreo}
        />
      ) : (
        <Login
          onRegister={abrirRegistro}
          onForgotPassword={abrirRecuperacion}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    width: '100%',
    alignSelf: 'stretch',
  },
});
