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
import { apiRequest } from '@/utils/api';

type RecuperacionContrasenaProps =
  | {
      mode?: 'request';
      onCancel: () => void;
      onEmailSent: (email: string) => void;
    }
  | {
      mode: 'reset';
      token: string;
      onPasswordReset: () => void;
    };

export default function RecuperacionContrasena(
  props: RecuperacionContrasenaProps,
) {
  if (props.mode === 'reset') {
    return (
      <RestablecerContrasena
        token={props.token}
        onPasswordReset={props.onPasswordReset}
      />
    );
  }

  return <SolicitarRecuperacion {...props} />;
}

function SolicitarRecuperacion({
  onCancel,
  onEmailSent,
}: Extract<RecuperacionContrasenaProps, { mode?: 'request' }>) {
  const [correo, setCorreo] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [esError, setEsError] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const enviarCorreo = async () => {
    const correoLimpio = correo.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
      setEsError(true);
      setMensaje('Ingresa una dirección de correo electrónico válida.');
      return;
    }

    setEnviando(true);
    try {
      await apiRequest('request-password-reset', { email: correoLimpio });
      setEsError(false);
      onEmailSent(correoLimpio);
    } catch (error) {
      setEsError(true);
      setMensaje(
        error instanceof Error ? error.message : 'No se pudo solicitar el correo.',
      );
    } finally {
      setEnviando(false);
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

          <Text style={styles.titulo}>Recuperar contraseña</Text>
          <Text style={styles.descripcion}>
            Introduce la dirección de correo electrónico verificada de tu cuenta
            de usuario y te enviamos un enlace para restablecer la contraseña.
          </Text>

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

          {mensaje ? (
            <Text style={[styles.mensaje, esError && styles.mensajeError]}>
              {mensaje}
            </Text>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.boton,
              styles.botonPrincipal,
              pressed && styles.botonPresionado,
            ]}
            onPress={enviarCorreo}
            disabled={enviando}
            accessibilityRole="button"
          >
            <Text style={styles.textoBotonPrincipal}>
              {enviando
                ? 'Enviando...'
                : 'Enviar correo electrónico para restablecer'}
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.boton,
              styles.botonSecundario,
              pressed && styles.botonPresionado,
            ]}
            onPress={onCancel}
            accessibilityRole="button"
          >
            <Text style={styles.textoBotonSecundario}>Cancelar</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type RestablecerContrasenaProps = {
  token: string;
  onPasswordReset: () => void;
};

function RestablecerContrasena({
  token,
  onPasswordReset,
}: RestablecerContrasenaProps) {
  const [contrasena, setContrasena] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cambiarContrasena = async () => {
    if (contrasena.length < 8) {
      setMensaje('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (contrasena !== confirmacion) {
      setMensaje('Las contraseñas no coinciden.');
      return;
    }

    setGuardando(true);
    try {
      await apiRequest('reset-password', { token, password: contrasena });
      onPasswordReset();
    } catch (error) {
      setMensaje(
        error instanceof Error
          ? error.message
          : 'No se pudo actualizar la contraseña.',
      );
    } finally {
      setGuardando(false);
    }
  };

  const renderPasswordField = (
    label: string,
    value: string,
    onChangeText: (text: string) => void,
    visible: boolean,
    onToggleVisibility: () => void,
  ) => (
    <View style={styles.campoRestablecer}>
      <Text style={styles.etiqueta}>{label}</Text>
      <View style={styles.contrasenaContenedor}>
        <TextInput
          style={styles.entradaContrasena}
          value={value}
          onChangeText={onChangeText}
          placeholder="••••••••"
          placeholderTextColor="#82938f"
          secureTextEntry={!visible}
          autoCapitalize="none"
          accessibilityLabel={label}
        />
        <Pressable
          style={styles.botonOjo}
          onPress={onToggleVisibility}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        >
          <View style={styles.ojo}>
            <View style={styles.pupila} />
            {!visible && <View style={styles.ojoTachado} />}
          </View>
        </Pressable>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={styles.pantalla}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.contenidoRestablecer}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.formulario}>
          <Image
            source={require('../../assets/images/logoMauEarning.png')}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="MauEarning"
          />
          <Text style={styles.titulo}>Actualizar contraseña</Text>

          {renderPasswordField(
            'Cambiar contraseña',
            contrasena,
            setContrasena,
            mostrarContrasena,
            () => setMostrarContrasena((visible) => !visible),
          )}
          {renderPasswordField(
            'Confirmar contraseña',
            confirmacion,
            setConfirmacion,
            mostrarConfirmacion,
            () => setMostrarConfirmacion((visible) => !visible),
          )}

          {mensaje ? <Text style={styles.mensajeError}>{mensaje}</Text> : null}

          <Pressable
            style={({ pressed }) => [
              styles.boton,
              styles.botonPrincipal,
              pressed && styles.botonPresionado,
            ]}
            onPress={cambiarContrasena}
            disabled={guardando}
            accessibilityRole="button"
          >
            <Text style={styles.textoBotonPrincipal}>
              {guardando ? 'Guardando...' : 'Cambiar'}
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
    width: '100%',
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
  contenidoRestablecer: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 36,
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
  campo: {
    marginBottom: 24,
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
    color: '#234c46',
    fontSize: 18,
  },
  mensaje: {
    color: '#008577',
    fontSize: 15,
    marginBottom: 16,
  },
  mensajeError: {
    color: '#9b3c30',
  },
  campoRestablecer: {
    marginBottom: 24,
  },
  contrasenaContenedor: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#c4d5d1',
    borderRadius: 18,
    backgroundColor: '#fbfdfc',
    paddingLeft: 20,
    paddingRight: 12,
  },
  entradaContrasena: {
    flex: 1,
    minHeight: 64,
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
  boton: {
    minHeight: 76,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    paddingHorizontal: 18,
    marginBottom: 16,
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