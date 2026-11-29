import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

type EnvioCorreoContrasenaProps = {
  email: string;
  onBackToLogin: () => void;
};

export default function EnvioCorreoContrasena({
  email,
  onBackToLogin,
}: EnvioCorreoContrasenaProps) {
  return (
    <ScrollView
      style={styles.pantalla}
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
        <Text style={styles.titulo}>Restablecer su contraseña</Text>
        <Text style={styles.descripcion}>
          Si existe una cuenta con {email}, recibirás un enlace para restablecer
          tu contraseña. Si no aparece en unos minutos, revisa tu carpeta de
          correo no deseado.
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.boton,
            styles.botonSecundario,
            pressed && styles.presionado,
          ]}
          onPress={onBackToLogin}
          accessibilityRole="button"
        >
          <Text style={styles.textoBotonSecundario}>Volver a iniciar sesión</Text>
        </Pressable>
      </View>
    </ScrollView>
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
    marginBottom: 28,
  },
  boton: {
    minHeight: 68,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    paddingHorizontal: 18,
    marginBottom: 14,
  },
  botonSecundario: {
    borderWidth: 2,
    borderColor: '#008577',
    backgroundColor: '#ffffff',
  },
  presionado: {
    opacity: 0.82,
  },
  textoBotonSecundario: {
    color: '#008577',
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
});
