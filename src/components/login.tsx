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
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '@/config/firebase';
import { cargarDemoFirestore } from '@/services/cargarDemoFirestore';

type LoginProps = {
  onRegister: () => void;
  onForgotPassword: () => void;
};

export default function Login({ onRegister, onForgotPassword }: LoginProps) {
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [mensaje, setMensaje] = useState('');

  
const iniciarSesion = async () => {
  if (!correo.trim() || !contrasena) {
    setMensaje('Ingresa tu correo electrónico y contraseña.');
    return;
  }

  try {
    const credenciales = await signInWithEmailAndPassword(
      auth,
      correo.trim().toLowerCase(),
      contrasena
    );
    try {
      await cargarDemoFirestore();
      console.log('Las siete colecciones están preparadas.');
    } catch (error) {
      console.error('Error al preparar Firestore:', error);
    }

    console.log(
      'Usuario autenticado:',
      credenciales.user.uid
    );

    setMensaje('¡Inicio de sesión correcto!');

  } catch (error: unknown) {
    const codigo =
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : '';

    switch (codigo) {
      case 'auth/invalid-email':
        setMensaje('El correo electrónico no es válido.');
        break;

      case 'auth/invalid-credential':
      case 'auth/user-not-found':
      case 'auth/wrong-password':
        setMensaje('Correo o contraseña incorrectos.');
        break;

      case 'auth/too-many-requests':
        setMensaje(
          'Demasiados intentos. Inténtalo nuevamente más tarde.'
        );
        break;

      case 'auth/network-request-failed':
        setMensaje('Comprueba tu conexión a Internet.');
        break;

      default:
        setMensaje('No se pudo iniciar sesión. Inténtalo de nuevo.');
        console.error('Error de Firebase Authentication:', error);
    }
  }
};


  return (
    <KeyboardAvoidingView
      style={styles.pantalla}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.contenido}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.formulario}>
          <Image
            source={require('../../assets/images/logoMauEarning.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="MauEarning"
          />

          <Text style={styles.titulo}>INICIAR SESIÓN</Text>

          <View style={styles.campo}>
            <Text style={styles.etiqueta}>Correo electrónico</Text>
            <TextInput
              style={styles.entrada}
              value={correo}
              onChangeText={setCorreo}
              placeholder="nombre@correo.com"
              placeholderTextColor="#82938f"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              accessibilityLabel="Correo electrónico"
            />
          </View>

          <View style={styles.campo}>
            <Text style={styles.etiqueta}>Contraseña</Text>
            <View style={styles.contrasenaContenedor}>
              <TextInput
                style={styles.entradaContrasena}
                value={contrasena}
                onChangeText={setContrasena}
                placeholder="••••••••"
                placeholderTextColor="#82938f"
                secureTextEntry={!mostrarContrasena}
                autoCapitalize="none"
                autoComplete="current-password"
                textContentType="password"
                accessibilityLabel="Contraseña"
              />
              <Pressable
                style={styles.botonOjo}
                onPress={() => setMostrarContrasena((visible) => !visible)}
                accessibilityRole="button"
                accessibilityLabel={
                  mostrarContrasena
                    ? 'Ocultar contraseña'
                    : 'Mostrar contraseña'
                }
              >
                <View style={styles.ojo}>
                  <View style={styles.pupila} />
                  {!mostrarContrasena && <View style={styles.ojoTachado} />}
                </View>
              </Pressable>
            </View>
          </View>

          <Pressable
            style={styles.recuperar}
            onPress={onForgotPassword}
            accessibilityRole="button"
          >
            <Text style={styles.enlace}>¿Olvidaste tu contraseña?</Text>
          </Pressable>

          {mensaje ? <Text style={styles.mensaje}>{mensaje}</Text> : null}

          <Pressable
            style={({ pressed }) => [
              styles.boton,
              styles.botonPrincipal,
              pressed && styles.botonPresionado,
            ]}
            onPress={iniciarSesion}
            accessibilityRole="button"
          >
            <Text style={styles.textoBotonPrincipal}>Entrar</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.boton,
              styles.botonSecundario,
              pressed && styles.botonPresionado,
            ]}
            onPress={onRegister}
            accessibilityRole="button"
          >
            <Text style={styles.textoBotonSecundario}>Registrarse</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
    width: '100%',
    backgroundColor: '#ffffff',
  },
  contenido: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: 24,
  },
  formulario: {
    width: '100%',
    maxWidth: 680,
  },
  logo: {
    width: '76%',
    height: 300,
    alignSelf: 'center',
    marginBottom: 14,
  },
  titulo: {
    color: '#123d38',
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 28,
  },
  campo: {
    marginBottom: 20,
  },
  etiqueta: {
    color: '#234c46',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  entrada: {
    height: 62,
    borderWidth: 1.5,
    borderColor: '#c4d5d1',
    borderRadius: 16,
    backgroundColor: '#fbfdfc',
    paddingHorizontal: 20,
    color: '#234c46',
    fontSize: 18,
  },
  contrasenaContenedor: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#c4d5d1',
    borderRadius: 16,
    backgroundColor: '#fbfdfc',
    paddingLeft: 20,
    paddingRight: 14,
  },
  entradaContrasena: {
    flex: 1,
    height: '100%',
    color: '#234c46',
    fontSize: 18,
  },
  botonOjo: {
    width: 42,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ojo: {
    width: 25,
    height: 17,
    borderWidth: 2,
    borderColor: '#607772',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-8deg' }],
  },
  pupila: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#607772',
  },
  ojoTachado: {
    position: 'absolute',
    width: 31,
    height: 2,
    backgroundColor: '#607772',
    transform: [{ rotate: '48deg' }],
  },
  recuperar: {
    alignSelf: 'flex-end',
    marginTop: -4,
    marginBottom: 30,
    paddingVertical: 4,
  },
  enlace: {
    color: '#008577',
    fontSize: 17,
    fontWeight: '600',
  },
  mensaje: {
    color: '#9b3c30',
    fontSize: 15,
    marginBottom: 14,
  },
  boton: {
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    marginBottom: 12,
  },
  botonPrincipal: {
    backgroundColor: '#008577',
  },
  botonSecundario: {
    borderWidth: 2,
    borderColor: '#008577',
    backgroundColor: '#ffffff',
  },
  botonPresionado: {
    opacity: 0.82,
  },
  textoBotonPrincipal: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '700',
  },
  textoBotonSecundario: {
    color: '#008577',
    fontSize: 20,
    fontWeight: '700',
  },
});