
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  Switch,
  StyleSheet,
  StatusBar,
} from 'react-native';

const THEME_KEY = 'temaOscuro';

function cargarModoOscuro() {
  if (typeof window === 'undefined') return false;

  try {
    return window.localStorage.getItem(THEME_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function Principal() {
  const [modoOscuro, setModoOscuro] = useState(cargarModoOscuro);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_KEY, String(modoOscuro));
    } catch {
    }
  }, [modoOscuro]);

  const cambiarTema = () => {
    setModoOscuro((anterior) => !anterior);
  };

  return (
    <View
      style={[
        styles.contenedor,
        {
          backgroundColor: modoOscuro
            ? '#121212'
            : '#fefffa',
        },
      ]}
    >
      <StatusBar
        barStyle={modoOscuro ? 'light-content' : 'dark-content'}
      />

      <Text
        style={[
          styles.titulo,
          { color: modoOscuro ? '#00c9a7' : '#007a50' },
        ]}
      >
        MauEarning
      </Text>

      <Text
        style={[
          styles.subtitulo,
          { color: modoOscuro ? '#ffffff' : '#333333' },
        ]}
      >
        Bienvenido a la aplicación
      </Text>

      <View style={styles.fila}>
        <Text
          style={[
            styles.etiqueta,
            { color: modoOscuro ? '#ffffff' : '#222222' },
          ]}
        >
          {modoOscuro ? '🌙 Modo oscuro' : '☀️ Modo claro'}
        </Text>

        <Switch
          value={modoOscuro}
          onValueChange={cambiarTema}
          trackColor={{
            false: '#cccccc',
            true: '#00c9a7',
          }}
          thumbColor="#ffffff"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  titulo: {
    fontSize: 42,
    fontWeight: '600',
    marginBottom: 15,
  },
  subtitulo: {
    fontSize: 20,
    marginBottom: 60,
  },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    padding: 20,
    borderRadius: 12,
  },
  etiqueta: {
    fontSize: 18,
    fontWeight: '500',
  },
});
    