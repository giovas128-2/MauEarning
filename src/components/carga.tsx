import { useEffect } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';

type CargaProps = {
  onFinish?: () => void;
};

export default function Carga({ onFinish }: CargaProps) {
  useEffect(() => {
    const temporizador = setTimeout(() => {
      onFinish?.();
    }, 3000);

    return () => clearTimeout(temporizador);
  }, [onFinish]);

  return (
    <View style={styles.contenedor}>
      <View style={styles.central}>
        <Image
          source={require('../../assets/images/logoMauEarning.png')}
          style={styles.logo}
          resizeMode="contain"
        />

        <ActivityIndicator
          size="large"
          color="#00c9a7"
          style={styles.spinner}
        />
      </View>

      <Text style={styles.firma}>Firma</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    width: '100%',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fefffa',
    paddingTop: 80,
    paddingBottom: 40,
  },
  central: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    width: 280,
    height: 280,
    marginBottom: 12,
  },
  spinner: {
    marginTop: 130,
    transform: [{ scale: 1.4 }],
  },
  firma: {
    color: '#007a50',
    fontFamily: 'Arial',
    fontSize: 28,
  },
});