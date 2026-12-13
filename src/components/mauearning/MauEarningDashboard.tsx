import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, AppState, Image, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import { signOut } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import * as ImagePicker from 'expo-image-picker';
import * as Network from 'expo-network';
import { SafeAreaView } from 'react-native-safe-area-context';
import { auth } from '@/config/firebase';
import { guardarPerfil } from '@/services/mauearningProfile';
import { askExactAlarmPermission, clearLocalRemindersOnSignOut, testNotificationInOneMinute } from '@/services/localReminders';
import { Carpeta, Configuracion, Papelera, Pendiente } from '@/types/firestore';
import FolderPostitBoard, { type FolderViewMode } from './FolderPostitBoard';
import {
  finishTask, getReminderWarning, getSyncStatus, loadWorkspace, localDate, localTime, moveFolderToTrash,
  moveTaskToTrash, restoreTrash, saveFolder, saveSettings, saveTask, syncPending, updateTask,
  updateFolderView, updateTaskAppearance,
} from '@/services/mauearningApp';

const NightContext = React.createContext(false);
const C = { bg: '#EEF2F0', ink: '#282828', muted: '#858585', teal: '#15656F', aqua: '#63BDB5', line: '#DCE5E2', dark: '#262626', white: '#FFFFFF', red: '#B65A5B' };
type Tab = 'inicio' | 'historial' | 'mauricio' | 'carpetas' | 'config';
type ViewName = 'tabs' | 'taskForm' | 'taskEdit' | 'taskDetail' | 'folderForm' | 'folderDetail' | 'voice' | 'voiceConfirm' | 'profile' | 'voiceSettings' | 'trash';
type Workspace = Awaited<ReturnType<typeof loadWorkspace>>;
type SyncStatus = Awaited<ReturnType<typeof getSyncStatus>>;
type VoiceStep = 'task' | 'folder' | 'time';

