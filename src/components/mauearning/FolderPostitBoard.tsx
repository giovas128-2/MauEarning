/**
 * Lienzo interactivo de MauEarning, inspirado en el comportamiento del video
 * de referencia: un solo tablero, zoom global, agrupaciones movibles y notas.
 *
 * Este archivo SOLO modifica el interior de Carpetas; Home es independiente.
 * Coordenadas lógicas: mover y escalar no alteran las posiciones persistidas.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
  onMoveFolder: (id: string, x: number, y: number) => void;
  onChangeView: (mode: FolderViewMode) => void;
  onChangeFolderView: (id: string, mode: FolderViewMode) => void;
  onDeleteFolder: (id: string) => void;
  onNewNote: () => void;
  onNewFolder: () => void;
};
const C = { teal:'#15656F', aqua:'#63BDB5', bg:'#EEF2F0', ink:'#252C29', border:'#AFC4BF' };
const COLORS = ['#B6E6DD','#F9EAA0','#F2C8DC','#BBD8F5','#DDD2F7','#F2F2E9'];
const BASE_NOTE_W = 142, BASE_NOTE_H = 145, GROUP_W = 405;
const clamp = (n:number,min:number,max:number) => Math.max(min,Math.min(n,max));
const isNum = (n:unknown):n is number => typeof n === 'number' && Number.isFinite(n);
const modeOf = (folder:Carpeta):FolderViewMode => folder.vista === 'ordenado' ? 'ordenado' : 'disperso';
const colorOf = (t:Pendiente,i:number) => t.nota_color || COLORS[i%COLORS.length];
type Touch = {pageX:number;pageY:number};

function Note({
  item, index, x, y, zoom, canMove, areaW, areaH, open, move,
}: {
  item:Pendiente; index:number; x:number; y:number; zoom:number;
  canMove:boolean; areaW:number; areaH:number; open:()=>void; move:(x:number,y:number)=>void;
}) {
  const size = item.nota_tamano === 'grande' ? 1.2 : item.nota_tamano === 'pequena' ? .76 : 1;
  const w = BASE_NOTE_W * size, h = BASE_NOTE_H * size;
  const rot = isNum(item.nota_rotacion) ? clamp(item.nota_rotacion,-30,30) : (index%3-1)*2;
  const [pos,setPos] = useState({x,y});
  const position=useRef({x,y});
  const start=useRef({x,y});
  const moved=useRef(false);
  const moveRef=useRef(move); moveRef.current=move;
  const openRef=useRef(open); openRef.current=open;
  useEffect(()=>{
    setPos({x,y});
    position.current={x,y};
  },[x,y,item.id_pendiente]);

  // Se toma el gesto desde el primer contacto. Si no hay desplazamiento,
  // se abre la nota; si se arrastra, se guarda su posición al soltar.
  // El gesto se cede al tablero cuando aparece un segundo dedo para hacer zoom.
  const drag=useMemo(()=>PanResponder.create({
    onStartShouldSetPanResponder:(event)=>event.nativeEvent.touches.length===1,
    onMoveShouldSetPanResponder:(_,gesture)=>gesture.numberActiveTouches===1,
    onPanResponderGrant:()=>{
      start.current={...position.current};
      moved.current=false;
    },
    onPanResponderMove:(_,gesture)=>{
      if(gesture.numberActiveTouches!==1 || !canMove)return;
      if(Math.abs(gesture.dx)+Math.abs(gesture.dy)<6)return;
      moved.current=true;
      const next={
        x:clamp(start.current.x+gesture.dx/zoom,8,Math.max(8,areaW-w-8)),
        y:clamp(start.current.y+gesture.dy/zoom,12,Math.max(12,areaH-h-8)),
      };
      position.current=next;
      setPos(next);
    },
    onPanResponderTerminationRequest:(_,gesture)=>gesture.numberActiveTouches>1,
    onPanResponderRelease:(_,gesture)=>{
      if(moved.current && canMove){
        moveRef.current(Math.round(position.current.x),Math.round(position.current.y));
      }else if(Math.abs(gesture.dx)+Math.abs(gesture.dy)<12){
        openRef.current();
      }
      moved.current=false;
    },
    onPanResponderTerminate:()=>{
      moved.current=false;
      position.current={...start.current};
      setPos(start.current);
    },
  }),[canMove,zoom,areaW,areaH,w,h]);

  return <View {...drag.panHandlers} accessible accessibilityRole="button"
    accessibilityLabel={(canMove?'Arrastrar o abrir ':'Abrir ')+item.titulo}
    onAccessibilityTap={()=>openRef.current()}
    style={{position:'absolute',left:pos.x*zoom,top:pos.y*zoom,
      width:w*zoom,height:h*zoom,elevation:4,transform:[{rotate:rot+'deg'}]}}>
    <View style={[styles.note,{backgroundColor:colorOf(item,index),padding:12*zoom}]}>
      <Text style={{color:'#476059',fontSize:12*zoom}}>
        {item.tipo==='alarma'?'⏰':item.tipo==='recordatorio'?'🔔':'☑'}{item.nota_favorita?' ★':''}
      </Text>
      <Text numberOfLines={4} style={{fontSize:18*zoom,lineHeight:23*zoom,color:C.ink,
        fontWeight:'700',marginTop:8*zoom}}>{item.titulo}</Text>
      <View style={{flex:1}}/>
      <Text style={{fontSize:10*zoom,color:'#536760'}}>
        {item.estado==='completado'?'✓ Hecho · ':''}{item.fecha} {item.hora}
      </Text>
    </View>
  </View>;
}

function noteDefault(i:number, areaW:number, ordered:boolean) {
  const cols=Math.max(1,Math.floor((areaW-24)/176));
  const col=i%cols,row=Math.floor(i/cols);
  const jitterX=ordered?0:((i*37)%35)-16;
  const jitterY=ordered?0:((i*19)%36)-14;
  return {x:clamp(24+col*169+jitterX,8,Math.max(8,areaW-BASE_NOTE_W-8)),
    y:clamp(32+row*180+jitterY,12,8000)};
}
function notesHeight(items:Pendiente[], areaW:number) {
  const cols=Math.max(1,Math.floor((areaW-24)/176));
  const rows=Math.ceil(items.length/cols);
  const maxY=items.reduce((acc,t)=>Math.max(acc,isNum(t.nota_y)?t.nota_y:0),0);
  return Math.max(310,rows*188+60,maxY+200);
}
function Notes({
  tasks, mode, zoom, width, height, open, move,
}: {
  tasks:Pendiente[];mode:FolderViewMode;zoom:number;width:number;height:number;
  open:(id:string)=>void;move:(id:string,x:number,y:number)=>void;
}) {
  return <View style={{position:'relative',width:width*zoom,height:height*zoom}}>
    {tasks.map((task,i)=>{
      const fallback=noteDefault(i,width,mode==='ordenado');
      const x=mode==='disperso'&&isNum(task.nota_x)?task.nota_x:fallback.x;
      const y=mode==='disperso'&&isNum(task.nota_y)?task.nota_y:fallback.y;
      return <Note key={task.id_pendiente} item={task} index={i}
        x={x} y={y} zoom={zoom} canMove={mode==='disperso'}
        areaW={width} areaH={height}
        open={()=>open(task.id_pendiente)}
        move={(px,py)=>move(task.id_pendiente,px,py)}/>;
    })}
  </View>;
}

function Corner({x,y,zoom}:{x:number;y:number;zoom:number}) {
  return <View pointerEvents="none" style={{position:'absolute',left:x*zoom-7*zoom,top:y*zoom-7*zoom,
    width:14*zoom,height:14*zoom,borderRadius:10*zoom,backgroundColor:'#899995',borderWidth:1,borderColor:'#E1EBE6'}}/>;
}
type GroupData = { f:Carpeta; notes:Pendiente[]; x:number; y:number; width:number; height:number; parent:boolean };
function Group({
  info, index, selected, zoom, dark, select, openFolder, openTask, moveNote, moveFolder, changeMode, deleteFolder,
}:{
  info:GroupData;index:number;selected:boolean;zoom:number;dark:boolean;
  select:()=>void;openFolder:()=>void;openTask:(id:string)=>void;
  moveNote:(id:string,x:number,y:number)=>void;moveFolder:(x:number,y:number)=>void;
  changeMode:()=>void;deleteFolder:()=>void;
}) {
  const { f, notes, x, y, width, height } = info;
  const [pos,setPos]=useState({x,y});
  const current=useRef({x,y});
  const start=useRef({x,y});
  const moved=useRef(false);
  const saveRef=useRef(moveFolder); saveRef.current=moveFolder;
  const selectRef=useRef(select); selectRef.current=select;
  useEffect(()=>{setPos({x,y});current.current={x,y};},[x,y,f.id_carpeta]);
  // El grupo se mueve SOLAMENTE desde su encabezado grande.
  // Antes, el contenedor completo capturaba el gesto y bloqueaba las notas.
  const drag=useMemo(()=>PanResponder.create({
    onStartShouldSetPanResponder:(event)=>event.nativeEvent.touches.length===1,
    onMoveShouldSetPanResponder:(_,gesture)=>gesture.numberActiveTouches===1,
    onPanResponderGrant:()=>{
      start.current={...current.current};
      moved.current=false;
    },
    onPanResponderMove:(_,gesture)=>{
      if(gesture.numberActiveTouches!==1)return;
      if(Math.abs(gesture.dx)+Math.abs(gesture.dy)<6)return;
      moved.current=true;
      const next={x:clamp(start.current.x+gesture.dx/zoom,12,950),
        y:clamp(start.current.y+gesture.dy/zoom,52,3700)};
      current.current=next;setPos(next);
    },
    onPanResponderTerminationRequest:(_,gesture)=>gesture.numberActiveTouches>1,
    onPanResponderRelease:(_,gesture)=>{
      if(moved.current)saveRef.current(Math.round(current.current.x),Math.round(current.current.y));
      else if(Math.abs(gesture.dx)+Math.abs(gesture.dy)<12)selectRef.current();
      moved.current=false;
    },
    onPanResponderTerminate:()=>{
      moved.current=false;current.current={...start.current};setPos(start.current);
    },
  }),[zoom]);

  const highlight=selected?C.teal:dark?'#657C74':'#B9C9C4';
  return <View style={{position:'absolute',left:pos.x*zoom,top:pos.y*zoom,
    width:width*zoom,height:height*zoom,zIndex:selected?5:1}}>
    <View {...drag.panHandlers} accessible accessibilityRole="button"
      accessibilityLabel={'Arrastrar cuadro '+f.nombre+'. Toca para seleccionar.'}
      onAccessibilityTap={()=>selectRef.current()}
      style={{position:'absolute',top:-48,left:5,minWidth:170,
        height:47,alignSelf:'flex-start',flexDirection:'row',alignItems:'center',justifyContent:'center',
        backgroundColor:selected?C.teal:dark?'#405850':'#667C76',borderRadius:25,
        paddingHorizontal:16,zIndex:15,elevation:7}}>
      <Text numberOfLines={1} style={{fontWeight:'800',fontSize:14,color:'#FFFFFF'}}>
        ⠿  {f.icono} {f.nombre}
      </Text>
    </View>
    <View style={{position:'absolute',top:0,left:0,right:0,bottom:0,
      borderWidth:selected?2:1.5,borderColor:highlight,borderRadius:4,
      backgroundColor:dark?'#1B2221':'#FDFEFE'}}>
      <Pressable onPress={select} style={{height:28*zoom,justifyContent:'center',alignItems:'flex-end',paddingRight:12*zoom}}>
        <Text style={{fontSize:12*zoom,color:dark?'#BAD7D0':'#66817A'}}>
          {notes.length} notas · {modeOf(f)==='ordenado'?'▦':'✦'}
        </Text>
      </Pressable>
      <Notes tasks={notes} mode={modeOf(f)} zoom={zoom} width={width-12} height={height-32}
        open={openTask} move={moveNote}/>
    </View>
    {selected?<><Corner x={0} y={0} zoom={zoom}/><Corner x={width} y={0} zoom={zoom}/>
      <Corner x={0} y={height} zoom={zoom}/><Corner x={width} y={height} zoom={zoom}/>
      <View style={{position:'absolute',top:7*zoom,left:7*zoom,flexDirection:'row',backgroundColor:'#233B37',
        borderRadius:10,elevation:7,zIndex:20,padding:3,gap:4}}>
        {!info.parent?<Pressable onPress={openFolder} style={{paddingHorizontal:9,paddingVertical:12}}>
          <Text style={{color:'white',fontSize:13}}>↳ Abrir</Text>
        </Pressable>:null}
        <Pressable onPress={changeMode} style={{padding:9*zoom}}>
          <Text style={{color:'white',fontSize:13}}>{modeOf(f)==='disperso'?'▦ Ordenar':'✦ Dispersar'}</Text>
        </Pressable>
        {!info.parent?<Pressable onPress={deleteFolder} style={{padding:9*zoom}}>
          <Text style={{color:'#FFC5BB',fontSize:13}}>♧</Text>
        </Pressable>:null}
      </View>
      </>:null}
  </View>;
}

export default function FolderPostitBoard({
  folder, folders, tasks, dark=false,
  onOpenFolder,onOpenTask,onMoveNote,onMoveFolder,onChangeView,onChangeFolderView,
  onDeleteFolder,onNewNote,onNewFolder,
}:Props) {
  const {width:deviceWidth,height:deviceHeight}=useWindowDimensions();
  const childFolders=folders.filter(f=>!f.eliminado && f.id_carpeta_padre===folder.id_carpeta);
  const directNotes=tasks.filter(t=>!t.eliminado && t.id_carpeta===folder.id_carpeta);
  const multiple=childFolders.length>0;
  const mode=modeOf(folder);
  const [scale,setScale]=useState(()=>clamp((deviceWidth-55)/(multiple?580:580),.58,1));
  const [selection,setSelection]=useState<string|null>(null);
  const [pinching,setPinching]=useState(false);
  const origin=useRef<{distance:number;scale:number}|null>(null);
  const xscroll=useRef<ScrollViewInstance|null>(null);
  const yscroll=useRef<ScrollViewInstance|null>(null);
  const adjust=(v:number)=>setScale(clamp(Math.round(v*100)/100,.45,2.5));
  const distance=(points:readonly Touch[])=>points.length>1?
    Math.hypot(points[0].pageX-points[1].pageX,points[0].pageY-points[1].pageY):0;
  function touchStart(points:readonly Touch[]) {
    if(points.length===2&&!origin.current){origin.current={distance:distance(points),scale};setPinching(true);}
  }
  function touchMove(points:readonly Touch[]) {
    if(points.length<2)return;
    if(!origin.current)touchStart(points);
    if(origin.current&&origin.current.distance>5)adjust(origin.current.scale*distance(points)/origin.current.distance);
  }
  function touchStop(points:readonly Touch[]) {
    if(points.length<2){origin.current=null;setPinching(false);}
  }
  // Esta captura se activa SOLO con dos dedos; un toque normal sigue abriendo una nota.
  const pan=useMemo(()=>PanResponder.create({
    onStartShouldSetPanResponder:()=>false,
    onMoveShouldSetPanResponderCapture:(_,g)=>g.numberActiveTouches>=2,
    onPanResponderGrant:e=>touchStart(e.nativeEvent.touches),
    onPanResponderMove:e=>touchMove(e.nativeEvent.touches),
    onPanResponderRelease:()=>touchStop([]),
    onPanResponderTerminate:()=>touchStop([]),
  }),[scale]);

  const groups:GroupData[] = multiple?
    [...(directNotes.length?[folder]:[]),...childFolders].map((f,i)=>{
      const groupTasks=tasks.filter(t=>!t.eliminado&&t.id_carpeta===f.id_carpeta);
      const width=GROUP_W;
      const height=Math.max(390,notesHeight(groupTasks,GROUP_W-14)+50);
      return {f,notes:groupTasks,x:isNum(f.tablero_x)?f.tablero_x:55+(i%2)*530,
        y:isNum(f.tablero_y)?f.tablero_y:120+Math.floor(i/2)*540,
        width,height,parent:f.id_carpeta===folder.id_carpeta};
    }):[];
  const baseW=multiple?Math.max(1120,...groups.map(g=>g.x+g.width+80)):900;
  const baseH=multiple?Math.max(950,...groups.map(g=>g.y+g.height+80)):
    Math.max(900,notesHeight(directNotes,850)+180);
  const fg=dark?'#EBF5F0':C.ink;
  const baseBg=dark?'#111817':'#FFFFFF';
  const canvasWidth=baseW*scale,canvasHeight=baseH*scale;
  // Ambos ScrollViews admiten desplazamiento libre; el zoom se aplica a TODO el lienzo.
  const board=<View {...pan.panHandlers} onTouchStart={e=>touchStart(e.nativeEvent.touches)}
    onTouchMove={e=>touchMove(e.nativeEvent.touches)}
    onTouchEnd={e=>touchStop(e.nativeEvent.touches)}
    style={{width:canvasWidth,height:canvasHeight,position:'relative',backgroundColor:baseBg}}>
    {multiple?groups.map((g,i)=><Group key={g.f.id_carpeta} info={g} index={i}
      selected={selection===g.f.id_carpeta} zoom={scale} dark={dark}
      select={()=>setSelection(s=>s===g.f.id_carpeta?null:g.f.id_carpeta)}
      openFolder={()=>g.parent?setSelection(null):onOpenFolder(g.f.id_carpeta)}
      openTask={onOpenTask} moveNote={onMoveNote}
      moveFolder={(x,y)=>onMoveFolder(g.f.id_carpeta,x,y)}
      changeMode={()=>g.parent?onChangeView(mode==='disperso'?'ordenado':'disperso'):
        onChangeFolderView(g.f.id_carpeta,modeOf(g.f)==='disperso'?'ordenado':'disperso')}
      deleteFolder={()=>Alert.alert('Mover a papelera', '¿Mover la subcarpeta y sus notas a la papelera?',[
        {text:'Cancelar',style:'cancel'},
        {text:'Mover',style:'destructive',onPress:()=>{if(!g.parent)onDeleteFolder(g.f.id_carpeta);}},
      ])}/>):(
      <Notes tasks={directNotes} mode={mode} zoom={scale} width={baseW}
        height={baseH} open={onOpenTask} move={onMoveNote}/>
    )}
    {!multiple&&!directNotes.length?<View style={{position:'absolute',top:110*scale,left:85*scale}}>
      <Text style={{fontSize:21*scale,color:fg}}>Tu tablero está vacío.</Text>
      <Text style={{fontSize:15*scale,color:dark?'#93B5AB':'#637B72'}}>Agrega tu primer Post-it.</Text>
    </View>:null}
  </View>;

  return <View style={{flex:1,minHeight:450,backgroundColor:baseBg}}>
    <View style={{padding:10,backgroundColor:dark?'#182D28':'#E4F0EC',borderBottomColor:dark?'#3C5650':'#C8DCD5',borderBottomWidth:1}}>
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6}}>
        <Text style={{color:dark?'#D9F5EF':C.teal,fontWeight:'800',fontSize:13}}>
          🗒️ {folder.nombre}
        </Text>
        <View style={{flexDirection:'row',gap:6}}>
          {(['disperso','ordenado'] as const).map(m=><Pressable key={m} onPress={()=>onChangeView(m)}
            style={{backgroundColor:m===mode?C.teal:dark?'#283C37':'#FAFFFD',
              borderRadius:16,paddingHorizontal:9,paddingVertical:8}}>
            <Text style={{fontSize:11,fontWeight:'700',color:m===mode?'white':dark?'#DDF3EE':C.teal}}>
              {m==='disperso'?'✦ Libre':'▦ Ordenado'}
            </Text>
          </Pressable>)}
        </View>
      </View>
      <Text style={{fontSize:11,color:dark?'#97B7AE':'#5A8177',marginTop:6}}>
        {multiple?'Arrastra desde ⠿ en el encabezado para mover una carpeta. Toca el encabezado para seleccionarla.':'Arrastra directamente una nota con un dedo; tócala sin mover para abrirla.'} Usa dos dedos para hacer zoom.
      </Text>
    </View>
    <ScrollView ref={yscroll} style={{flex:1,backgroundColor:baseBg}}
      scrollEnabled={!pinching} nestedScrollEnabled
      contentContainerStyle={{minHeight:Math.max(360,deviceHeight*.5)}}>
      <ScrollView ref={xscroll} horizontal scrollEnabled={!pinching}
        nestedScrollEnabled showsHorizontalScrollIndicator
        contentContainerStyle={{minWidth:deviceWidth-35}}>
        {board}
      </ScrollView>
    </ScrollView>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:10,
      borderTopWidth:1,borderColor:dark?'#34534B':'#DFECE7',backgroundColor:dark?'#111817':'#F5FAF8'}}>
      <View style={{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:'#BDD8D0',borderRadius:20,overflow:'hidden'}}>
        <Pressable onPress={()=>adjust(scale-.15)} accessibilityLabel="Alejar lienzo" style={styles.zoom}><Text style={[styles.zoomText,{color:fg}]}>−</Text></Pressable>
        <Pressable onPress={()=>{adjust(clamp((deviceWidth-55)/580,.58,1)); xscroll.current?.scrollTo({x:0});yscroll.current?.scrollTo({y:0});}}>
          <Text style={{color:fg,fontSize:12,fontWeight:'700',minWidth:42,textAlign:'center'}}>{Math.round(scale*100)}%</Text>
        </Pressable>
        <Pressable onPress={()=>adjust(scale+.15)} accessibilityLabel="Acercar lienzo" style={styles.zoom}><Text style={[styles.zoomText,{color:fg}]}>+</Text></Pressable>
      </View>
      <View style={{flexDirection:'row',gap:7}}>
        <Pressable onPress={onNewFolder} style={styles.blackButton}><Text style={styles.buttonText}>＋ Carpeta</Text></Pressable>
        <Pressable onPress={onNewNote} style={styles.blackButton}><Text style={styles.buttonText}>＋ Post-it</Text></Pressable>
      </View>
    </View>
  </View>;
}

const styles=StyleSheet.create({
  note:{flex:1,borderRadius:2,elevation:3,justifyContent:'flex-start'},
  zoom:{height:38,width:34,alignItems:'center',justifyContent:'center'},
  zoomText:{fontSize:22,fontWeight:'700'},
  blackButton:{backgroundColor:'#26302D',borderRadius:23,paddingHorizontal:12,paddingVertical:11},
  buttonText:{color:'#FFFFFF',fontSize:12,fontWeight:'800'},
});
