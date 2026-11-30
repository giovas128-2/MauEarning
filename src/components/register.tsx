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
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '@/config/firebase';

type RegisterProps = {
  onCancel: () => void;
  onLogin: () => void;
  onAccountCreated: (email: string) => void;
};

export default function Register({
  onCancel,
  onLogin,
  onAccountCreated,
}: RegisterProps) {
  const [nombre, setNombre] = useState('');
  const [apellidoPaterno, setApellidoPaterno] = useState('');
  const [apellidoMaterno, setApellidoMaterno] = useState('');
  const [correo, setCorreo] = useState('');
  const [usuario, setUsuario] = useState('');
  const [creandoCuenta, setCreandoCuenta] = useState(false);
  const [contrasena, setContrasena] = useState('');
  const [confirmarContrasena, setConfirmarContrasena] = useState('');
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const proveedores = [
    { nombre: 'Google', logo: require('../../assets/images/logoGoogle.png') },
    {
      nombre: 'Microsoft',
      logo: require('../../assets/images/logoMicrosoft.png'),
    },
    {
      nombre: 'Facebook',
      logo: require('../../assets/images/logoFacebook.png'),
    },
  ];

  const registrar = (proveedor: string) => {
    if (
      !nombre.trim() ||
      !apellidoPaterno.trim() ||
      !apellidoMaterno.trim() ||
      !correo.trim() ||
      !usuario.trim() ||
      !contrasena ||
      !confirmarContrasena
    ) {
      setMensaje('Completa todos los campos para continuar.');
      return;
    }

    if (contrasena !== confirmarContrasena) {
      setMensaje('Las contraseñas no coinciden.');
      return;
    }

    setMensaje(`El registro con ${proveedor} aún no está conectado.`);
  };

  const crearCuenta = async () => {
    if (
      !nombre.trim() ||
      !apellidoPaterno.trim() ||
      !apellidoMaterno.trim() ||
      !correo.trim() ||
      !usuario.trim() ||
      !contrasena ||
      !confirmarContrasena
    ) {
      setMensaje('Completa todos los campos para continuar.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) {
      setMensaje('Ingresa una dirección de correo electrónico válida.');
      return;
    }

    if (contrasena.length < 8) {
      setMensaje('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    if (contrasena !== confirmarContrasena) {
      setMensaje('Las contraseñas no coinciden.');
      return;
    }

    if (creandoCuenta) return;
    setCreandoCuenta(true);
    setMensaje('');
    const email = correo.trim().toLowerCase();
    let cuentaCreada = false;

    try {
      const credenciales = await createUserWithEmailAndPassword(auth, email, contrasena);
      cuentaCreada = true;

      // Los nombres de los campos corresponden a tu Excel.
      await setDoc(doc(db, 'USUARIOS', credenciales.user.uid), {
        id: credenciales.user.uid,
        nombre: nombre.trim(),
        'apellido paterno': apellidoPaterno.trim(),
        'apellido materno': apellidoMaterno.trim(),
        correo: email,
        usuario: usuario.trim(),
      });

      // El flujo actual de MauEarning regresa al formulario de inicio de sesión.
      await signOut(auth);
      onAccountCreated(email);
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error
        ? String(error.code) : '';
      if (cuentaCreada) {
        // La cuenta ya existe en Authentication, pero falta revisar el perfil.
        setMensaje('Se creó la cuenta, pero no terminó de guardarse el perfil. No vuelvas a registrarte con el mismo correo; revisa Firestore.');
      } else if (code === 'auth/email-already-in-use') {
        setMensaje('Ya existe una cuenta en Firebase con ese correo.');
      } else if (code === 'auth/invalid-email') {
        setMensaje('Ingresa un correo electrónico válido.');
      } else if (code === 'auth/weak-password') {
        setMensaje('Firebase rechazó la contraseña. Usa una más segura.');
      } else {
        console.error('Error de registro Firebase:', error);
        setMensaje('No se pudo crear la cuenta en Firebase. Revisa la consola.');
      }
    } finally {
      setCreandoCuenta(false);
    }
  };

  const renderPasswordField = (
    label: string,
    value: string,
    onChangeText: (text: string) => void,
    visible: boolean,
    onToggleVisibility: () => void,
    accessibilityLabel: string,
  ) => (
    <View style={styles.campo}>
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
          accessibilityLabel={accessibilityLabel}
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
        contentContainerStyle={styles.contenido}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.formulario}>
          <Text style={styles.titulo}>Registrarse</Text>

          <View style={styles.campo}>
            <Text style={styles.etiqueta}>Nombre</Text>
            <TextInput
              style={styles.entrada}
              value={nombre}
              onChangeText={setNombre}
              placeholder="Ingresa tu nombre"
              placeholderTextColor="#82938f"
              autoCapitalize="words"
              autoComplete="name"
              accessibilityLabel="Nombre"
            />
          </View>

          <View style={styles.apellidos}>
            <View style={[styles.campo, styles.apellido]}>
              <Text style={styles.etiqueta}>Apellido paterno</Text>
              <TextInput
                style={styles.entrada}
                value={apellidoPaterno}
                onChangeText={setApellidoPaterno}
                placeholder="Ingresa tu apellido paterno"
                placeholderTextColor="#82938f"
                autoCapitalize="words"
                accessibilityLabel="Apellido paterno"
              />
            </View>
            <View style={[styles.campo, styles.apellido]}>
              <Text style={styles.etiqueta}>Apellido materno</Text>
              <TextInput
                style={styles.entrada}
                value={apellidoMaterno}
                onChangeText={setApellidoMaterno}
                placeholder="Ingresa tu apellido materno"
                placeholderTextColor="#82938f"
                autoCapitalize="words"
                accessibilityLabel="Apellido materno"
              />
            </View>
          </View>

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
              accessibilityLabel="Correo electrónico"
            />
          </View>

          <View style={styles.campo}>
            <Text style={styles.etiqueta}>Nombre de usuario</Text>
            <TextInput
              style={styles.entrada}
              value={usuario}
              onChangeText={setUsuario}
              placeholder="Elige tu nombre de usuario"
              placeholderTextColor="#82938f"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Nombre de usuario"
            />
          </View>

          {renderPasswordField(
            'Contraseña',
            contrasena,
            setContrasena,
            mostrarContrasena,
            () => setMostrarContrasena((visible) => !visible),
            'Contraseña',
          )}

          {renderPasswordField(
            'Confirmar contraseña',
            confirmarContrasena,
            setConfirmarContrasena,
            mostrarConfirmacion,
            () => setMostrarConfirmacion((visible) => !visible),
            'Confirmar contraseña',
          )}

          <Text style={styles.tituloCuentas}>Registrarse con una cuenta</Text>

          <View style={styles.proveedores}>
            {proveedores.map(({ nombre, logo }) => (
              <Pressable
                key={nombre}
                style={({ pressed }) => [
                  styles.botonProveedor,
                  pressed && styles.botonPresionado,
                ]}
                onPress={() => registrar(nombre)}
                accessibilityRole="button"
                accessibilityLabel={`Registrarse con ${nombre}`}
              >
                <Image
                  source={logo}
                  style={styles.logoProveedor}
                  resizeMode="contain"
                  accessible={false}
                />
              </Pressable>
            ))}
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.botonCrearCuenta,
              pressed && styles.botonPresionado,
            ]}
            onPress={crearCuenta}
            disabled={creandoCuenta}
            accessibilityRole="button"
          >
            <Text style={styles.textoCrearCuenta}>
              {creandoCuenta ? 'Creando cuenta...' : 'Crear cuenta'}
            </Text>
          </Pressable>

          {mensaje ? <Text style={styles.mensaje}>{mensaje}</Text> : null}

          <View style={styles.acciones}>
            <Pressable
              style={({ pressed }) => [
                styles.botonAccion,
                styles.botonCancelar,
                pressed && styles.botonPresionado,
              ]}
              onPress={onCancel}
              accessibilityRole="button"
            >
              <Text style={styles.textoCancelar}>Cancelar</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.botonAccion,
                styles.botonIniciarSesion,
                pressed && styles.botonPresionado,
              ]}
              onPress={onLogin}
              accessibilityRole="button"
            >
              <Text style={styles.textoIniciarSesion}>Iniciar sesión</Text>
            </Pressable>
          </View>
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
    paddingTop: 32,
    paddingBottom: 36,
  },
  formulario: {
    width: '100%',
    maxWidth: 680,
  },
  titulo: {
    color: '#123d38',
    fontSize: 32,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 20,
    marginBottom: 48,
  },
  campo: {
    flex: 1,
    marginBottom: 24,
  },
  etiqueta: {
    color: '#234c46',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 10,
  },
  entrada: {
    minHeight: 64,
    borderWidth: 1.5,
    borderColor: '#c4d5d1',
    borderRadius: 18,
    backgroundColor: '#fbfdfc',
    paddingHorizontal: 20,
    paddingVertical: 12,
    color: '#234c46',
    fontSize: 18,
  },
  apellidos: {
    flexDirection: 'row',
    gap: 16,
  },
  apellido: {
    minWidth: 0,
  },
  contrasenaContenedor: {
    minHeight: 64,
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
    minHeight: 60,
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
  tituloCuentas: {
    color: '#234c46',
    fontSize: 19,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 24,
  },
  proveedores: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  botonProveedor: {
    flex: 1,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#c4d5d1',
    borderRadius: 18,
    backgroundColor: '#fbfdfc',
  },
  logoProveedor: {
    width: 20,
    height: 20,
  },
  mensaje: {
    color: '#9b3c30',
    fontSize: 15,
    marginBottom: 14,
  },
  botonCrearCuenta: {
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: '#008577',
    marginBottom: 18,
  },
  textoCrearCuenta: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  acciones: {
    flexDirection: 'row',
    gap: 16,
  },
  botonAccion: {
    flex: 1,
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  botonCancelar: {
    borderWidth: 1.5,
    borderColor: '#c4d5d1',
    backgroundColor: '#fbfdfc',
  },
  botonIniciarSesion: {
    backgroundColor: '#008577',
  },
  botonPresionado: {
    opacity: 0.8,
  },
  textoCancelar: {
    color: '#234c46',
    fontSize: 17,
    fontWeight: '600',
  },
  textoIniciarSesion: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700',
  },
});