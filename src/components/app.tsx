
import { useState } from 'react';
import Carga from './carga';
import Principal from './tema';

export default function App() {
  const [cargando, setCargando] = useState(true);

  return cargando ? (
    <Carga onFinish={() => setCargando(false)} />
  ) : (
    <Principal />
  );
}