type BrowserRecognizer = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & {isFinal?:boolean}> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
const normalizeVoice = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function parseVoiceHour(input: string): string | null {
  const t = normalizeVoice(input);
  const wordHours: Record<string, number> = {una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20,veintiuna:21,veintiuno:21,veintidos:22,veintitres:23};
  const hourWords = Object.keys(wordHours).join('|');
  const number = `(?:\\d{1,2}|${hourWords})`;
  // Buscar expresiones que sí parezcan una hora, no números sueltos del pendiente.
  const patterns = [
    new RegExp(`\\b(?:a\\s+las?\\s+|son\\s+las?\\s+)(${number})(?:\\s*[:.]\\s*(\\d{1,2})|\\s+y\\s+(media|cuarto|\\d{1,2}))?`),
    /\b(\d{1,2})[:.](\d{2})\b/,
    new RegExp(`^\\s*(${number})(?:\\s+y\\s+(media|cuarto))?\\s*(?:de\\s+la\\s+)?(?:manana|tarde|noche|am|pm)?\\s*$`),
  ];
  const m=patterns.map(p=>t.match(p)).find(Boolean);
  if (!m) return null;
  let h=/^\d+$/.test(m[1])?Number(m[1]):wordHours[m[1]];
  let minute=m[2] && /^\d+$/.test(m[2])?Number(m[2]):m[2]==='media'||m[3]==='media'?30:m[2]==='cuarto'||m[3]==='cuarto'?15:m[3]?Number(m[3]):0;
  if (/\b(tarde|noche|p\.?m\.?|pm)\b/.test(t) && h<12) h+=12;
  if (/\b(manana|madrugada|a\.?m\.?|am)\b/.test(t) && h===12) h=0;
  if (h>23 || minute>59 || h<0 || minute<0) return null;
  return `${String(h).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
}
function parseVoiceDay(input:string):string | null {
  // "de la mañana" indica AM, no el día siguiente.
  const t=normalizeVoice(input).replace(/(?:de la|por la) manana/g,'');
  if (/\bpasado manana\b/.test(t)){const d=new Date();d.setDate(d.getDate()+2);return localDate(d);}
  if (/\bmanana\b/.test(t)){const d=new Date();d.setDate(d.getDate()+1);return localDate(d);}
  if (/\bhoy\b/.test(t)) return localDate();
  const days=['domingo','lunes','martes','miercoles','jueves','viernes','sabado'];
  const found=days.findIndex(day=>new RegExp(`\\b${day}\\b`).test(t));
  if(found>=0){const d=new Date();let offset=(found-d.getDay()+7)%7;if(offset===0)offset=7;d.setDate(d.getDate()+offset);return localDate(d);}
  return null;
}


/** Extrae un recordatorio de una sola frase, sin depender de servicios de IA. */
function parseOneShotTask(input:string): { title:string; date:string|null; time:string|null } {
  const original=input.trim();
  const time=parseVoiceHour(original);
  const date=parseVoiceDay(original);
  let title=original
    .replace(/^\s*mauricio[,\s:]*\s*/i,'')
    .replace(/^\s*(?:recu[eé]rdame|recuerda|anota|apunta|av[ií]same|quiero que me recuerdes)\s*(?:que\s+)?/i,'')
    // Eliminar solo la expresión de hora, no la acción que debe recordar.
    .replace(/\b(?:a\s+las?|para\s+las?|a\s+la\s+hora\s+de)\s*(?:\d{1,2}|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecis[eé]is|diecisiete|dieciocho|diecinueve|veinte|veintiuno|veintiuna|veintid[oó]s|veintitr[eé]s)(?:\s*[:.]\s*\d{1,2}|\s+y\s+(?:media|cuarto|\d{1,2}))?(?:\s+(?:de\s+la|por\s+la)\s+(?:ma[ñn]ana|tarde|noche)|\s+(?:a\.?m\.?|p\.?m\.?))?/gi,' ')
    .replace(/\b\d{1,2}[:.]\d{2}\s*(?:a\.?m\.?|p\.?m\.?)?/gi,' ')
    .replace(/\b(?:pasado\s+ma[ñn]ana|ma[ñn]ana|hoy|el\s+(?:pr[oó]ximo\s+)?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo))\b/gi,' ')
    .replace(/^\s*(?:que\s+)?(?:debo\s+de\s+|debo\s+|tengo\s+que\s+|necesito\s+)?/i,'')
    .replace(/\s+/g,' ').replace(/^[,.;:\s]+|[,.;:\s]+$/g,'').trim();
  // Quitar un segundo conector al principio (p.ej. "que debo de hacer contratos").
  title=title.replace(/^(?:que\s+)?(?:debo\s+de\s+|debo\s+|tengo\s+que\s+|necesito\s+)?/i,'').trim();
  return {title, date, time};
}

const ICONS = ['📁','💼','🏠','⭐','🎯','📚','🔔','⚖️','🎵','💊','✈️','🎨'];
const COLORS = ['#63BDB5','#15656F','#858585','#282828','#7E9D8D','#C17F76','#8978B9','#D5A450','#648FB1'];
const NOTE_COLORS = ['#B6E6DD','#F9EAA0','#F2C8DC','#BBD8F5','#DDD2F7','#F2F2E9'];
const fmt = (date: string) => date.split('-').reverse().join('/');
const labelDate = (s: string) => s ? fmt(s) : '';

function Button({ label, onPress, secondary, disabled, small }: {label:string;onPress:()=>void;secondary?:boolean;disabled?:boolean;small?:boolean}) {
  const night = React.useContext(NightContext);
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, secondary && s.secondaryButton, small && s.smallButton, disabled && { opacity: .5 }]}>
    <Text style={[s.buttonText, secondary && { color: night ? C.aqua : C.teal }, small && { fontSize: 13 }]}>{label}</Text>
  </Pressable>;
}
function Heading({title, back, right}: {title:string;back?:()=>void;right?:React.ReactNode}) {
  const night = React.useContext(NightContext);
  return <View style={s.heading}><Pressable style={[s.back,night && {backgroundColor:'#272C2B'}]} onPress={back} disabled={!back}><Text style={[s.backText,night && {color:'#FFFFFF'}]}>{back ? '‹' : ''}</Text></Pressable><Text style={[s.headingTitle,night && {color:'#FFFFFF'}]}>{title}</Text><View style={{ minWidth: 42 }}>{right}</View></View>;
}
function Field({label,value,onChange,placeholder,multiline,keyboardType}: {label:string;value:string;onChange:(v:string)=>void;placeholder?:string;multiline?:boolean;keyboardType?:'default'|'numeric'}) {
  const night = React.useContext(NightContext);
  return <View style={{ marginBottom: 14 }}><Text style={[s.label,night && {color:'#B5C2BE'}]}>{label}</Text><TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={night?'#9DA6A2':'#9CAAA5'} multiline={multiline} keyboardType={keyboardType} style={[s.input,night && {backgroundColor:'#222625',borderColor:'#3E4542',color:'#F5F7F6'},multiline && { minHeight: 80, textAlignVertical: 'top' }]} /></View>;
}
function MiniCard({icon,label,detail,onPress,right}: {icon:string;label:string;detail?:string;onPress:()=>void;right?:string}) {
  const night = React.useContext(NightContext);
  return <Pressable onPress={onPress} style={[s.item,night && {backgroundColor:'#1B201E'}]}><Text style={s.itemEmoji}>{icon}</Text><View style={{ flex: 1 }}><Text style={[s.itemTitle,night && {color:'#F5F7F6'}]}>{label}</Text>{detail ? <Text style={[s.caption,night && {color:'#ADB9B5'}]}>{detail}</Text> : null}</View><Text style={s.chevron}>{right ?? '›'}</Text></Pressable>;
}
function BrandHeader({dark,status,onRetry}:{dark:boolean;status:SyncStatus|null;onRetry:()=>void}) {
  const count=status?.pending??0;
  const text=!status?'Comprobando…':!status.online?(count?`Sin conexión · ${count}`:'Sin conexión'):status.error?(count?`${count} sin subir`:'Sin verificar'):
    count?`${count} por subir`:status.verified?'Sincronizado':'Comprobando…';
  return <View style={[s.brandBar,dark&&{backgroundColor:'#080A09'}]}>
    <Image source={require('../../../assets/images/logoHeader.png')} style={s.brandLogo} resizeMode="contain"/>
    <Text style={[s.brandName,dark&&{color:'#F5F7F6'}]}>MauEarning</Text>
    <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel="Consultar o reintentar sincronización" style={{marginLeft:'auto',paddingHorizontal:8,paddingVertical:6,borderRadius:14,backgroundColor:dark?'#203B37':'#DCEDE9',maxWidth:132}}>
      <Text numberOfLines={1} style={{fontSize:10,fontWeight:'700',color:dark?'#B2F4E8':'#17685E',textAlign:'right'}}>{!status?.online?'◌':count?'⟳':'☁'} {text}</Text>
    </Pressable>
  </View>;
}
function SearchBox({value,onChange,placeholder}:{value:string;onChange:(v:string)=>void;placeholder:string}) {
  const dark=React.useContext(NightContext);
  return <View style={[s.searchBox,dark&&{backgroundColor:'#1B201E',borderColor:'#3C5A52'}]}>
    <Text style={{fontSize:19,color:dark?'#8CE0D5':C.teal}}>⌕</Text>
    <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#879E98" style={{color:dark?'white':C.ink,fontSize:14,flex:1,padding:0}} accessibilityLabel={placeholder}/>
    {value?<Pressable onPress={()=>onChange('')} accessibilityRole="button" accessibilityLabel="Borrar búsqueda"><Text style={{color:C.aqua,fontSize:18}}>×</Text></Pressable>:null}
  </View>;
}
function ClockFace({time}:{time:string}) {
  const [h,m]=time.split(':').map(Number);
  const valid=Number.isFinite(h)&&Number.isFinite(m);
  const hour=valid?((h%12)+m/60)*30:0;
  const minute=valid?m*6:0;
  return <View style={s.clockFace} accessibilityLabel={`Reloj ${time}`}>
    <View style={[s.clockTick,{top:9}]}/><View style={[s.clockTick,{bottom:9,top:undefined}]}/>
    <View style={[s.clockTick,{left:9,top:'50%',width:14,height:3}]}/>
    <View style={[s.clockTick,{right:9,top:'50%',width:14,height:3}]}/>
    <View style={[s.clockHandHour,{transform:[{rotate:`${hour}deg`}]}]}/>
    <View style={[s.clockHandMinute,{transform:[{rotate:`${minute}deg`}]}]}/>
    <View style={s.clockDot}/>
  </View>;
}
function formatError(e:unknown){return e instanceof Error ? e.message : 'Ocurrió un problema al guardar los cambios.';}

export default function MauEarningDashboard(){
  const [tab,setTab] = useState<Tab>('inicio');
  const [page,setPage] = useState<ViewName>('tabs');
  const [data,setData] = useState<Workspace | null>(null);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [banner,setBanner] = useState('');
  const [syncStatus,setSyncStatus] = useState<SyncStatus|null>(null);
  const [selectedFolder,setSelectedFolder] = useState<string|null>(null);
  const [folderParent,setFolderParent] = useState<string|null>(null);
  const [selectedTask,setSelectedTask] = useState<string|null>(null);
  const [taskFolder,setTaskFolder] = useState<string|null>(null);
  const [taskTitle,setTaskTitle] = useState('');
  const [taskDescription,setTaskDescription] = useState('');
  const [taskType,setTaskType] = useState<Pendiente['tipo']>('tarea');
  const [taskDate,setTaskDate] = useState(localDate());
  const [taskTime,setTaskTime] = useState(localTime());
  const [taskNoteColor,setTaskNoteColor] = useState(NOTE_COLORS[0]);
  const [taskReturnFolder,setTaskReturnFolder] = useState<string|null>(null);
  const [folderName,setFolderName] = useState('');
  const [folderIcon,setFolderIcon] = useState('📁');
  const [folderColor,setFolderColor] = useState(C.aqua);
  const [folderView,setFolderView] = useState<FolderViewMode>('disperso');
  const [historyFilter,setHistoryFilter] = useState<'todos'|'pendientes'|'hoy'|'mañana'|'completados'>('todos');
  const [historySearch,setHistorySearch] = useState('');
  const [foldersSearch,setFoldersSearch] = useState('');
  const [locationPicker,setLocationPicker] = useState(false);
  const [customIconInput,setCustomIconInput] = useState(false);
  const [talkContinuous,setTalkContinuous] = useState(false);
  const [textMode,setTextMode] = useState(false);
  const [oneShotCaptured,setOneShotCaptured] = useState(false);
  const [voiceText,setVoiceText] = useState('');
  const [voiceEditing,setVoiceEditing] = useState(false);
  const [voiceStep,setVoiceStep] = useState<VoiceStep>('task');
  const [guideVisible,setGuideVisible] = useState(false);
  const [skipGuide,setSkipGuide] = useState(false);
  const [profilePhoto,setProfilePhoto] = useState<string | null>(null);
  const [speaking,setSpeaking] = useState(false);
  const [availableVoices,setAvailableVoices] = useState<Array<{identifier:string;name:string;language:string}>>([]);
  const voiceStepRef = useRef<VoiceStep>('task');
  const lastTranscriptRef = useRef('');
  const finalResultRef = useRef(false);
  const allowAutoAdvanceRef = useRef(false);
  const speechTurnRef = useRef(0);
  const pendingFirstListenRef = useRef(false);
  const [listening,setListening] = useState(false);
  const [voiceError,setVoiceError] = useState('');
  const browserRecognizer = useRef<BrowserRecognizer | null>(null);
  const nativeRecognizer = useRef<{stop:()=>void;abort:()=>void} | null>(null);
  const voiceSubscriptions = useRef<Array<{remove:()=>void}>>([]);
  const [profileName,setProfileName] = useState('');
  const [profilePaterno,setProfilePaterno] = useState('');
  const [profileMaterno,setProfileMaterno] = useState('');
  const [profileUsername,setProfileUsername] = useState('');
  const recognitionTokenRef = useRef(0);
  const [voiceName,setVoiceName] = useState('predeterminada');
  const [voiceSpeed,setVoiceSpeed] = useState('1');
  const [voicePitch,setVoicePitch] = useState('1');
  const [folderDeleteConfirm,setFolderDeleteConfirm] = useState(false);
  const guideKey = `mauearning:voice-guide:${auth.currentUser?.uid ?? 'anon'}`;
  const photoKey = `mauearning:profile-photo:${auth.currentUser?.uid ?? 'anon'}`;
  const continuousKey = `mauearning:one-shot:${auth.currentUser?.uid ?? 'anon'}`;
  const textModeKey = `mauearning:text-mode:${auth.currentUser?.uid ?? 'anon'}`;
  useEffect(()=>{
    let mounted=true;
    void Promise.all([AsyncStorage.getItem(guideKey),AsyncStorage.getItem(photoKey),AsyncStorage.getItem(continuousKey),AsyncStorage.getItem(textModeKey)]).then(([skip,photo,continuous,typed])=>{
      if(mounted){setSkipGuide(skip==='1');setProfilePhoto(photo ?? null);setTalkContinuous(continuous==='1');setTextMode(typed==='1');}
    }).catch(()=>{});
    return ()=>{mounted=false;};
  },[guideKey,photoKey,continuousKey,textModeKey]);
  useEffect(()=>{
    void Speech.getAvailableVoicesAsync().then(voices=>setAvailableVoices(voices.map(v=>({identifier:v.identifier,name:v.name,language:v.language})))).catch(()=>{});
  },[]);

  const refresh = useCallback(async()=>{
    try { const d = await loadWorkspace();setData(d);return d; }
    catch(e){setBanner(formatError(e));return null;}
    finally {
      try {setSyncStatus(await getSyncStatus());}catch{}
      setLoading(false);
    }
  },[]);
  useEffect(()=>{void refresh();},[refresh]);
  // Reintenta al recuperar conexión o volver a primer plano. No necesita mantener Metro abierto.
  useEffect(()=>{
    let alive=true;
    const reload=()=>{if(alive)void refresh();};
    const network=Network.addNetworkStateListener(()=>reload());
    const foreground=AppState.addEventListener('change',state=>{if(state==='active')reload();});
    return ()=>{alive=false;network.remove();foreground.remove();};
  },[refresh]);
  async function retrySync(){
    try {await syncPending();await refresh();const st=await getSyncStatus();
      if(st.error)Alert.alert('Sincronización pendiente',st.error+'\n\nLos cambios siguen guardados en este teléfono.');
      else if(st.pending===0&&st.online)setBanner('Todos los cambios se han enviado a Firebase.');
    }catch(e){setBanner('Revisa tu conexión: '+formatError(e));}
  }
  const folders = data?.folders ?? [];
  const tasks = data?.tasks ?? [];
  const visibleFolders = folders.filter(f=>!f.eliminado);
  const visibleTasks = tasks.filter(t=>!t.eliminado);
  const activeTasks = visibleTasks.filter(t=>t.estado==='pendiente');
  const currentFolder = folders.find(f=>f.id_carpeta===selectedFolder);
  const currentTask = tasks.find(t=>t.id_pendiente===selectedTask);
  const settings = data?.settings;
  const night = settings?.modo_nocturno==='oscuro';
  // En modo oscuro todas las pantallas, textos y tarjetas usan fondo casi negro.
  const ui: typeof s = night ? ({
    ...s,
    root:{...s.root,backgroundColor:'#080A09'},scroll:{...s.scroll,backgroundColor:'#080A09'},
    headingTitle:{...s.headingTitle,color:'#F5F7F6'},pageTitle:{...s.pageTitle,color:'#F5F7F6'},
    panel:{...s.panel,backgroundColor:'#1B201E'},statMini:{...s.statMini,backgroundColor:'#1B201E'},
    statMiniNumber:{...s.statMiniNumber,color:'#F5F7F6'},item:{...s.item,backgroundColor:'#1B201E'},
    taskRow:{...s.taskRow,backgroundColor:'#1B201E'},taskTitle:{...s.taskTitle,color:'#F5F7F6'},
    detailTitle:{...s.detailTitle,color:'#F5F7F6'},detailRow:{...s.detailRow,color:'#F5F7F6',borderBottomColor:'#343C38'},
    mutedText:{...s.mutedText,color:'#BCC7C1'},caption:{...s.caption,color:'#B5C2BE'},
    sectionCaption:{...s.sectionCaption,color:'#B5C2BE'},
    choice:{...s.choice,backgroundColor:'#252B28'},choiceText:{...s.choiceText,color:'#F5F7F6'},
    selectedChoice:{...s.selectedChoice,backgroundColor:'#173B38',borderColor:C.aqua},
    chip:{...s.chip,backgroundColor:'#252B28'},chipActive:{...s.chipActive,backgroundColor:'#174B48'},
    chipText:{...s.chipText,color:'#E9F2EF'},folderTile:{...s.folderTile,backgroundColor:'#1B201E'},
    folderAdd:{...s.folderAdd,backgroundColor:'#151918',borderColor:'#3E4742'},
    iconOption:{...s.iconOption,backgroundColor:'#252B28'},profileTile:{...s.profileTile,backgroundColor:'#1B201E'},
    voiceSettingsHero:{...s.voiceSettingsHero,backgroundColor:'#1B201E'},separator:{...s.separator,backgroundColor:'#344039'},
    profileIcon:{...s.profileIcon,backgroundColor:'#1B201E'},settingLabel:{...s.settingLabel,color:'#F5F7F6'},
    settingRow:{...s.settingRow,borderTopColor:'#3A433E'},settingValue:{...s.settingValue,color:'#79D9CB'},
    notice:{...s.notice,backgroundColor:'#173A37'},noticeText:{...s.noticeText,color:'#A9E5DD'},
    bottomNav:{...s.bottomNav,backgroundColor:'#1B211F'},navLabel:{...s.navLabel,color:'#D2DAD7'},
    navIcon:{...s.navIcon,color:'#D2DAD7'},banner:{...s.banner,backgroundColor:'#173A37'},bannerText:{...s.bannerText,color:'#C1F3EA'},
    activityText:{...s.activityText,color:'#C4CECA'},label:{...s.label,color:'#BDC7C3'},
    chevron:{...s.chevron,color:'#AAB6B0'},emptyText:{...s.emptyText,color:'#AAB6B0'},
    homeTop:{...s.homeTop,backgroundColor:'#080A09'},suggestion:{...s.suggestion,backgroundColor:'#181D1B'},
    guideCard:{...s.guideCard,backgroundColor:'#1B201E'},guideBody:{...s.guideBody,color:'#E1EBE6'},
    guideTitle:{...s.guideTitle,color:'#F5F7F6'},guideExample:{...s.guideExample,backgroundColor:'#193C38'},
    guideExampleText:{...s.guideExampleText,color:'#AFE8DF'},
  } as typeof s) : s;
  const today=localDate();
  const tomorrow=(()=>{const d=new Date();d.setDate(d.getDate()+1);return localDate(d);})();
  const done = visibleTasks.filter(t=>t.estado==='completado');
  const trashedItems = (data?.trash ?? []).filter(entry => {
    const f=folders.find(x=>x.id_carpeta===entry.id_elemento);
    const t=tasks.find(x=>x.id_pendiente===entry.id_elemento);
    return !!(f?.eliminado || t?.eliminado);
  }).filter((entry, idx, arr)=>arr.findIndex(x=>x.id_elemento===entry.id_elemento)===idx);

  async function run(action:()=>Promise<unknown>, success:string, next?:()=>void){
    setBusy(true);setBanner('');
    try {await action();await refresh();const state=await getSyncStatus();
      const reminderWarning = getReminderWarning();
      const syncMessage = state.pending>0?`Guardado en este teléfono · ${state.pending} cambio(s) por sincronizar.`:success;
      setBanner(reminderWarning ? `${syncMessage} Aviso: ${reminderWarning}` : syncMessage);
      next?.();}
    catch(e){Alert.alert('MauEarning',formatError(e));setBanner(formatError(e));}
    finally {setBusy(false);}
  }
  const back=()=>{cancelSpeech();stopListening(true);setGuideVisible(false);if(tab==='mauricio')setTab('inicio');setPage('tabs');setFolderDeleteConfirm(false);setLocationPicker(false);};
  function openProfile(){
    setProfileName(data?.profile?.nombre??'');setProfilePaterno(data?.profile?.['apellido paterno']??'');
    setProfileMaterno(data?.profile?.['apellido materno']??'');setProfileUsername(data?.profile?.usuario??'');
    setPage('profile');
  }
  function openVoiceSettings(){setVoiceName(settings?.voz??'predeterminada');setVoiceSpeed(String(settings?.velocidad??1));setVoicePitch(String(settings?.tono??1));setPage('voiceSettings');}
  function changeLocalSetting(key:string,enabled:boolean,set:(value:boolean)=>void) {
    set(enabled);void AsyncStorage.setItem(key,enabled?'1':'0').catch(e=>setBanner('No se pudo guardar el ajuste local: '+formatError(e)));
  }
  function openTaskForm(folderId:string|null=null, initial=''){
    setTaskFolder(folderId);setTaskTitle(initial);setTaskDescription('');setTaskType('tarea');
    setTaskDate(localDate());setTaskTime(localTime());setTaskNoteColor(NOTE_COLORS[0]);setPage('taskForm');
  }
  function openFolderForm(parent:string|null=null){setFolderParent(parent);setFolderName('');setFolderIcon('📁');setFolderColor(C.aqua);setFolderView('disperso');setLocationPicker(false);setCustomIconInput(false);setPage('folderForm');}
  function openTaskEdit(task:Pendiente) {
    setSelectedTask(task.id_pendiente);
    setTaskTitle(task.titulo);setTaskDescription(task.descripcion);setTaskType(task.tipo);
    setTaskDate(task.fecha);setTaskTime(task.hora);setTaskFolder(task.id_carpeta);setTaskNoteColor(task.nota_color??NOTE_COLORS[0]);
    setPage('taskEdit');
  }
  function folderPath(id:string|null) {
    const names:string[]=[];const visited=new Set<string>();let next=id;
    while(next && !visited.has(next)){
      visited.add(next);const f=folders.find(x=>x.id_carpeta===next);
      if(!f)break;names.unshift(f.nombre);next=f.id_carpeta_padre;
    }
    return ['Mis carpetas',...names].join(' / ');
  }
  function setPeriod(period:'AM'|'PM') {
    const match=taskTime.match(/^(\d{1,2}):(\d{2})$/);
    if(!match)return;
    let hour=Number(match[1]);
    if(period==='AM'&&hour>=12)hour-=12;
    if(period==='PM'&&hour<12)hour+=12;
    setTaskTime(`${String(hour).padStart(2,'0')}:${match[2]}`);
  }
  function openFolder(id:string){setSelectedFolder(id);setFolderDeleteConfirm(false);setPage('folderDetail');}
  function openTask(id:string){setSelectedTask(id);setTaskReturnFolder(page==='folderDetail'?selectedFolder:null);setPage('taskDetail');}
  function backFromTask(){if(taskReturnFolder){openFolder(taskReturnFolder);}else{back();}}
  // Mauricio alterna: hablar -> esperar a que termine la voz -> escuchar -> siguiente paso.
  function cancelSpeech() {
    speechTurnRef.current += 1;
    setSpeaking(false);
    void Speech.stop().catch(()=>{});
  }
  function stopListening(cancel = false) {
    if(cancel) {allowAutoAdvanceRef.current = false;recognitionTokenRef.current += 1;}
    try {
      if (browserRecognizer.current) cancel ? browserRecognizer.current.abort() : browserRecognizer.current.stop();
      if (nativeRecognizer.current) cancel ? nativeRecognizer.current.abort() : nativeRecognizer.current.stop();
    } catch { /* El reconocedor podría haber terminado antes. */ }
    setListening(false);
  }
  function say(text:string, afterwards?:()=>void, preview?:{voice:string;speed:number;pitch:number}) {
    speechTurnRef.current += 1;
    const turn=speechTurnRef.current;
    setSpeaking(true);
    // Espera a que termine cualquier audio anterior antes de iniciar TTS.
    void Speech.stop().catch(()=>{}).then(()=>{
      if(turn!==speechTurnRef.current)return;
      try {
        const speed=preview?.speed ?? Number(settings?.velocidad ?? 1);
        const pitch=preview?.pitch ?? Number(settings?.tono ?? 1);
        const voice=preview?.voice ?? settings?.voz ?? 'predeterminada';
        Speech.speak(text,{
          language:'es-MX',
          ...(voice!=='predeterminada' && voice ? {voice} : {}),
          rate:Math.max(0.5,Math.min(1.6,Number.isFinite(speed)?speed:1)),
          pitch:Math.max(0.5,Math.min(1.8,Number.isFinite(pitch)?pitch:1)),
          onDone:()=>{if(speechTurnRef.current===turn){setSpeaking(false);afterwards?.();}},
          onStopped:()=>{if(speechTurnRef.current===turn)setSpeaking(false);},
          onError:()=>{if(speechTurnRef.current===turn){setSpeaking(false);afterwards?.();}},
        });
      }catch{if(turn===speechTurnRef.current){setSpeaking(false);afterwards?.();}}
    });
  }
  function askAndListen(step: VoiceStep) {
    stopListening(true);
    voiceStepRef.current=step;
    setVoiceStep(step);
    setVoiceText('');lastTranscriptRef.current='';finalResultRef.current=false;
    setVoiceError('');setVoiceEditing(false);setGuideVisible(false);
    const words=step==='folder'?'¿En qué carpeta lo quieres guardar? Puedes decir: sin carpeta.':
      '¿A qué hora quieres que te lo recuerde? También puedes decir el día.';
    say(words,()=>startListening());
  }
  function openVoice() {
    cancelSpeech();stopListening(true);
    setTab('mauricio');setPage('voice');voiceStepRef.current='task';setVoiceStep('task');setTaskNoteColor(NOTE_COLORS[0]);
    setVoiceText('');lastTranscriptRef.current='';setVoiceEditing(textMode);setVoiceError('');setBanner('');
    setOneShotCaptured(false);
    setGuideVisible(!skipGuide && !talkContinuous);
    pendingFirstListenRef.current=(skipGuide || talkContinuous) && !textMode;
  }
  // Si el usuario ocultó la guía, empieza a escuchar al abrir Mauricio sin alerta.
  useEffect(()=>{
    if(page==='voice' && pendingFirstListenRef.current && !guideVisible){
      pendingFirstListenRef.current=false;
      const handle=setTimeout(()=>startListening(),220);
      return ()=>clearTimeout(handle);
    }
  },[page,guideVisible]);
  function finishRecognition() {
    setListening(false);
    const words=lastTranscriptRef.current.trim();
    if(allowAutoAdvanceRef.current && finalResultRef.current && words){
      allowAutoAdvanceRef.current=false;
      completeVoiceStep(words,voiceStepRef.current);
    }
  }
  function startListening() {
    if(talkContinuous && voiceStepRef.current==='task')setOneShotCaptured(false);
    cancelSpeech();stopListening(true);
    setVoiceError('');lastTranscriptRef.current='';finalResultRef.current=false;
    allowAutoAdvanceRef.current=true;
    const session=++recognitionTokenRef.current;
    if (Platform.OS === 'web') {
      try {
        const browser = window as unknown as {
          SpeechRecognition?: new () => BrowserRecognizer;
          webkitSpeechRecognition?: new () => BrowserRecognizer;
        };
        const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
        if (!Constructor) {setVoiceError('Este navegador no admite dictado. Escribe tu respuesta.');return;}
        const recognition = new Constructor();
        recognition.lang='es-MX';recognition.continuous=false;recognition.interimResults=true;
        recognition.onresult=event=>{
          if(session!==recognitionTokenRef.current)return;
          const words=Array.from(event.results).map(r=>r[0]?.transcript??'').join(' ').trim();
          if(words){setVoiceText(words);lastTranscriptRef.current=words;}
          finalResultRef.current=Array.from(event.results).some(r=>r.isFinal===true);
        };
        recognition.onerror=e=>{if(session!==recognitionTokenRef.current)return;allowAutoAdvanceRef.current=false;setListening(false);setVoiceError(`No se reconoció el audio (${e.error}). Inténtalo otra vez.`);};
        recognition.onend=()=>{if(session!==recognitionTokenRef.current)return;browserRecognizer.current=null;finishRecognition();};
        browserRecognizer.current=recognition;
        recognition.start();setListening(true);
      } catch(error){allowAutoAdvanceRef.current=false;setListening(false);setVoiceError(formatError(error));}
      return;
    }
    void (async()=>{
      try {
        const speech = require('expo-speech-recognition') as typeof import('expo-speech-recognition');
        const module=speech.ExpoSpeechRecognitionModule;
        voiceSubscriptions.current.forEach(sub=>sub.remove());
        voiceSubscriptions.current=[
          module.addListener('start',()=>setListening(true)),
          module.addListener('result',e=>{
            if(session!==recognitionTokenRef.current)return;
            const phrase=e.results?.[0]?.transcript;
            if(phrase){lastTranscriptRef.current=phrase;setVoiceText(phrase);}
            if(e.isFinal) finalResultRef.current=true;
          }),
          module.addListener('end',()=>{if(session===recognitionTokenRef.current)finishRecognition();}),
          module.addListener('error',e=>{
            if(session!==recognitionTokenRef.current)return;
            allowAutoAdvanceRef.current=false;setListening(false);
            setVoiceError(`No se reconoció el audio (${e.error}). Inténtalo de nuevo o escríbelo.`);
          }),
        ];
        nativeRecognizer.current=module;
        const permission=await module.requestPermissionsAsync();
        if(!permission.granted){allowAutoAdvanceRef.current=false;setVoiceError('Permite usar el micrófono desde los ajustes de Android.');return;}
        module.start({lang:'es-MX',interimResults:true,continuous:false,maxAlternatives:1});
        setListening(true);
      }catch(e){allowAutoAdvanceRef.current=false;setListening(false);setVoiceError('No se pudo activar el micrófono nativo: '+formatError(e));}
    })();
  }
  useEffect(()=>()=>{
    speechTurnRef.current++;
    void Speech.stop().catch(()=>{});
    try {browserRecognizer.current?.abort();nativeRecognizer.current?.abort();}catch{}
    voiceSubscriptions.current.forEach(x=>x.remove());
  },[]);
  function completeVoiceStep(spoken=voiceText, step:VoiceStep=voiceStepRef.current) {
    const text=spoken.trim();
    if(step==='task' && talkContinuous){
      const parsed=parseOneShotTask(text);
      if(!parsed.title){setVoiceError('No pude identificar el pendiente. Intenta otra vez o edita el texto.');return;}
      if(!parsed.date||!parsed.time){setVoiceError('Necesito un día y una hora. Por ejemplo: «mañana a las 11 de la mañana». Puedes repetir o escribir la frase.');return;}
      stopListening(true);
      setTaskTitle(parsed.title);setTaskDescription('');setTaskType('recordatorio');
      setTaskDate(parsed.date);setTaskTime(parsed.time);setTaskFolder(null);
      setOneShotCaptured(true);setVoiceError('');setVoiceEditing(false);
      say('Anotado. Elige la carpeta donde quieres guardarlo y pulsa revisar pendiente.');
      return;
    }
    if(step==='task'){
      const title=text.replace(/^\s*mauricio[,\s:]*\s*/i,'').replace(/^\s*(recu[eé]rdame(?: que)?|recuerda(?: que)?|anota(?: que)?|tengo que|quiero que me recuerdes(?: que)?)\s*/i,'').trim();
      if(!title){setVoiceError('Dime qué necesitas recordar antes de continuar.');return;}
      setTaskTitle(title);setTaskDescription('');setTaskType('recordatorio');setTaskFolder(null);
      setTaskDate(parseVoiceDay(text)??localDate());setTaskTime(parseVoiceHour(text)??localTime());
      askAndListen('folder');return;
    }
    if(step==='folder'){
      const said=normalizeVoice(text).replace(/[.,!?]/g,'').replace(/^(guardalo|guardala|guardar|ponlo|ponla|en la carpeta|en carpeta|carpeta)\s*/,'').trim();
      if(said.includes('sin carpeta')||said.includes('ninguna carpeta')){setTaskFolder(null);askAndListen('time');return;}
      if(!said){setVoiceError('Di el nombre de una carpeta o «sin carpeta».');return;}
      const matches=visibleFolders.filter(f=>normalizeVoice(f.nombre)===said);
      if(matches.length!==1){setVoiceError('No identifiqué una carpeta única con ese nombre. Elígela en pantalla o repite su nombre.');return;}
      setTaskFolder(matches[0].id_carpeta);askAndListen('time');return;
    }
    const day=parseVoiceDay(text);if(day)setTaskDate(day);
    const hour=parseVoiceHour(text);
    if(!hour){setVoiceError('No entendí la hora. Di, por ejemplo, «mañana a las 9 de la mañana».');return;}
    setTaskTime(hour);stopListening(true);setGuideVisible(false);setPage('voiceConfirm');
    say('Perfecto, revisa tu pendiente. Si todo está correcto, presiona guardar pendiente.');
  }
  async function chooseProfilePhoto(from:'camera'|'gallery') {
    try {
      const permission=from==='camera'?await ImagePicker.requestCameraPermissionsAsync():await ImagePicker.requestMediaLibraryPermissionsAsync();
      if(!permission.granted){Alert.alert('Permiso necesario',`MauEarning necesita acceder ${from==='camera'?'a la cámara':'a tus fotos'} para elegir tu imagen.`);return;}
      const result=from==='camera'
        ?await ImagePicker.launchCameraAsync({mediaTypes:['images'],allowsEditing:true,aspect:[1,1],quality:.35,base64:true})
        :await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:true,aspect:[1,1],quality:.35,base64:true});
      if(result.canceled)return;
      const base64=result.assets[0]?.base64;
      if(!base64){Alert.alert('Imagen','No se pudo procesar la foto. Prueba otra imagen.');return;}
      if(base64.length>2_500_000){Alert.alert('Foto demasiado grande','Elige una foto más pequeña para guardarla en este dispositivo.');return;}
      const uri=`data:image/jpeg;base64,${base64}`;
      await AsyncStorage.setItem(photoKey,uri);
      setProfilePhoto(uri);setBanner('Foto guardada en este dispositivo.');
    }catch(error){Alert.alert('Foto de perfil',formatError(error));}
  }
  function openTab(next:Tab){ if(next==='mauricio'){openVoice();return;} cancelSpeech();stopListening(true);setTab(next);setPage('tabs');setBanner('');}
  function saveSettingsChange(changes:Partial<Configuracion>){void run(()=>saveSettings(changes),'Configuración guardada.');}

  if(loading){return <View style={[ui.root,ui.center]}><ActivityIndicator size="large" color={C.teal}/><Text style={ui.caption}>Cargando MauEarning...</Text></View>}

  const bottom=<View style={ui.bottomNav}>{([
    ['inicio','⌂','Inicio'],['historial','◴','Historial'],['mauricio','🎙',''],['carpetas','▱','Carpetas'],['config','⚙','Configuraciones'],
  ] as const).map(([key,icon,label])=><Pressable key={key} style={[ui.navItem,key==='mauricio'&&ui.navCenter]} onPress={()=>openTab(key)}>
    <Text style={[ui.navIcon,(tab===key||key==='mauricio')&&{color:key==='mauricio'?C.white:(night?C.aqua:C.teal)}]}>{icon}</Text>
    {label?<Text style={[ui.navLabel,tab===key&&{color:night?C.aqua:C.teal}]}>{label}</Text>:null}
    {tab===key&&key!=='mauricio'?<View style={ui.navDot}/>:null}
  </Pressable>)}</View>;
  function taskRow(item:Pendiente){
    const folder=folders.find(f=>f.id_carpeta===item.id_carpeta);
    return <Pressable key={item.id_pendiente} onPress={()=>openTask(item.id_pendiente)} style={ui.taskRow}>
      <Text style={[ui.taskCheck,item.estado==='completado'&&{color:C.aqua}]}>{item.estado==='completado'?'●':'◯'}</Text>
      <View style={{flex:1}}><Text style={[ui.taskTitle,item.estado==='completado'&&{textDecorationLine:'line-through',color:C.muted}]}>{item.titulo}</Text>
        <Text style={ui.caption}>{item.tipo==='alarma'?'⏰':item.tipo==='recordatorio'?'🔔':'☑'} {item.hora} · {fmt(item.fecha)} {folder?` · ${folder.icono} ${folder.nombre}`:''}</Text></View><Text style={ui.chevron}>›</Text>
    </Pressable>;
  }
  const content=(()=>{
    if(page==='taskForm'||page==='taskEdit'||page==='voiceConfirm') {
      const editing=page==='taskEdit';
      const name=folders.find(f=>f.id_carpeta===taskFolder);
      const timeParts=taskTime.split(':').map(Number);
      const am=Number.isFinite(timeParts[0])?timeParts[0]<12:true;
      return <View><Heading title={editing?'Editar pendiente':page==='voiceConfirm'?'Confirmar pendiente':'Nuevo pendiente'} back={editing?()=>setPage('taskDetail'):back}/>
        <View style={ui.notice}><Text style={ui.noticeText}>{editing?'Cambia la información que necesites y confirma para actualizar.':page==='voiceConfirm'?'Revisa los datos que Mauricio entendió antes de guardar en Firebase.':'Organiza tu pendiente sin perder ningún detalle.'}</Text></View>
        <View style={s.formTopRow}>
          <View style={[ui.panel,s.formIconPreview]}><Text style={{fontSize:47}}>{name?.icono??'📁'}</Text></View>
          <View style={[ui.panel,{flex:1,marginLeft:9}]}>
            <Text style={[ui.taskTitle,{marginBottom:9}]}>▱  Carpeta</Text>
            <Text style={ui.caption}>{name?.nombre??'Sin carpeta'} · Selecciona abajo</Text>
            <View style={[ui.choiceWrap,{marginTop:10,marginBottom:0}]}><Pressable onPress={()=>setTaskFolder(null)} style={[ui.chip,taskFolder===null&&ui.chipActive]}><Text style={ui.chipText}>Sin carpeta</Text></Pressable>{visibleFolders.map(f=><Pressable key={f.id_carpeta} onPress={()=>setTaskFolder(f.id_carpeta)} style={[ui.chip,taskFolder===f.id_carpeta&&ui.chipActive]}><Text style={ui.chipText}>{f.icono} {f.nombre}</Text></Pressable>)}</View>
          </View>
        </View>
        <View style={ui.panel}>
          <Text style={[ui.taskTitle,{marginBottom:9}]}>🗒️ Color del Post-it</Text>
          <Text style={ui.caption}>La nota quedará guardada con este color dentro de la carpeta.</Text>
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:11,marginTop:13}}>
            {NOTE_COLORS.map(color=><Pressable key={color} onPress={()=>setTaskNoteColor(color)}
              accessibilityRole="button" accessibilityLabel={'Elegir color '+color}
              accessibilityState={{selected:taskNoteColor===color}}
              style={{width:40,height:40,backgroundColor:color,borderRadius:4,borderWidth:taskNoteColor===color?3:1,borderColor:taskNoteColor===color?C.teal:'#CED9D5'}}/>)}
          </View>
        </View>
        <View style={ui.panel}><Field label="☑  Pendiente" value={taskTitle} onChange={setTaskTitle} multiline placeholder="¿Qué necesitas recordar?"/>
          <Field label="Descripción (opcional)" value={taskDescription} onChange={setTaskDescription} multiline placeholder="Detalles adicionales"/>
        </View>
        <View style={ui.panel}><Text style={[ui.taskTitle,{marginBottom:12}]}>◷  Hora y día</Text>
          <View style={s.timeEditorRow}>
            <ClockFace time={taskTime}/>
            <View style={{flex:1,marginLeft:11}}>
              <Field label="Hora (HH:mm)" value={taskTime} onChange={setTaskTime} keyboardType="numeric" placeholder="11:00"/>
              <View style={s.periodRow}><Pressable style={[s.periodButton,am&&s.periodActive]} onPress={()=>setPeriod('AM')}><Text style={s.periodText}>AM</Text></Pressable><Pressable style={[s.periodButton,!am&&s.periodActive]} onPress={()=>setPeriod('PM')}><Text style={s.periodText}>PM</Text></Pressable></View>
              <Text style={[ui.caption,{marginTop:7}]}>Reloj de vista previa</Text>
            </View>
          </View>
          <Field label="Día (AAAA-MM-DD)" value={taskDate} onChange={setTaskDate} placeholder="2026-12-05"/>
          <Text style={ui.label}>Tipo</Text><View style={ui.choiceRow}>{(['tarea','recordatorio','alarma'] as const).map(t=><Pressable key={t} onPress={()=>setTaskType(t)} style={[ui.choice,taskType===t&&ui.selectedChoice]}><Text style={ui.choiceText}>{t==='tarea'?'☑ Tarea':t==='recordatorio'?'🔔 Recordatorio':'⏰ Alarma'}</Text></Pressable>)}</View>
        </View>
        <View style={ui.twoCol}><View style={{flex:1}}><Button secondary label="Cancelar" onPress={editing?()=>setPage('taskDetail'):back}/></View>
        <View style={{flex:1}}><Button label={busy?'Guardando...':'Confirmar'} disabled={busy} onPress={()=>void run(async()=>{
          const changes={title:taskTitle,description:taskDescription,type:taskType,date:taskDate,time:taskTime,folderId:taskFolder,noteColor:taskNoteColor};
          if(editing){if(!currentTask)throw new Error('No se encontró el pendiente para editar.');return updateTask(currentTask,changes);}
          return saveTask(changes);
        },editing?'Pendiente actualizado.':'Pendiente guardado.',()=>editing?setPage('taskDetail'):taskFolder?openFolder(taskFolder):back())}/></View></View>
      </View>;
    }
    if(page==='taskDetail') return <View><Heading title="Post-it" back={backFromTask}/>{currentTask?<><View style={{alignItems:'center',paddingTop:18,paddingBottom:24}}>
      <View style={{backgroundColor:currentTask.nota_color??NOTE_COLORS[0],width:'88%',minHeight:currentTask.nota_tamano==='grande'?300:currentTask.nota_tamano==='pequena'?185:245,padding:22,borderRadius:2,elevation:5,
        transform:[{rotate:String(currentTask.nota_rotacion??0)+'deg'}]}}>
        <Text style={{color:'#53645F',fontSize:12}}>{currentTask.tipo==='alarma'?'⏰ Alarma':currentTask.tipo==='recordatorio'?'🔔 Recordatorio':'☑ Tarea'}{currentTask.nota_favorita?'   ★':''}</Text>
        <Text style={{color:C.ink,fontSize:24,fontWeight:'700',lineHeight:33,marginTop:19}}>{currentTask.titulo}</Text>
        {currentTask.descripcion?<Text style={{fontSize:14,color:'#465653',marginTop:14}}>{currentTask.descripcion}</Text>:null}
        <View style={{flex:1}}/>
        <Text style={{fontSize:12,color:'#53645F',marginTop:20}}>📅 {fmt(currentTask.fecha)}   ⏰ {currentTask.hora}</Text>
      </View>
    </View><View style={ui.panel}><Text style={ui.eyebrow}>{currentTask.tipo==='tarea'?'☑ TAREA':currentTask.tipo==='alarma'?'⏰ ALARMA':'🔔 RECORDATORIO'}</Text><Text style={ui.detailTitle}>{currentTask.titulo}</Text>
      {currentTask.descripcion?<Text style={ui.mutedText}>{currentTask.descripcion}</Text>:null}
      <View style={ui.separator}/><Text style={ui.detailRow}>◷  Hora                       {currentTask.hora}</Text><Text style={ui.detailRow}>▦  Fecha                      {fmt(currentTask.fecha)}</Text><Text style={ui.detailRow}>▱  Carpeta                    {folders.find(f=>f.id_carpeta===currentTask.id_carpeta)?.nombre??'Sin carpeta'}</Text><Text style={ui.detailRow}>Estado                       {currentTask.estado}</Text><Text style={ui.caption}>Creado: {new Date(currentTask.fecha_creacion).toLocaleString()}</Text></View>
      <View style={ui.panel}>
        <Text style={[ui.taskTitle,{marginBottom:11}]}>Personalizar Post-it</Text>
        <Text style={ui.label}>Color</Text>
        <View style={{flexDirection:'row',gap:8,flexWrap:'wrap',marginBottom:15}}>
          {NOTE_COLORS.map(color=><Pressable key={color} accessibilityRole="button"
            accessibilityLabel={'Cambiar color '+color}
            onPress={()=>void run(()=>updateTaskAppearance(currentTask.id_pendiente,{nota_color:color}),'Color actualizado.')}
            style={{backgroundColor:color,width:36,height:36,borderRadius:4,borderWidth:currentTask.nota_color===color?3:1,borderColor:currentTask.nota_color===color?C.teal:'#B6C7C2'}}/>)}
        </View>
        <Text style={ui.label}>Tamaño</Text>
        <View style={ui.choiceRow}>
          {(['pequena','mediana','grande'] as const).map(size=><Pressable key={size} onPress={()=>void run(()=>updateTaskAppearance(currentTask.id_pendiente,{nota_tamano:size}),'Tamaño guardado.')}
            style={[ui.choice,(currentTask.nota_tamano??'mediana')===size&&ui.selectedChoice]}>
            <Text style={ui.choiceText}>{size==='pequena'?'Pequeña':size==='mediana'?'Mediana':'Grande'}</Text>
          </Pressable>)}
        </View>
        <View style={ui.twoCol}>
          <View style={{flex:1}}><Button label="↶ Rotar" small secondary onPress={()=>void run(()=>updateTaskAppearance(currentTask.id_pendiente,{nota_rotacion:Math.max(-30,(currentTask.nota_rotacion??0)-15)}),'Nota rotada.')}/></View>
          <View style={{flex:1}}><Button label="↷ Rotar" small secondary onPress={()=>void run(()=>updateTaskAppearance(currentTask.id_pendiente,{nota_rotacion:Math.min(30,(currentTask.nota_rotacion??0)+15)}),'Nota rotada.')}/></View>
        </View>
        <Button small secondary label={currentTask.nota_favorita?'★ Quitar de favoritos':'☆ Marcar favorita'}
          onPress={()=>void run(()=>updateTaskAppearance(currentTask.id_pendiente,{nota_favorita:!currentTask.nota_favorita}),'Favoritos actualizados.')}/>
      </View>
      <Button label="✎ Editar pendiente" secondary onPress={()=>openTaskEdit(currentTask)}/>
      {currentTask.estado==='pendiente'?<Button label="Completar" disabled={busy} onPress={()=>void run(()=>finishTask(currentTask),'Pendiente completado.',backFromTask)}/>:null}
      <Button label="♧ Mover a papelera" secondary disabled={busy} onPress={()=>Alert.alert('Mover a papelera','¿Quieres eliminar este pendiente?', [{text:'Cancelar',style:'cancel'},{text:'Mover',style:'destructive',onPress:()=>void run(()=>moveTaskToTrash(currentTask),'Pendiente enviado a papelera.',backFromTask)}])}/></>:<Text>No se encontró el pendiente.</Text>}</View>;
    if(page==='folderForm') return <View>
      <Heading title={folderParent?'Agregar subcarpeta':'Agregar carpeta'} back={back}/>
      <View style={ui.panel}><Field label="Nombre de la carpeta" value={folderName} onChange={setFolderName} placeholder="Nombre de la carpeta"/></View>
      <View style={ui.panel}>
        <Text style={[ui.taskTitle,{marginBottom:12}]}>Icono de la carpeta</Text>
        <View style={s.iconGrid}>{ICONS.map(i=><Pressable key={i} onPress={()=>setFolderIcon(i)} style={[ui.iconOption,s.iconGridCell,i===folderIcon&&s.iconGridSelected]}><Text style={{fontSize:30}}>{i}</Text></Pressable>)}
          <Pressable onPress={()=>setCustomIconInput(v=>!v)} style={[ui.iconOption,s.iconGridCell]}><Text style={{fontSize:27,color:C.aqua}}>＋</Text><Text style={ui.caption}>Agregar</Text></Pressable>
        </View>
        {customIconInput?<Field label="Icono personalizado (emoji)" value={folderIcon} onChange={setFolderIcon} placeholder="🎓"/>:null}
        <Text style={[ui.label,{marginTop:12}]}>Color</Text><View style={ui.choiceWrap}>{COLORS.map(color=><Pressable key={color} onPress={()=>setFolderColor(color)} style={[ui.colorOption,{backgroundColor:color},color===folderColor&&{borderWidth:3,borderColor:night?'white':C.ink}]}/>)}</View>
        <Text style={[ui.taskTitle,{marginTop:9,marginBottom:9}]}>Presentación de los Post-its</Text>
        <View style={ui.choiceRow}>{(['disperso','ordenado'] as const).map(mode=>
          <Pressable key={mode} onPress={()=>setFolderView(mode)}
            style={[ui.choice,folderView===mode&&ui.selectedChoice]}>
            <Text style={ui.choiceText}>{mode==='disperso'?'✦ Dispersos':'▦ Ordenados'}</Text>
          </Pressable>)}</View>
        <Text style={ui.caption}>Cada carpeta guarda su distribución. Podrás cambiarla más adelante.</Text>

      </View>
      <View style={ui.panel}><Text style={[ui.taskTitle,{marginBottom:10}]}>▱  Ubicación</Text>
        <Text style={[ui.caption,{fontSize:14,marginBottom:9}]}>{folderPath(folderParent)}</Text>
        <Button label="Cambiar ubicación" secondary onPress={()=>setLocationPicker(v=>!v)}/>
        {locationPicker?<View style={[ui.choiceWrap,{marginTop:12}]}><Pressable onPress={()=>{setFolderParent(null);setLocationPicker(false);}} style={[ui.chip,folderParent===null&&ui.chipActive]}><Text style={ui.chipText}>Mis carpetas (raíz)</Text></Pressable>
          {visibleFolders.map(f=><Pressable key={f.id_carpeta} onPress={()=>{setFolderParent(f.id_carpeta);setLocationPicker(false);}} style={[ui.chip,folderParent===f.id_carpeta&&ui.chipActive]}><Text style={ui.chipText}>{f.icono} {folderPath(f.id_carpeta)}</Text></Pressable>)}</View>:null}
      </View>
      <View style={ui.twoCol}><View style={{flex:1}}><Button label="Cancelar" secondary onPress={back}/></View><View style={{flex:1}}><Button label={busy?'Guardando...':'Confirmar'} disabled={busy} onPress={()=>void run(()=>saveFolder({name:folderName,icon:folderIcon,color:folderColor,parent:folderParent,vista:folderView}),'Carpeta creada.',()=>folderParent?openFolder(folderParent):back())}/></View></View>
    </View>;
    if(page==='folderDetail') return <View>
      <Heading title="Carpetas" back={()=>currentFolder?.id_carpeta_padre?openFolder(currentFolder.id_carpeta_padre):back()}
        right={<Pressable onPress={()=>setFolderDeleteConfirm(v=>!v)}><Text style={ui.chevron}>♧</Text></Pressable>}/>
      {currentFolder?<>
        <View style={[ui.folderHeader,{backgroundColor:currentFolder.color+'33'}]}>
          <Text style={{fontSize:36}}>{currentFolder.icono}</Text>
          <View style={{flex:1}}><Text style={ui.detailTitle}>{currentFolder.nombre}</Text>
            <Text style={ui.caption}>{visibleTasks.filter(t=>t.id_carpeta===currentFolder.id_carpeta).length} pendientes · Tablero de Post-its</Text>
          </View>
        </View>
        {folderDeleteConfirm?<View style={ui.panel}>
          <Text style={ui.taskTitle}>¿Mover esta carpeta a la papelera?</Text>
          <Text style={ui.caption}>También se moverán sus subcarpetas y pendientes.</Text>
          <View style={ui.twoCol}><View style={{flex:1}}><Button small label="Mover a papelera" disabled={busy}
            onPress={()=>void run(()=>moveFolderToTrash(currentFolder,folders,tasks),'Carpeta movida a papelera.',back)}/></View>
            <View style={{flex:1}}><Button small label="Cancelar" secondary onPress={()=>setFolderDeleteConfirm(false)}/></View>
          </View>
        </View>:null}
        <View style={ui.twoCol}><View style={{flex:1}}>
          <Button small label="+ Nuevo Post-it" onPress={()=>openTaskForm(currentFolder.id_carpeta)}/>
        </View><View style={{flex:1}}>
          <Button small label="+ Subcarpeta" secondary onPress={()=>openFolderForm(currentFolder.id_carpeta)}/>
        </View></View>
        <FolderPostitBoard
          key={currentFolder.id_carpeta}
          folder={currentFolder} folders={visibleFolders} tasks={visibleTasks} dark={night}
          onOpenFolder={openFolder} onOpenTask={openTask}
          onChangeView={mode=>void run(()=>updateFolderView(currentFolder.id_carpeta,mode),'Vista de carpeta guardada.')}
          onMoveNote={(id,x,y)=>void run(()=>updateTaskAppearance(id,{nota_x:x,nota_y:y}),'Nota reubicada.')}
        />
      </>:null}
    </View>;
    if(page==='voice') {
      const prompts:Record<VoiceStep,{title:string,hint:string,example:string}>={
        task:{title:'¿Qué quieres recordar?',hint:'Di «Mauricio» y luego tu pendiente.',example:'Mauricio, recuérdame preparar la presentación el lunes'},
        folder:{title:'¿En qué carpeta?',hint:'Elige una carpeta o di «sin carpeta».',example:'En la carpeta Trabajo'},
        time:{title:'¿A qué hora te recuerdo?',hint:'Puedes incluir el día. Revisa la hora antes de guardar.',example:'Mañana a las 9 de la mañana'},
      };
      const prompt=talkContinuous?{
        title:oneShotCaptured?'Pendiente identificado':'Dime todo en una frase',
        hint:oneShotCaptured?'Selecciona una carpeta y revisa los datos antes de guardar.':'Ejemplo: «Recuérdame que mañana debo hacer contratos a las 11 de la mañana».',
        example:'Recuérdame que mañana a las 11 de la mañana debo hacer contratos',
      }:prompts[voiceStep];
      return <View style={ui.voiceScreen}>
        <Heading title="" back={back} right={<Pressable onPress={back}><Text style={[ui.chevron,{color:'white'}]}>×</Text></Pressable>}/>
        <View style={ui.voiceCenter}>
          <Pressable onPress={()=>{if(listening)stopListening();else startListening();}} style={[ui.voiceDisc,listening&&{backgroundColor:C.aqua}]} accessibilityRole="button" accessibilityLabel={listening?'Detener dictado':'Activar micrófono'}><Text style={ui.voiceM}>{listening?'🎙':'M'}</Text></Pressable>
          <Text style={[ui.voiceSubtitle,{color:C.aqua}]}>{talkContinuous?'HABLAR DE CORRIDO':`PASO ${voiceStep==='task'?'1':voiceStep==='folder'?'2':'3'} DE 3`}</Text>
          <Text style={ui.voiceTitle}>{prompt.title}</Text><Text style={ui.voiceSubtitle}>{prompt.hint}</Text>
          <Text style={ui.voiceDots}>{speaking?'◉ Mauricio hablando':listening?'● ● ● Escuchando':'• • •'}</Text>
          <View style={ui.voiceActions}>
            <Pressable onPress={()=>{if(listening){stopListening();}else{startListening();}}} style={ui.voiceAction}>
              <Text style={ui.voiceActionIcon}>{listening?'⊘':'🎙'}</Text><Text style={ui.voiceActionText}>{listening?'Detener':'Escuchar'}</Text>
            </Pressable>
            <Pressable onPress={()=>{cancelSpeech();stopListening(true);setVoiceText('');lastTranscriptRef.current='';setVoiceError('');}} style={ui.voiceAction}><Text style={ui.voiceActionIcon}>×</Text><Text style={ui.voiceActionText}>Limpiar audio</Text></Pressable>
            <Pressable onPress={()=>{cancelSpeech();stopListening(true);setVoiceEditing(true);}} style={ui.voiceAction}><Text style={ui.voiceActionIcon}>✎</Text><Text style={ui.voiceActionText}>Editar texto</Text></Pressable>
          </View>
        </View>
        {talkContinuous&&oneShotCaptured?<View style={[ui.panel,{backgroundColor:'#142522',borderWidth:1,borderColor:'#397A71',marginBottom:12}]}>
          <Text style={{fontWeight:'800',fontSize:16,color:'white',marginBottom:10}}>✓ Mauricio entendió</Text>
          <Text style={[ui.caption,{color:'#E3F1EC',fontSize:14}]}>{taskTitle}</Text>
          <Text style={[ui.caption,{color:'#AADDD5',fontSize:13,marginTop:5}]}>📅 {fmt(taskDate)}   ⏰ {taskTime}</Text>
          <Text style={[ui.label,{color:'#B0E7DE',marginTop:15}]}>¿En qué carpeta lo guardamos?</Text>
          <View style={ui.choiceWrap}>
            <Pressable onPress={()=>setTaskFolder(null)} style={[ui.voiceChip,taskFolder===null&&{backgroundColor:'#256B62'}]}><Text style={ui.voiceChipText}>Sin carpeta</Text></Pressable>
            {visibleFolders.map(f=><Pressable key={f.id_carpeta} onPress={()=>setTaskFolder(f.id_carpeta)} style={[ui.voiceChip,taskFolder===f.id_carpeta&&{backgroundColor:'#256B62'}]}><Text style={ui.voiceChipText}>{f.icono} {f.nombre}</Text></Pressable>)}
          </View>
          <Text style={[ui.label,{color:'#B0E7DE',marginTop:5}]}>Color del Post-it</Text>
          <View style={{flexDirection:'row',gap:9,flexWrap:'wrap',marginBottom:9}}>
            {NOTE_COLORS.map(color=><Pressable key={color} onPress={()=>setTaskNoteColor(color)}
              accessibilityLabel={'Color '+color}
              style={{width:34,height:34,backgroundColor:color,borderRadius:4,borderWidth:taskNoteColor===color?3:1,borderColor:taskNoteColor===color?'white':'transparent'}}/>)}
          </View>
          <Button label="Revisar y confirmar pendiente" onPress={()=>{cancelSpeech();stopListening(true);setPage('voiceConfirm');}}/>
        </View>:null}
        <View style={ui.voiceInputBox}>
          <Text style={[ui.voiceHint,{color:C.aqua}]}>{voiceEditing?'Edita la transcripción':'Escucha o escribe tu respuesta'}</Text>
          <TextInput value={voiceText} onChangeText={setVoiceText} placeholder={prompt.example} placeholderTextColor="#A0A0A0" multiline style={[ui.voiceInput,{minHeight:54}]} accessibilityLabel="Texto reconocido o mensaje de Mauricio"/>
          {voiceError?<Text style={[ui.voiceHint,{color:'#FFC4B7',marginTop:7}]}>{voiceError}</Text>:null}
          {!talkContinuous&&voiceStep==='folder'?<View style={[ui.choiceWrap,{marginTop:10}]}>
            <Pressable onPress={()=>{setTaskFolder(null);askAndListen('time');}} style={ui.voiceChip}><Text style={ui.voiceChipText}>Sin carpeta</Text></Pressable>
            {visibleFolders.map(folder=><Pressable key={folder.id_carpeta} onPress={()=>{setTaskFolder(folder.id_carpeta);askAndListen('time');}} style={ui.voiceChip}><Text style={ui.voiceChipText}>{folder.icono} {folder.nombre}</Text></Pressable>)}
          </View>:null}
          {!talkContinuous&&voiceStep==='time'?<View style={{marginTop:7}}><Text style={ui.voiceHint}>Hora manual (24 horas):</Text><TextInput value={taskTime} onChangeText={setTaskTime} placeholder="09:00" placeholderTextColor="#B6B6B6" style={ui.voiceHour} keyboardType="numbers-and-punctuation"/>
            <Pressable onPress={()=>{if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(taskTime)){setVoiceError('Usa el formato HH:mm, por ejemplo 09:00.');return;}setPage('voiceConfirm');}} style={ui.voiceSecondary}><Text style={ui.voiceChipText}>Usar hora manual y revisar</Text></Pressable></View>:null}
          <Button label={talkContinuous?'Interpretar frase':(voiceStep==='time'?'Revisar recordatorio':'Continuar')} disabled={listening||speaking} onPress={()=>completeVoiceStep()}/>
          <Text style={ui.voiceHint}>Podrás confirmar y editar el pendiente antes de guardarlo en Firebase.</Text>
        </View>
      </View>;
    }
    if(page==='profile') return <View><Heading title="Mi perfil" back={back}/>
      <View style={ui.profileIcon}>
        {profilePhoto?<Image source={{uri:profilePhoto}} style={{width:112,height:112,borderRadius:56,marginBottom:12}}/>:<Text style={{fontSize:54,color:C.aqua}}>♙</Text>}
        <Text style={ui.caption}>Foto guardada en este dispositivo</Text>
      </View>
      <View style={ui.twoCol}><View style={{flex:1}}><Button label="📷 Tomar foto" onPress={()=>void chooseProfilePhoto('camera')}/></View><View style={{flex:1}}><Button label="🖼 Galería" secondary onPress={()=>void chooseProfilePhoto('gallery')}/></View></View>
      {profilePhoto?<Button label="Quitar foto" secondary onPress={()=>void AsyncStorage.removeItem(photoKey).then(()=>setProfilePhoto(null)).catch(e=>Alert.alert('Foto',formatError(e)))}/>:null}
      <Text style={[ui.caption,{marginTop:8,marginBottom:16}]}>La foto se guarda solo en este celular. No se sube a Firebase ni se sincroniza con otros dispositivos.</Text>
      <Field label="Nombre" value={profileName} onChange={setProfileName} placeholder="Nombre"/>
      <Field label="Apellido paterno" value={profilePaterno} onChange={setProfilePaterno} placeholder="Apellido paterno"/>
      <Field label="Apellido materno" value={profileMaterno} onChange={setProfileMaterno} placeholder="Apellido materno"/>
      <Field label="Nombre de usuario" value={profileUsername} onChange={setProfileUsername} placeholder="Usuario"/>
      <Text style={[ui.caption,{marginBottom:14}]}>Correo: {data?.profile?.correo ?? auth.currentUser?.email ?? ''} (solo lectura)</Text>
      <Button label="Guardar perfil" disabled={busy} onPress={()=>void run(()=>guardarPerfil({nombre:profileName,paterno:profilePaterno,materno:profileMaterno,usuario:profileUsername}),'Perfil actualizado.',back)}/>
      <Button label="Cancelar" secondary onPress={back}/></View>;
    if(page==='voiceSettings') return <View><Heading title="Voz de Mauricio" back={back}/><View style={ui.voiceSettingsHero}><Text style={{fontSize:40}}>◉</Text><Text style={ui.voiceTitle}>Una voz a tu gusto</Text><Text style={ui.voiceSubtitle}>Elige cómo quieres escuchar a Mauricio.</Text></View>
      <Field label="Voz del asistente" value={voiceName} onChange={setVoiceName} placeholder="predeterminada"/><Field label="Velocidad (ej. 1)" value={voiceSpeed} onChange={setVoiceSpeed} keyboardType="numeric"/><Field label="Tono (ej. 1)" value={voicePitch} onChange={setVoicePitch} keyboardType="numeric"/>
      <Text style={ui.label}>Voces en español disponibles</Text><View style={ui.choiceWrap}>
        <Pressable onPress={()=>setVoiceName('predeterminada')} style={ui.chip}><Text style={ui.chipText}>Predeterminada</Text></Pressable>
        {availableVoices.filter(v=>v.language.toLowerCase().startsWith('es')).slice(0,5).map(v=><Pressable key={v.identifier} onPress={()=>setVoiceName(v.identifier)} style={ui.chip}><Text style={ui.chipText}>{v.name}</Text></Pressable>)}
      </View>
      <Button label="🔊 Escuchar prueba" secondary onPress={()=>say('Hola, soy Mauricio, tu asistente personal de MauEarning.',undefined,{voice:voiceName,speed:Number(voiceSpeed),pitch:Number(voicePitch)})}/>
      <Button label="Guardar voz" disabled={busy} onPress={()=>void run(async()=>{const speed=Number(voiceSpeed),pitch=Number(voicePitch);if(!Number.isFinite(speed)||speed<0.5||speed>1.6||!Number.isFinite(pitch)||pitch<0.5||pitch>1.8)throw new Error('Usa velocidad entre 0.5 y 1.6, y tono entre 0.5 y 1.8.');await saveSettings({voz:voiceName.trim()||'predeterminada',velocidad:speed,tono:pitch});},'Voz guardada.',back)}/><Text style={ui.caption}>Mauricio usará una voz disponible en tu dispositivo. Si una voz no está instalada, selecciona la predeterminada.</Text></View>;
    if(page==='trash') return <View><Heading title="Papelera" back={back}/><Text style={ui.mutedText}>Aquí están tus elementos eliminados. Recupéralos con sus datos y su ubicación original.</Text>
      {trashedItems.length?trashedItems.map(entry=>{const f=folders.find(x=>x.id_carpeta===entry.id_elemento),t=tasks.find(x=>x.id_pendiente===entry.id_elemento);return <View key={entry.id_papelera} style={ui.panel}><Text style={ui.taskTitle}>{f?.icono??'☑'} {f?.nombre??t?.titulo??'Elemento'}</Text><Text style={ui.caption}>{entry.tipo_elemento} · {entry.fecha_eliminacion.slice(0,10)}</Text><Button small label="↶ Recuperar" disabled={busy} secondary onPress={()=>void run(()=>restoreTrash(entry,folders,tasks),'Elemento recuperado.')}/></View>;}):<View style={ui.empty}><Text style={ui.emptyIcon}>♧</Text><Text style={ui.taskTitle}>Tu papelera está vacía</Text><Text style={ui.caption}>Las carpetas, tareas y recordatorios eliminados aparecerán aquí.</Text></View>}</View>;
    if(tab==='inicio') return <View style={ui.homeTop}><View style={ui.homeIntro}><View><Text style={ui.homeGreeting}>Buenas {new Date().getHours()<12?'mañanas':new Date().getHours()<19?'tardes':'noches'}</Text><Text style={ui.homeTitle}>Tu día</Text></View><Text style={ui.counter}>{activeTasks.length} pendientes</Text></View>
      <Pressable onPress={openVoice} style={ui.micOuter}><View style={ui.micInner}><Text style={{fontSize:49,color:'white'}}>🎙</Text></View></Pressable><Text style={ui.homeCenterTitle}>Di "Mauricio"</Text><Text style={ui.homeCenterText}>Tu asistente escucha tus recordatorios,{ '\n' } pendientes y alarmas</Text>
      <Pressable style={ui.suggestion} onPress={()=>{openVoice();setGuideVisible(false);setVoiceText('Mauricio, recuérdame que el lunes hay presentación');}}><Text style={ui.suggestionText}>“Mauricio, recuérdame que el lunes hay presentación”</Text></Pressable><Pressable style={ui.suggestion} onPress={()=>{openVoice();setGuideVisible(false);setVoiceText('Mauricio, recuerda pagar la factura hoy');}}><Text style={ui.suggestionText}>“Mauricio, recuerda pagar la factura hoy”</Text></Pressable>
      <Button secondary label="＋  Crear pendiente manualmente" onPress={()=>openTaskForm()}/>
      <Text style={[ui.sectionCaption,{color:'#9DA7A3'}]}>HOY · {activeTasks.filter(t=>t.fecha===today).length}</Text>{activeTasks.filter(t=>t.fecha===today).slice(0,5).map(taskRow)}
      {!activeTasks.some(t=>t.fecha===today)?<Text style={[ui.homeCenterText,{paddingBottom:20}]}>No tienes pendientes para hoy.</Text>:null}</View>;
    if(tab==='historial'){
      const filtered=visibleTasks.filter(t=>(historyFilter==='todos'||(historyFilter==='pendientes'&&t.estado==='pendiente')||(historyFilter==='completados'&&t.estado==='completado')||(historyFilter==='hoy'&&t.fecha===today)||(historyFilter==='mañana'&&t.fecha===tomorrow))&&
        (!historySearch.trim()||normalizeVoice([t.titulo,t.descripcion,folders.find(f=>f.id_carpeta===t.id_carpeta)?.nombre??''].join(' ')).includes(normalizeVoice(historySearch))));
      return <View><Text style={ui.eyebrow}>CADA PASO CUENTA</Text><Text style={ui.pageTitle}>Tu historial</Text><Text style={ui.mutedText}>Lo que viene y todo lo que ya lograste.</Text><View style={ui.statHero}><Text style={ui.captionLight}>Pendientes por realizar</Text><Text style={ui.statNumber}>{activeTasks.length}</Text><Text style={ui.captionLight}>Un pendiente a la vez, a tu ritmo.</Text></View><View style={ui.twoCol}><View style={ui.statMini}><Text style={ui.caption}>▦ Para hoy</Text><Text style={ui.statMiniNumber}>{activeTasks.filter(t=>t.fecha===today).length}</Text><Text style={ui.caption}>pendientes</Text></View><View style={ui.statMini}><Text style={ui.caption}>▦ Para mañana</Text><Text style={ui.statMiniNumber}>{activeTasks.filter(t=>t.fecha===tomorrow).length}</Text><Text style={ui.caption}>pendientes</Text></View></View>
      <Text style={[ui.taskTitle,{marginTop:20}]}>Tu actividad</Text><SearchBox value={historySearch} onChange={setHistorySearch} placeholder="Buscar pendientes e historial..."/><View style={ui.choiceWrap}>{(['todos','pendientes','hoy','mañana','completados'] as const).map(f=><Pressable key={f} style={[ui.chip,historyFilter===f&&ui.chipActive]} onPress={()=>setHistoryFilter(f)}><Text style={ui.chipText}>{f.charAt(0).toUpperCase()+f.slice(1)}</Text></Pressable>)}</View>
            <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:12,marginTop:5}}>
        {filtered.map((item,index)=><Pressable key={item.id_pendiente} onPress={()=>openTask(item.id_pendiente)}
          accessibilityRole="button" accessibilityLabel={'Abrir Post-it '+item.titulo}
          style={{width:'47%',minHeight:142,backgroundColor:item.nota_color??NOTE_COLORS[index%NOTE_COLORS.length],
            padding:12,borderRadius:3,elevation:2,marginBottom:4}}>
          <Text style={{fontSize:11,color:'#475D57'}}>{item.tipo==='alarma'?'⏰':item.tipo==='recordatorio'?'🔔':'☑'} {item.nota_favorita?'★':''}</Text>
          <Text numberOfLines={4} style={{fontSize:15,fontWeight:'700',color:C.ink,marginTop:12,flex:1}}>{item.titulo}</Text>
          <Text style={{fontSize:10,color:'#52625C',marginTop:9}}>{fmt(item.fecha)} · {item.hora}</Text>
          {item.estado==='completado'?<Text style={{fontSize:10,color:C.teal,fontWeight:'700'}}>✓ Hecho</Text>:null}
        </Pressable>)}
      </View>{filtered.length===0?<Text style={ui.emptyText}>No hay actividades en este filtro.</Text>:null}
      <Text style={ui.sectionCaption}>REGISTRO DE ACCIONES</Text>{(data?.history??[]).filter(h=>!historySearch.trim()||normalizeVoice([h.titulo_referencia??'',h.accion,h.fecha].join(' ')).includes(normalizeVoice(historySearch))).slice().reverse().slice(0,8).map(h=><Text key={h.id_historial} style={ui.activityText}>• {h.titulo_referencia??'Pendiente'} · {h.accion} · {fmt(h.fecha)}</Text>)}</View>;
    }
    if(tab==='carpetas') return <View><Heading title="Carpetas" right={<Pressable style={ui.addCircle} onPress={()=>openFolderForm()}><Text style={{color:'white',fontSize:23}}>+</Text></Pressable>}/><SearchBox value={foldersSearch} onChange={setFoldersSearch} placeholder="Buscar carpetas..."/><View style={ui.folderGrid}>{visibleFolders.filter(f=>(foldersSearch.trim()?true:!f.id_carpeta_padre) && normalizeVoice(f.nombre).includes(normalizeVoice(foldersSearch))).map(f=><Pressable key={f.id_carpeta} style={ui.folderTile} onPress={()=>openFolder(f.id_carpeta)}><Text style={ui.folderTileIcon}>{f.icono}</Text><Text style={ui.taskTitle}>{f.nombre}</Text><Text style={ui.caption}>{visibleTasks.filter(t=>t.id_carpeta===f.id_carpeta).length} pendientes</Text><View style={[ui.folderBar,{backgroundColor:f.color}]}/></Pressable>)}<Pressable onPress={()=>openFolderForm()} style={[ui.folderTile,ui.folderAdd]}><Text style={ui.folderAddIcon}>＋</Text><Text style={ui.caption}>Nueva carpeta</Text></Pressable></View></View>;
    if(tab==='config') return <View>
      <Text style={[ui.pageTitle,{textAlign:'center',marginBottom:18}]}>Configuración</Text>
      <View style={s.settingsMosaic}>
        <Pressable style={[ui.panel,s.profileMosaic]} onPress={openProfile}>
          {profilePhoto?<Image source={{uri:profilePhoto}} style={s.profileMosaicAvatar}/>:<View style={[s.profileMosaicAvatar,s.profilePlaceholder]}><Text style={{fontSize:34,color:C.aqua}}>♙</Text></View>}
          <Text style={[ui.taskTitle,{textAlign:'center',marginTop:9}]} numberOfLines={1}>{data?.profile?.nombre??'Mi perfil'}</Text>
          <Text style={[ui.caption,{textAlign:'center'}]} numberOfLines={1}>{data?.profile?.['apellido paterno']??'Configura tu perfil'}</Text>
          <View style={s.tileAction}><Text style={s.tileActionText}>✎ Editar</Text></View>
        </Pressable>
        <View style={{flex:1,gap:10}}>
          <Pressable onPress={openVoiceSettings} style={[ui.panel,s.sideMosaic]}>
            <Text style={s.mosaicEmoji}>🎙</Text>
            <Text style={[ui.taskTitle,{textAlign:'center',marginTop:4}]}>Mauricio</Text>
            <Text style={ui.caption}>Editar voz</Text>
            <Text style={s.mosaicLink}>Editar ›</Text>
          </Pressable>
          <Pressable onPress={()=>setPage('trash')} style={[ui.panel,s.sideMosaic]}>
            <Text style={s.mosaicEmoji}>♧</Text>
            <Text style={[ui.taskTitle,{textAlign:'center',marginTop:4}]}>Papelera</Text>
            <Text style={ui.caption}>{trashedItems.length} elementos</Text>
            <Text style={s.mosaicLink}>Ver ›</Text>
          </Pressable>
        </View>
      </View>
      <View style={ui.panel}>
        <View style={ui.settingRow}><Text style={ui.settingLabel}>🌙  Fondo oscuro</Text>
          <Switch value={night} onValueChange={v=>saveSettingsChange({modo_nocturno:v?'oscuro':'claro'})} trackColor={{false:'#63726F',true:C.teal}} thumbColor="white"/>
        </View>
        <View style={ui.settingRow}><Text style={ui.settingLabel}>⌨  Modo texto</Text>
          <Switch value={textMode} onValueChange={v=>changeLocalSetting(textModeKey,v,setTextMode)} trackColor={{false:'#63726F',true:C.teal}} thumbColor="white"/>
        </View>
        <MiniCard icon="🔊" label="Cambiar voz" detail="Elige la voz, velocidad y tono de Mauricio" onPress={openVoiceSettings}/>
        <Pressable onPress={()=>Alert.alert('Eliminar todo','La eliminación irreversible de todos tus datos todavía no está habilitada. Puedes revisar o recuperar elementos desde Papelera.')} style={ui.settingRow}><Text style={ui.settingLabel}>♧  Eliminar todo</Text><Text style={ui.settingValue}>›</Text></Pressable>
      </View>
      <Text style={ui.sectionCaption}>FUNCIONES DE MAURICIO</Text>
      <View style={ui.panel}>
        <View style={ui.settingRow}>
          <View style={{flex:1,paddingRight:12}}><Text style={ui.settingLabel}>🎙  Hablar de corrido</Text>
            <Text style={ui.caption}>Di el pendiente, día y hora de una vez. Después elige una carpeta.</Text></View>
          <Switch value={talkContinuous} onValueChange={v=>changeLocalSetting(continuousKey,v,setTalkContinuous)} trackColor={{false:'#63726F',true:C.teal}} thumbColor="white"/>
        </View>
        <View style={ui.settingRow}><Text style={ui.settingLabel}>♧  Notificaciones</Text>
          <Switch value={settings?.notificaciones_activadas??true} onValueChange={v=>saveSettingsChange({notificaciones_activadas:v})} trackColor={{false:'#63726F',true:C.teal}} thumbColor="white"/>
        </View>
        <View style={ui.settingRow}><Text style={ui.settingLabel}>💬  Mostrar guía de Mauricio</Text>
          <Switch value={!skipGuide} onValueChange={v=>{setSkipGuide(!v);void AsyncStorage.setItem(guideKey,v?'0':'1').catch(()=>{});}} trackColor={{false:'#63726F',true:C.teal}} thumbColor="white"/>
        </View>
        <View style={ui.settingRow}><Text style={ui.settingLabel}>🎙  Palabra de activación</Text><Text style={ui.settingValue}>Mauricio</Text></View>
        <View style={ui.settingRow}><Text style={ui.settingLabel}>▥  Vibración</Text>
          <Switch value={settings?.vibracion??true} onValueChange={v=>saveSettingsChange({vibracion:v})} trackColor={{false:'#63726F',true:C.teal}} thumbColor="white"/>
        </View>
      </View>
      <Text style={ui.sectionCaption}>AVISOS Y ALARMAS DEL CELULAR</Text>
      <View style={ui.panel}>
        <Text style={ui.caption}>Se programan en Android y funcionan sin internet. El usuario debe permitir las notificaciones.</Text>
        <Button label="🔔 Probar notificación en 1 minuto" secondary onPress={()=>void (async()=>{
          try {
            const owner=auth.currentUser?.uid;
            if(!owner)throw new Error('Inicia sesión primero.');
            await testNotificationInOneMinute(owner);
            Alert.alert('Prueba programada','Bloquea el celular: recibirás una notificación de MauEarning en aproximadamente un minuto, incluso sin internet.');
          }catch(error){Alert.alert('Notificaciones',formatError(error));}
        })()}/>
        {Platform.OS==='android'?<Button label="⏰ Permitir alarmas puntuales" secondary onPress={()=>void (async()=>{
          try {
            const granted=await askExactAlarmPermission();
            if (granted) {
              await refresh();
              Alert.alert('Alarmas exactas','Android tiene habilitado el permiso de alarmas puntuales.');
            } else {
              Alert.alert('Alarmas exactas','Android no otorgó el permiso. Revisa Ajustes → Apps → Acceso especial → Alarmas y recordatorios. Los avisos normales pueden llegar unos minutos tarde.');
            }
          }catch(error){Alert.alert('Permisos de alarma',formatError(error));}
        })()}/>:null}
      </View>
      <Button label="🎙 Probar Mauricio" onPress={openVoice}/>
      <Button secondary label="Cerrar sesión" onPress={()=>void (async()=>{
        const owner=auth.currentUser?.uid;
        if(owner){try{await clearLocalRemindersOnSignOut(owner);}catch(error){console.warn('No se pudieron retirar los avisos al cerrar sesión',error);}}
        await signOut(auth);
      })()}/>
      <Text style={[ui.caption,{textAlign:'center',marginTop:18}]}>MauEarning · Hecho con ♥</Text>
    </View>;
    return null;
  })();

  const dark=night||page==='voice'||(page==='tabs'&&tab==='inicio');
  return <NightContext.Provider value={night}><SafeAreaView edges={['top','bottom']} style={[ui.root,dark&&{backgroundColor:night?'#080A09':C.dark}]}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
      <StatusBar barStyle={dark?'light-content':'dark-content'}/>
      <BrandHeader dark={dark} status={syncStatus} onRetry={()=>void retrySync()}/>
      <ScrollView style={{flex:1}} contentContainerStyle={[ui.scroll,dark&&{backgroundColor:night?'#080A09':C.dark},page==='voice'&&{flexGrow:1}]} keyboardShouldPersistTaps="handled">
        {syncStatus && !syncStatus.online && !syncStatus.hasCachedData ? <View style={ui.notice}>
          <Text style={ui.noticeText}>Para cargar tus carpetas y pendientes por primera vez, inicia sesión y abre MauEarning con internet. Después podrás trabajar sin conexión.</Text>
        </View> : null}
        {banner?<Pressable onPress={()=>setBanner('')} style={[ui.banner,dark&&{backgroundColor:'#335253'}]}><Text style={[ui.bannerText,dark&&{color:'white'}]}>{banner}  ×</Text></Pressable>:null}
        {content}
      </ScrollView>
      {page==='tabs'?bottom:null}
      <Modal visible={guideVisible && page==='voice'} transparent animationType="fade" onRequestClose={()=>setGuideVisible(false)}>
        <View style={ui.guideOverlay}><View style={ui.guideCard}>
          <Text style={ui.guideEyebrow}>MAURICIO · PASO {voiceStep==='task'?'1':voiceStep==='folder'?'2':'3'} DE 3</Text>
          <Text style={ui.guideTitle}>{voiceStep==='task'?'¿Qué quieres recordar?':voiceStep==='folder'?'¿Dónde lo guardamos?':'¿A qué hora te recuerdo?'}</Text>
          <Text style={ui.guideBody}>{voiceStep==='task'?'Primero dime el pendiente que quieres anotar. Puedes empezar con «Mauricio, recuérdame...».':voiceStep==='folder'?'Ahora di el nombre de la carpeta donde quieres guardarlo, por ejemplo «Trabajo», o di «Sin carpeta».':'Por último, dime cuándo quieres que te recordemos el pendiente, por ejemplo «mañana a las 9 de la mañana». Después podrás comprobarlo.'}</Text>
          <View style={ui.guideExample}><Text style={ui.guideExampleText}>{voiceStep==='task'?'“Mauricio, recuérdame estudiar matemáticas”':voiceStep==='folder'?'“En la carpeta Escuela”':'“Mañana a las nueve de la mañana”'}</Text></View>
          <Pressable accessibilityRole="checkbox" accessibilityState={{checked:skipGuide}} onPress={()=>{const value=!skipGuide;setSkipGuide(value);void AsyncStorage.setItem(guideKey,value?'1':'0').catch(()=>{});if(value){setGuideVisible(false);startListening();}}} style={{flexDirection:'row',alignItems:'center',gap:10,marginBottom:13,paddingVertical:8}}><Text style={{fontSize:23,color:C.teal}}>{skipGuide?'☑':'□'}</Text><Text style={{color:night?'white':C.ink,fontWeight:'700'}}>No recordar nuevamente</Text></Pressable>
          <Button label="🎙  Empezar a hablar" onPress={()=>{setGuideVisible(false);startListening();}}/>
          <Button label="Prefiero escribir" secondary onPress={()=>{setGuideVisible(false);setVoiceEditing(true);}}/>
        </View></View>
      </Modal>
    </KeyboardAvoidingView>
  </SafeAreaView></NightContext.Provider>;
}

const s=StyleSheet.create({
  root:{flex:1,backgroundColor:C.bg},center:{justifyContent:'center',alignItems:'center'},scroll:{paddingHorizontal:17,paddingTop:18,paddingBottom:35},
  banner:{backgroundColor:'#D8F0EC',borderRadius:9,padding:12,marginBottom:8},bannerText:{color:C.teal,fontSize:12},
  heading:{height:54,flexDirection:'row',alignItems:'center',marginBottom:10,gap:10},back:{width:33,height:33,backgroundColor:'white',borderRadius:20,justifyContent:'center',alignItems:'center'},backText:{fontSize:26,color:C.ink},headingTitle:{fontSize:20,fontWeight:'700',color:C.ink,flex:1},
  label:{fontSize:13,color:C.muted,marginBottom:7,fontWeight:'600'},input:{backgroundColor:C.white,borderRadius:11,paddingHorizontal:15,paddingVertical:12,fontSize:15,color:C.ink,borderWidth:1,borderColor:'#E4ECE8'},
  button:{minHeight:43,backgroundColor:C.teal,borderRadius:10,alignItems:'center',justifyContent:'center',paddingHorizontal:12,marginTop:9,marginBottom:6},secondaryButton:{backgroundColor:'transparent',borderWidth:1,borderColor:C.teal},smallButton:{minHeight:34},buttonText:{fontSize:15,color:'white',fontWeight:'700'},
  notice:{backgroundColor:'#D4E6E3',padding:12,borderRadius:11,marginBottom:14},noticeText:{fontSize:12,color:C.teal,lineHeight:18},
  choiceRow:{flexDirection:'row',gap:8,marginBottom:12},choice:{flex:1,backgroundColor:'white',padding:12,borderRadius:10,alignItems:'center',borderWidth:1,borderColor:'transparent'},selectedChoice:{borderColor:C.teal,backgroundColor:'#DCEDEB'},choiceText:{fontSize:11,color:C.ink},
  twoCol:{flexDirection:'row',gap:9,alignItems:'stretch'},choiceWrap:{flexDirection:'row',gap:7,flexWrap:'wrap',marginBottom:16},chip:{paddingHorizontal:12,paddingVertical:9,backgroundColor:'white',borderRadius:18},chipActive:{backgroundColor:'#B6D9D5',borderWidth:1,borderColor:C.teal},chipText:{color:C.ink,fontSize:12},
  item:{backgroundColor:'white',borderRadius:12,padding:11,marginBottom:8,flexDirection:'row',alignItems:'center',gap:12},itemEmoji:{fontSize:23,width:33,textAlign:'center'},itemTitle:{fontSize:14,fontWeight:'700',color:C.ink},chevron:{fontSize:23,color:C.muted},caption:{fontSize:11,color:C.muted,lineHeight:18},
  taskRow:{backgroundColor:'white',borderRadius:13,padding:13,flexDirection:'row',alignItems:'center',gap:11,marginBottom:7},taskCheck:{fontSize:22,color:C.muted},taskTitle:{fontSize:14,color:C.ink,fontWeight:'700'},sectionCaption:{fontSize:11,fontWeight:'700',letterSpacing:1.1,color:C.muted,marginTop:18,marginBottom:10},
  panel:{backgroundColor:'white',padding:14,borderRadius:15,marginBottom:11},eyebrow:{color:C.teal,letterSpacing:2,fontSize:11,fontWeight:'700'},detailTitle:{fontSize:22,color:C.ink,fontWeight:'800',marginVertical:8},mutedText:{fontSize:13,lineHeight:20,color:C.muted,marginBottom:12},separator:{height:1,backgroundColor:C.line,marginVertical:13},detailRow:{fontSize:13,color:C.ink,paddingVertical:9,borderBottomWidth:1,borderBottomColor:'#F0F3F1'},
  folderPreview:{height:105,alignItems:'center',justifyContent:'center'},iconOption:{width:43,height:43,backgroundColor:'white',borderRadius:9,justifyContent:'center',alignItems:'center'},colorOption:{width:31,height:31,borderRadius:20,marginRight:5},folderHeader:{flexDirection:'row',alignItems:'center',gap:12,padding:16,borderRadius:12,marginBottom:14},empty:{paddingVertical:68,justifyContent:'center',alignItems:'center',gap:7},emptyIcon:{fontSize:39},emptyText:{fontSize:13,color:C.muted,textAlign:'center',padding:20},
  bottomNav:{height:76,marginHorizontal:12,marginBottom:9,marginTop:6,backgroundColor:'white',borderRadius:23,flexDirection:'row',justifyContent:'space-around',alignItems:'center',paddingHorizontal:5,elevation:5},navItem:{flex:1,justifyContent:'center',alignItems:'center',minHeight:62,paddingVertical:4},navCenter:{backgroundColor:C.teal,height:60,width:60,maxWidth:60,flex:1,borderRadius:30,marginTop:-12,elevation:4},navIcon:{fontSize:22,color:C.muted},navLabel:{fontSize:11,color:C.muted,marginTop:5,textAlign:'center'},navDot:{width:4,height:4,backgroundColor:C.aqua,borderRadius:4,marginTop:4},
  homeTop:{backgroundColor:C.dark,paddingTop:5},homeIntro:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:5},homeGreeting:{fontSize:12,color:C.muted},homeTitle:{color:'white',fontSize:23,fontWeight:'800'},counter:{color:C.aqua,backgroundColor:'#345653',borderRadius:22,paddingHorizontal:14,paddingVertical:8,fontSize:11},
  micOuter:{height:202,width:202,backgroundColor:'#26403F',borderRadius:110,alignSelf:'center',marginTop:26,marginBottom:5,justifyContent:'center',alignItems:'center',borderWidth:15,borderColor:'#293C3A'},micInner:{height:120,width:120,borderRadius:70,backgroundColor:C.teal,alignItems:'center',justifyContent:'center'},homeCenterTitle:{color:'white',fontSize:27,fontWeight:'800',textAlign:'center',marginTop:8},homeCenterText:{fontSize:13,color:C.muted,textAlign:'center',lineHeight:18,marginVertical:11},suggestion:{backgroundColor:'#333333',borderWidth:1,borderColor:'#414141',borderRadius:13,padding:14,marginBottom:8},suggestionText:{color:'#999',fontSize:12},
  guideOverlay:{flex:1,backgroundColor:'rgba(0,0,0,0.72)',justifyContent:'center',padding:26},
  guideCard:{backgroundColor:C.bg,borderRadius:20,padding:22},
  guideEyebrow:{fontSize:11,color:C.teal,fontWeight:'800',letterSpacing:1.5,marginBottom:8},
  guideTitle:{fontSize:24,fontWeight:'800',color:C.ink,marginBottom:12},
  guideBody:{fontSize:15,color:'#4E5A57',lineHeight:23,marginBottom:12},
  guideExample:{backgroundColor:'#DBEAE7',borderRadius:12,padding:13,marginBottom:12},
  guideExampleText:{fontSize:14,color:C.teal,fontWeight:'600'},
  voiceChip:{borderColor:C.aqua,borderWidth:1,borderRadius:15,paddingHorizontal:12,paddingVertical:9,marginRight:6,marginBottom:6},
  voiceChipText:{fontSize:12,color:'#BDE7E2',fontWeight:'600'},
  voiceHour:{color:'white',borderColor:'#7FA6A3',borderWidth:1,borderRadius:8,padding:10,marginBottom:8},
  voiceSecondary:{borderColor:C.aqua,borderWidth:1,borderRadius:8,padding:10,marginBottom:10,alignItems:'center'},
  voiceScreen:{flex:1,justifyContent:'space-between',minHeight:480},voiceCenter:{alignItems:'center',paddingTop:15},voiceDisc:{height:105,width:105,borderRadius:56,backgroundColor:C.teal,alignItems:'center',justifyContent:'center',marginBottom:24},voiceM:{fontSize:53,color:'white',fontWeight:'800'},voiceTitle:{color:'white',fontWeight:'800',fontSize:22,textAlign:'center'},voiceSubtitle:{fontSize:12,color:C.muted,textAlign:'center',marginVertical:11},voiceDots:{color:C.aqua,fontSize:21,letterSpacing:4,marginVertical:20},voiceActions:{flexDirection:'row',justifyContent:'space-between',width:'100%',marginTop:7},voiceAction:{alignItems:'center',width:'32%'},voiceActionIcon:{color:'white',fontSize:23,backgroundColor:'#363636',borderRadius:25,overflow:'hidden',padding:11},voiceActionText:{color:C.muted,fontSize:11,marginTop:8},voiceInputBox:{backgroundColor:'#171717',padding:14,borderRadius:16,marginBottom:10},voiceHint:{fontSize:11,color:C.muted,marginBottom:6},voiceInput:{flex:1,color:'white',fontSize:13,minHeight:43,maxHeight:95},sendVoice:{backgroundColor:C.teal,borderRadius:20,padding:10},
  statHero:{backgroundColor:C.teal,padding:20,borderRadius:17,marginTop:17},captionLight:{fontSize:12,color:'#ABD6D3'},statNumber:{fontSize:48,color:'white',fontWeight:'800'},statMini:{backgroundColor:'white',borderRadius:12,flex:1,padding:14,marginTop:10},statMiniNumber:{fontSize:25,color:C.ink,fontWeight:'800'},pageTitle:{fontSize:26,color:C.ink,fontWeight:'800'},activityText:{fontSize:12,color:C.muted,marginBottom:7},
  folderGrid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:9},folderTile:{backgroundColor:'white',width:'48%',minHeight:139,borderRadius:13,padding:14,marginBottom:5,justifyContent:'space-between'},folderTileIcon:{fontSize:26},folderBar:{height:3,width:'80%',borderRadius:3,marginTop:9},folderAdd:{borderWidth:1,borderStyle:'dashed',borderColor:C.line,alignItems:'center',justifyContent:'center',backgroundColor:'transparent'},folderAddIcon:{fontSize:33,color:C.muted},addCircle:{width:34,height:34,backgroundColor:C.teal,borderRadius:10,alignItems:'center',justifyContent:'center'},
  profileTile:{backgroundColor:C.dark,padding:14,borderRadius:13,flexDirection:'row',alignItems:'center',gap:12},profileSmall:{fontSize:24,color:'white',backgroundColor:C.teal,width:45,height:45,borderRadius:25,textAlign:'center',textAlignVertical:'center'},settingRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',minHeight:48,borderTopWidth:1,borderTopColor:C.line},settingLabel:{fontSize:13,color:C.ink,fontWeight:'600'},settingValue:{fontSize:12,color:C.teal},profileIcon:{backgroundColor:'white',borderRadius:14,padding:24,alignItems:'center',marginBottom:20},voiceSettingsHero:{backgroundColor:C.dark,borderRadius:16,alignItems:'center',padding:25,marginBottom:22},
  brandBar:{paddingHorizontal:19,paddingTop:8,paddingBottom:8,flexDirection:'row',alignItems:'center',gap:8,backgroundColor:C.bg},
  brandLogo:{width:33,height:31},brandName:{fontSize:20,fontWeight:'800',color:C.ink},
  searchBox:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#CFDCD7',padding:12,borderRadius:13,marginBottom:13},
  settingsMosaic:{flexDirection:'row',gap:11,alignItems:'stretch',marginBottom:9},
  profileMosaic:{flex:1,minHeight:245,justifyContent:'center',alignItems:'center',marginBottom:0,padding:13},
  profileMosaicAvatar:{width:82,height:82,borderRadius:43,borderWidth:2,borderColor:C.aqua},
  profilePlaceholder:{backgroundColor:'#174B46',justifyContent:'center',alignItems:'center'},
  tileAction:{marginTop:11,minHeight:36,paddingHorizontal:12,backgroundColor:C.teal,borderRadius:12,justifyContent:'center',alignItems:'center'},
  tileActionText:{fontSize:14,color:'white',fontWeight:'700'},
  sideMosaic:{marginBottom:0,minHeight:116,alignItems:'center',justifyContent:'center',padding:8},
  mosaicEmoji:{fontSize:29},mosaicLink:{color:C.aqua,fontSize:14,fontWeight:'800',marginTop:5},
  formTopRow:{flexDirection:'row',alignItems:'stretch'},formIconPreview:{width:95,justifyContent:'center',alignItems:'center'},
  timeEditorRow:{flexDirection:'row',alignItems:'center',marginBottom:15},
  clockFace:{width:142,height:142,borderWidth:3,borderColor:C.aqua,borderRadius:75,backgroundColor:'#10312F',alignItems:'center',justifyContent:'center'},
  clockTick:{position:'absolute',top:9,width:3,height:14,backgroundColor:'white'},
  clockHandHour:{position:'absolute',bottom:'50%',left:'50%',marginLeft:-3,width:6,height:44,backgroundColor:C.aqua,borderRadius:3,transformOrigin:'bottom center'},
  clockHandMinute:{position:'absolute',bottom:'50%',left:'50%',marginLeft:-2,width:4,height:57,backgroundColor:'white',borderRadius:2,transformOrigin:'bottom center'},
  clockDot:{width:12,height:12,borderRadius:6,backgroundColor:C.aqua},
  periodRow:{flexDirection:'row',gap:5},periodButton:{flex:1,paddingVertical:9,backgroundColor:'#35514C',borderRadius:9,alignItems:'center'},
  periodActive:{backgroundColor:C.teal,borderWidth:1,borderColor:C.aqua},periodText:{fontSize:13,color:'white',fontWeight:'700'},
  iconGrid:{flexDirection:'row',flexWrap:'wrap',gap:10,justifyContent:'space-between'},
  iconGridCell:{width:'30%',height:71,borderWidth:1,borderColor:'#7FAF9F',backgroundColor:'#1D3733',borderRadius:13},
  iconGridSelected:{borderWidth:3,borderColor:C.aqua,backgroundColor:'#235F56'},

});
