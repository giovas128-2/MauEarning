/**
 * MauEarning · Tablero de Post-its dentro de carpetas.
 * Las coordenadas se guardan en unidades lógicas: no cambian al hacer zoom.
 * La pantalla Home permanece en MauEarningDashboard.tsx, sin alteraciones.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import type { Carpeta, Pendiente } from '@/types/firestore';

export type FolderViewMode = 'disperso' | 'ordenado';

type Props = {
  folder: Carpeta;
  folders: Carpeta[];
  tasks: Pendiente[];
  dark?: boolean;
  onOpenFolder: (id: string) => void;
  onOpenTask: (id: string) => void;
  onMoveNote: (id: string, x: number, y: number) => void;
  onChangeView: (mode: FolderViewMode) => void;
};

const INK = '#282828';
const TEAL = '#15656F';
const AQUA = '#63BDB5';
const PAPER = ['#B6E6DD', '#F9EAA0', '#F2C8DC', '#BBD8F5', '#DDD2F7', '#F2F2E9'];
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const noteColor = (task: Pendiente, index: number) => task.nota_color || PAPER[index % PAPER.length];

function Sticky({
  task, index, x, y, width, zoom, canDrag, maxX, maxY, onOpen, onMove,
}: {
  task: Pendiente;
  index: number;
  x: number;
  y: number;
  width: number;
  zoom: number;
  canDrag: boolean;
  maxX: number;
  maxY: number;
  onOpen: () => void;
  onMove: (x: number, y: number) => void;
}) {
  const [position, setPosition] = useState({ x, y });
  const positionRef = useRef({ x, y });
  const gestureStart = useRef({ x, y });
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  useEffect(() => {
    positionRef.current = { x, y };
    setPosition({ x, y });
  }, [x, y, task.id_pendiente]);

  const height = task.nota_tamano === 'grande' ? 150 : task.nota_tamano === 'pequena' ? 104 : 130;
  const rotation = finite(task.nota_rotacion) ? clamp(task.nota_rotacion, -30, 30) : 0;
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_, g) => canDrag && g.numberActiveTouches === 1 && Math.abs(g.dx) + Math.abs(g.dy) > 9,
    onPanResponderGrant: () => { gestureStart.current = { ...positionRef.current }; },
    onPanResponderMove: (_, g) => {
      if (g.numberActiveTouches > 1) return;
      const next = {
        x: clamp(gestureStart.current.x + g.dx / zoom, 8, Math.max(8, maxX - width)),
        y: clamp(gestureStart.current.y + g.dy / zoom, 8, Math.max(8, maxY - height)),
      };
      positionRef.current = next;
      setPosition(next);
    },
    onPanResponderRelease: () => {
      if (canDrag) onMoveRef.current(Math.round(positionRef.current.x), Math.round(positionRef.current.y));
    },
    onPanResponderTerminate: () => {
      setPosition(positionRef.current);
    },
  }), [canDrag, height, maxX, maxY, width, zoom]);

  return (
    <View
      {...(canDrag ? responder.panHandlers : {})}
      style={{
        position: 'absolute', left: position.x * zoom, top: position.y * zoom,
        width: width * zoom, height: height * zoom,
        transform: [{ rotate: String(rotation) + 'deg' }],
        elevation: 2, zIndex: canDrag ? 2 : 1,
      }}
    >
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={'Abrir nota ' + task.titulo}
        style={[styles.note, { backgroundColor: noteColor(task, index), padding: 9 * zoom }]}
      >
        <Text style={{ fontSize: 10 * zoom, color: '#435955', marginBottom: 4 * zoom }}>
          {task.tipo === 'alarma' ? '⏰' : task.tipo === 'recordatorio' ? '🔔' : '☑'}
          {task.nota_favorita ? '  ★' : ''}
          {task.estado === 'completado' ? '  ✓ Hecho' : ''}
        </Text>
        <Text
          numberOfLines={4}
          style={{ fontSize: (task.nota_tamano === 'grande' ? 17 : 14) * zoom, color: INK, fontWeight: '700', lineHeight: 19 * zoom }}
        >
          {task.titulo}
        </Text>
        <View style={{ flex: 1 }} />
        <Text style={{ fontSize: 9 * zoom, color: '#475454' }}>{task.fecha} · {task.hora}</Text>
      </Pressable>
    </View>
  );
}

function SmallNote({ task, index, zoom }: { task: Pendiente; index: number; zoom: number }) {
  return (
    <View style={{
      backgroundColor: noteColor(task, index), width: 105 * zoom, minHeight: 98 * zoom,
      padding: 9 * zoom, borderRadius: 2, marginRight: 9 * zoom, marginBottom: 10 * zoom,
      elevation: 2,
    }}>
      <Text style={{ color: INK, fontSize: 12 * zoom, lineHeight: 16 * zoom, fontWeight: '700' }} numberOfLines={4}>{task.titulo}</Text>
      <View style={{ flex: 1 }} />
      <Text style={{ color: '#455755', fontSize: 9 * zoom }}>
        {task.tipo === 'alarma' ? '⏰' : task.tipo === 'recordatorio' ? '🔔' : '☑'} {task.hora}
      </Text>
    </View>
  );
}

function BoardCanvas({
  tasks, mode, zoom, baseWidth, onOpenTask, onMoveNote, dark, minHeight = 300,
}: {
  tasks: Pendiente[];
  mode: FolderViewMode;
  zoom: number;
  baseWidth: number;
  onOpenTask: (id: string) => void;
  onMoveNote: (id: string, x: number, y: number) => void;
  dark?: boolean;
  minHeight?: number;
}) {
  const width = Math.max(baseWidth, 155);
  const columns = width > 540 ? 3 : width > 285 ? 2 : 1;
  const noteWidth = (width - 26 - 12 * (columns - 1)) / columns;
  const maxSavedY = tasks.reduce((max, task) => Math.max(max, finite(task.nota_y) ? task.nota_y : 0), 0);
  const height = Math.max(minHeight, Math.ceil(tasks.length / columns) * 165 + 36, maxSavedY + 185);
  return (
    <View style={{
      width: width * zoom, height: height * zoom,
      backgroundColor: dark ? '#202725' : '#FDFEFD',
      borderRadius: 14, borderWidth: 1, borderColor: dark ? '#49625B' : '#C7DCD7',
      overflow: 'hidden',
    }}>
      {tasks.map((task, index) => {
        const col = index % columns;
        const row = Math.floor(index / columns);
        const fallbackX = 10 + col * (noteWidth + 12) + (mode === 'disperso' ? ((row + col) % 2) * 3 : 0);
        const fallbackY = 16 + row * 164 + (mode === 'disperso' ? (col % 2) * 12 : 0);
        const x = mode === 'disperso' && finite(task.nota_x) ? task.nota_x : fallbackX;
        const y = mode === 'disperso' && finite(task.nota_y) ? task.nota_y : fallbackY;
        return (
          <Sticky
            key={task.id_pendiente}
            task={task} index={index}
            x={x} y={y}
            width={noteWidth} zoom={zoom}
            maxX={width} maxY={height}
            canDrag={mode === 'disperso'}
            onOpen={() => onOpenTask(task.id_pendiente)}
            onMove={(px, py) => onMoveNote(task.id_pendiente, px, py)}
          />
        );
      })}
      {!tasks.length ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Text style={{ color: dark ? '#B6CAC3' : '#63857B', fontSize: 14 }}>Aquí aparecerán tus Post-its.</Text>
        </View>
      ) : null}
    </View>
  );
}

function TaskZones({
  tasks, mode, zoom, baseWidth, dark, onOpenTask, onMoveNote,
}: {
  tasks: Pendiente[];
  mode: FolderViewMode;
  zoom: number;
  baseWidth: number;
  dark?: boolean;
  onOpenTask: (id: string) => void;
  onMoveNote: (id: string, x: number, y: number) => void;
}) {
  const now = new Date();
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const active = tasks.filter(t => t.estado !== 'completado' && t.fecha !== today);
  const dueToday = tasks.filter(t => t.estado !== 'completado' && t.fecha === today);
  const done = tasks.filter(t => t.estado === 'completado');
  const groups = [
    { title: 'Hacer', notes: active, size: Math.max(315, baseWidth - 25), minHeight: 370 },
    { title: 'Hoy', notes: dueToday, size: 165, minHeight: 250 },
    { title: 'Hecho', notes: done, size: 165, minHeight: 250 },
  ];
  return <View style={{ flexDirection: 'row', gap: 14 * zoom, paddingBottom: 8 }}>
    {groups.map(group => (
      <View key={group.title} style={{ alignItems: 'center' }}>
        <View style={{
          borderRadius: 19, paddingHorizontal: 24 * zoom, paddingVertical: 8 * zoom,
          marginBottom: 9 * zoom, backgroundColor: dark ? '#315951' : '#DAECE6',
        }}>
          <Text style={{ color: dark ? '#D1EEE8' : TEAL, fontSize: 13 * zoom, fontWeight: '800' }}>
            {group.title} · {group.notes.length}
          </Text>
        </View>
        <BoardCanvas
          tasks={group.notes} mode={mode} zoom={zoom} baseWidth={group.size}
          minHeight={group.minHeight} dark={dark}
          onOpenTask={onOpenTask} onMoveNote={onMoveNote}
        />
      </View>
    ))}
  </View>;
}

export default function FolderPostitBoard({
  folder, folders, tasks, dark = false, onOpenFolder, onOpenTask, onMoveNote, onChangeView,
}: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const [zoom, setZoom] = useState(1);
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const viewMode: FolderViewMode = folder.vista === 'ordenado' ? 'ordenado' : 'disperso';
  const children = folders.filter(f => !f.eliminado && f.id_carpeta_padre === folder.id_carpeta);
  const own = tasks.filter(t => !t.eliminado && t.id_carpeta === folder.id_carpeta);
  const baseWidth = Math.max(315, windowWidth - 62);
  const fg = dark ? '#EBF5F1' : INK;
  const bg = dark ? '#151B19' : '#FFFFFF';
  const adjust = (value: number) => setZoom(prev => clamp(Math.round(value * 10) / 10, 0.5, 2.2));

  // Los eventos de dos dedos afectan al zoom del tablero, no a sus coordenadas.
  function touchDistance(touches: readonly { pageX: number; pageY: number }[]) {
    if (touches.length < 2) return 0;
    return Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
  }
  function pinchStart(touches: readonly { pageX: number; pageY: number }[]) {
    if (touches.length !== 2) return;
    pinchRef.current = { distance: touchDistance(touches), zoom };
  }
  function pinchMove(touches: readonly { pageX: number; pageY: number }[]) {
    if (touches.length < 2) return;
    if (!pinchRef.current) pinchStart(touches);
    if (!pinchRef.current || pinchRef.current.distance < 5) return;
    adjust(pinchRef.current.zoom * touchDistance(touches) / pinchRef.current.distance);
  }

  return (
    <View style={{ marginTop: 13 }}>
      <View style={[styles.toolbar, { backgroundColor: dark ? '#1B2B27' : '#DEECE7' }]}>
        <Text style={{ color: dark ? '#C8E6E0' : TEAL, fontWeight: '800', fontSize: 12, marginBottom: 9 }}>
          DISTRIBUCIÓN DE ESTA CARPETA
        </Text>
        <View style={styles.toolbarRow}>
          <View style={{ flexDirection: 'row', gap: 6, flexShrink: 1 }}>
            {(['disperso', 'ordenado'] as const).map(mode => (
              <Pressable
                key={mode} onPress={() => onChangeView(mode)}
                accessibilityRole="button"
                accessibilityState={{ selected: mode === viewMode }}
                style={[styles.mode, mode === viewMode && { backgroundColor: TEAL }]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: mode === viewMode ? 'white' : (dark ? '#D9EFEB' : TEAL) }}>
                  {mode === 'disperso' ? '✦ Disperso' : '▦ Ordenado'}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.zoomControls}>
            <Pressable onPress={() => adjust(zoom - 0.2)} accessibilityLabel="Alejar tablero" style={styles.zoomButton}>
              <Text style={styles.zoomText}>−</Text>
            </Pressable>
            <Pressable onPress={() => adjust(1)} accessibilityLabel="Restablecer zoom">
              <Text style={styles.zoomValue}>{Math.round(zoom * 100)}%</Text>
            </Pressable>
            <Pressable onPress={() => adjust(zoom + 0.2)} accessibilityLabel="Acercar tablero" style={styles.zoomButton}>
              <Text style={styles.zoomText}>+</Text>
            </Pressable>
          </View>
        </View>
        <Text style={{ color: dark ? '#BCD3CC' : '#52766D', fontSize: 11, marginTop: 9 }}>
          Pellizca con dos dedos para acercar o alejar. {viewMode === 'disperso' ? 'Mantén y arrastra una nota para moverla.' : 'Las notas se acomodan automáticamente.'}
        </Text>
      </View>

      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator
        style={{ backgroundColor: bg, borderRadius: 14 }}
        contentContainerStyle={{ padding: 10, minWidth: baseWidth }}
      >
        <View
          onTouchStart={e => pinchStart(e.nativeEvent.touches)}
          onTouchMove={e => pinchMove(e.nativeEvent.touches)}
          onTouchEnd={e => { if (e.nativeEvent.touches.length < 2) pinchRef.current = null; }}
          onMoveShouldSetResponderCapture={e => e.nativeEvent.touches.length >= 2}
          style={{ minWidth: baseWidth }}
        >
          {children.length ? (
            <>
              {own.length ? (
                <View style={{ marginBottom: 20 }}>
                  <Text style={[styles.sectionTitle, { color: fg }]}>🗒️ Notas de {folder.nombre}</Text>
                  <TaskZones
                    tasks={own} mode={viewMode} zoom={zoom} baseWidth={baseWidth - 20}
                    dark={dark} onOpenTask={onOpenTask} onMoveNote={onMoveNote}
                  />
                </View>
              ) : null}
              <Text style={[styles.sectionTitle, { color: fg, marginBottom: 13 }]}>SUBCARPETAS · TABLEROS SEPARADOS</Text>
              <View style={{ width: baseWidth * zoom, flexDirection: 'row', flexWrap: 'wrap', gap: 13 * zoom, paddingBottom: 16 }}>
                {children.map(child => {
                  const childNotes = tasks.filter(t => !t.eliminado && t.id_carpeta === child.id_carpeta);
                  const frameWidth = Math.max(150, (baseWidth - 20) / 2 - 8) * zoom;
                  return (
                    <Pressable
                      key={child.id_carpeta}
                      onPress={() => onOpenFolder(child.id_carpeta)}
                      accessibilityRole="button"
                      accessibilityLabel={'Entrar a subcarpeta ' + child.nombre}
                      style={[styles.groupFrame, {
                        width: frameWidth, minHeight: 215 * zoom,
                        backgroundColor: dark ? '#24302D' : '#F9FCFA',
                        borderColor: child.color || AQUA,
                        padding: 10 * zoom,
                      }]}
                    >
                      <Text numberOfLines={2} style={{ color: fg, fontSize: 13 * zoom, fontWeight: '800', marginBottom: 8 * zoom }}>
                        {child.icono} {child.nombre} ›
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                        {childNotes.slice(0, 4).map((task, index) => (
                          <SmallNote key={task.id_pendiente} task={task} index={index} zoom={zoom * 0.62} />
                        ))}
                        {childNotes.length === 0 ? (
                          <Text style={{ fontSize: 11 * zoom, color: dark ? '#BCD3CC' : '#718781' }}>Sin notas directas</Text>
                        ) : null}
                      </View>
                      <View style={{ flex: 1 }} />
                      <Text style={{ fontSize: 11 * zoom, color: dark ? '#B7D5CD' : TEAL, marginTop: 9 * zoom }}>
                        {childNotes.length} notas · Abrir tablero
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : (
            <TaskZones
              tasks={own} mode={viewMode} zoom={zoom} baseWidth={baseWidth - 20}
              dark={dark} onOpenTask={onOpenTask} onMoveNote={onMoveNote}
            />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: { padding: 12, borderRadius: 13, marginBottom: 12 },
  toolbarRow: { flexDirection: 'row', gap: 5, justifyContent: 'space-between', alignItems: 'center' },
  mode: { paddingHorizontal: 9, paddingVertical: 9, borderRadius: 9 },
  zoomControls: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 12, overflow: 'hidden' },
  zoomButton: { width: 29, height: 35, alignItems: 'center', justifyContent: 'center' },
  zoomText: { fontSize: 22, fontWeight: '700', color: TEAL },
  zoomValue: { fontSize: 11, minWidth: 38, textAlign: 'center', fontWeight: '700', color: INK },
  sectionTitle: { fontSize: 13, fontWeight: '800', marginBottom: 8 },
  groupFrame: { borderWidth: 2, borderRadius: 14, overflow: 'hidden', elevation: 1 },
  note: { flex: 1, borderRadius: 2, justifyContent: 'flex-start', elevation: 3 },
});
