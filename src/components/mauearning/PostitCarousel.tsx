/**
 * Visor deslizable de Post-its.
 * Abre la nota seleccionada en grande, con notas anterior/siguiente,
 * y no cambia su fecha ni su alarma.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { Pendiente } from '@/types/firestore';
const colors = ['#B6E6DD','#F9EAA0','#F2C8DC','#BBD8F5','#DDD2F7','#F2F2E9'];
type Props = { notes:Pendiente[]; selectedId:string; onSelect:(id:string)=>void; dark?:boolean };
export default function PostitCarousel({notes,selectedId,onSelect,dark=false}:Props) {
  const {width:deviceWidth}=useWindowDimensions();
  const [pageWidth,setPageWidth]=useState(280);
  const scroll=useRef<ScrollViewInstance|null>(null);
  const selectedIndex=Math.max(0,notes.findIndex(n=>n.id_pendiente===selectedId));
  useEffect(()=>{
    if(pageWidth>0&&notes.length)scroll.current?.scrollTo({x:selectedIndex*pageWidth,animated:false});
  },[selectedIndex,pageWidth,notes.length]);
  if(notes.length===0)return null;
  const jump=(to:number)=>{
    const next=Math.max(0,Math.min(notes.length-1,to));
    scroll.current?.scrollTo({x:next*pageWidth,animated:true});
    if(notes[next].id_pendiente!==selectedId)onSelect(notes[next].id_pendiente);
  };
  return <View style={{marginBottom:15}}>
    <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
      <Pressable disabled={selectedIndex===0} onPress={()=>jump(selectedIndex-1)}
        accessibilityLabel="Nota anterior" style={styles.arrow}>
        <Text style={[styles.arrowText,{opacity:selectedIndex===0?.25:1}]}>‹</Text>
      </Pressable>
      <Text style={{fontSize:13,color:dark?'#B9CDC8':'#607D73',fontWeight:'700'}}>
        {selectedIndex+1} de {notes.length} · Desliza para cambiar de nota
      </Text>
      <Pressable disabled={selectedIndex===notes.length-1} onPress={()=>jump(selectedIndex+1)}
        accessibilityLabel="Nota siguiente" style={styles.arrow}>
        <Text style={[styles.arrowText,{opacity:selectedIndex===notes.length-1?.25:1}]}>›</Text>
      </Pressable>
    </View>
    <View onLayout={e=>setPageWidth(e.nativeEvent.layout.width)}
      style={{width:'100%',overflow:'hidden'}}>
      <ScrollView ref={scroll} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={e=>{
          if(pageWidth<=0)return;
          const at=Math.max(0,Math.min(notes.length-1,Math.round(e.nativeEvent.contentOffset.x/pageWidth)));
          if(notes[at].id_pendiente!==selectedId)onSelect(notes[at].id_pendiente);
        }}>
        {notes.map((note,i)=><View key={note.id_pendiente} style={{
          width:pageWidth,minHeight:Math.min(deviceWidth*.9,340),alignItems:'center',justifyContent:'center',paddingVertical:16,
        }}>
          <View style={{width:'89%',minHeight:note.nota_tamano==='pequena'?200:note.nota_tamano==='grande'?320:275,
            backgroundColor:note.nota_color||colors[i%colors.length],padding:23,elevation:5,borderRadius:2,
            transform:[{rotate:String(note.nota_rotacion??0)+'deg'}]}}>
            <Text style={{fontSize:12,color:'#46605A'}}>
              {note.tipo==='alarma'?'⏰ Alarma':note.tipo==='recordatorio'?'🔔 Recordatorio':'☑ Tarea'}
              {note.nota_favorita?' ★':''}
            </Text>
            <Text style={{fontSize:25,lineHeight:34,fontWeight:'700',color:'#26302B',marginTop:18}}>
              {note.titulo}
            </Text>
            {note.descripcion?<Text style={{fontSize:15,color:'#3A4741',marginTop:13}}>{note.descripcion}</Text>:null}
            <View style={{flex:1}}/>
            <Text style={{fontSize:12,color:'#4D5E58',marginTop:20}}>{note.fecha} · {note.hora}</Text>
          </View>
        </View>)}
      </ScrollView>
    </View>
    <Text style={{fontSize:12,textAlign:'center',marginTop:8,color:dark?'#ADCAC0':'#69877C'}}>
      ◀ Desliza entre tus notas ▶
    </Text>
  </View>;
}
const styles=StyleSheet.create({
  arrow:{height:36,width:36,backgroundColor:'#DCECE7',alignItems:'center',justifyContent:'center',borderRadius:20},
  arrowText:{fontSize:27,color:'#15656F',fontWeight:'700'},
});
