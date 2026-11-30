
import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '@/config/firebase';

type RecuperacionContrasenaProps = {
  mode?: 'request';
  onCancel: () => void;
  onEmailSent: (email: string) => void;
};

export default function RecuperacionContrasena({
  onCancel,
  onEmailSent,
}: RecuperacionContrasenaProps) {
  const [correo, setCorreo] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviarCorreo = async () => {
    const correoLimpio = correo.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
      setMensaje('Ingresa un correo electrónico válido.');
      return;
    }

    setEnviando(true);
    setMensaje('');

    try {
      auth.languageCode = 'es';

      await sendPasswordResetEmail(auth, correoLimpio);

      onEmailSent(correoLimpio);
    } catch (error: unknown) {
      const codigo =
        error && typeof error === 'object' && 'code' in error
          ? String(error.code)
          : '';

      if (codigo === 'auth/invalid-email') {
        setMensaje('El correo electrónico no es válido.');
      } else if (codigo === 'auth/too-many-requests') {
        setMensaje('Demasiados intentos. Inténtalo más tarde.');
      } else if (codigo === 'auth/network-request-failed') {
        setMensaje('Comprueba tu conexión a Internet.');
      } else {
        setMensaje('No se pudo enviar el correo de recuperación.');
        console.error('Error de recuperación Firebase:', error);
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.pantalla}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.contenido}>
        <View style={styles.formulario}>
          <Image
            source={require('../../assets/images/logoMauEarning.png')}
            style={styles.logo}
            resizeMode="contain"
          />

          <Text style={styles.titulo}>Recuperar contraseña</Text>

          <Text style={styles.descripcion}>
            Introduce tu correo electrónico y te enviaremos
            un enlace para restablecer tu contraseña.
          </Text>

          <Text style={styles.etiqueta}>Correo electrónico</Text>

          <TextInput
            style={styles.entrada}
            value={correo}
            onChangeText={setCorreo}
            placeholder="nombre@correo.com"
            keyboardType="email-address"
            autoCapitalize="none"
          />

          {mensaje ? (
            <Text style={styles.mensaje}>{mensaje}</Text>
          ) : null}

          <Pressable
            style={[styles.boton, styles.botonPrincipal]}
            onPress={enviarCorreo}
            disabled={enviando}
          >
            <Text style={styles.textoBotonPrincipal}>
              {enviando
                ? 'Enviando...'
                : 'Enviar correo electrónico para restablecer'}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.boton, styles.botonSecundario]}
            onPress={onCancel}
          >
            <Text style={styles.textoBotonSecundario}>
              Cancelar
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  contenido: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 36,
  },
  formulario: {
    width: '100%',
    maxWidth: 680,
  },
  logo: {
    width: '90%',
    height: 300,
    alignSelf: 'center',
    marginBottom: 14,
  },
  titulo: {
    color: '#123d38',
    fontSize: 30,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 32,
  },
  descripcion: {
    color: '#647a75',
    fontSize: 19,
    lineHeight: 30,
    textAlign: 'center',
    marginBottom: 36,
  },
  etiqueta: {
    color: '#234c46',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 10,
  },
  entrada: {
    height: 68,
    borderWidth: 1.5,
    borderColor: '#c4d5d1',
    borderRadius: 18,
    backgroundColor: '#fbfdfc',
    paddingHorizontal: 20,
    marginBottom: 24,
    color: '#234c46',
    fontSize: 18,
  },
  mensaje: {
    color: '#9b3c30',
    marginBottom: 16,
  },
  boton: {
    minHeight: 76,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    marginBottom: 16,
    paddingHorizontal: 18,
  },
  botonPrincipal: {
    backgroundColor: '#008577',
  },
  botonSecundario: {
    borderWidth: 2,
    borderColor: '#008577',
    backgroundColor: '#ffffff',
  },
  textoBotonPrincipal: {
    color: '#ffffff',
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  textoBotonSecundario: {
    color: '#008577',
    fontSize: 20,
    fontWeight: '700',
  },
});
