import {useState,useRef,useEffect} from 'react';
import {Phone,PhoneOff,Mic,MicOff,MonitorUp,MonitorOff,Headphones,Minimize2,Maximize2} from 'lucide-react';
import {MediaSession,settings,microphone,level,type Person,type State,type Source} from './media';
import type {SocialUser} from '../../../../../packages/shared/src';
import './voice.css';

type Call={id:string;name:string;caller?:string;kind?:string};
export function call(id:string,name:string){window.dispatchEvent(new CustomEvent('call',{detail:{id,name}}));}
export function VoiceLink({id,name}:{id:string;name:string}){
 const [names,set]=useState<string[]>([]);
 useEffect(()=>{
  const load=()=>window.nebula.voice.request<string[]>({id,op:'roster'}).then(set).catch(()=>set([]));
  void load();
  return window.nebula.social.onEvent(({event,data})=>{
   if(event==='connection:state')void load();
   const d=data as {id:string;people:string[]};
   if(event==='voice:channel'&&d.id===id)set(d.people);
  });
 },[id]);
 return <button className="channel-link" onClick={()=>call(id,name)}><Headphones size={16}/><span>{name}<small style={{display:'block'}}>{names.join(' · ')}</small></span></button>;
}
function Playback({track,volume,output,speak,fail}:{track:MediaStreamTrack;volume:number;output:string;speak?:(v:boolean)=>void;fail:(s:string)=>void}){
 const ref=useRef<HTMLMediaElement|null>(null);
 const video=track.kind==='video';
 useEffect(()=>{
  const el=ref.current!;
  el.srcObject=new MediaStream([track]);
  const analyzer=speak?level(track,x=>speak(x>1)):null;
  void el.play().catch(()=>fail('Reprodução bloqueada. Reabra a chamada.'));
  return ()=>{el.srcObject=null;analyzer?.close();};
 },[track]);
 useEffect(()=>{
  const el=ref.current!;el.volume=Math.min(1,volume);
  if(!video&&'setSinkId' in el)void el.setSinkId(output).catch(()=>fail('Saída indisponível. Verifique as configurações.'));
 },[output,volume,video]);
 return video?<video playsInline autoPlay muted ref={e=>{ref.current=e;}} title="Clique para ampliar" onClick={e=>void e.currentTarget.requestFullscreen()}/>:<audio autoPlay ref={e=>{ref.current=e;}}/>;
}

function Member({person:v,room:r,session:m,local,compact,prefs,fail}:{person:Person;room:State;session:MediaSession;local:boolean;compact:boolean;prefs:ReturnType<typeof settings>;fail:(s:string)=>void}){
 const [volume,setVolume]=useState(100),[watch,watching]=useState(false),[talk,speak]=useState(false);
 const own=v.id===r.self;
 const rpc=(op:string)=>m.call(op,{target:v.id}).catch(e=>fail(e.message));
 useEffect(()=>{if(!v.tracks.screen)watching(false);},[v.tracks.screen]);
 const needed=[v.tracks.mic,watch&&v.tracks.screen,watch&&v.tracks.system].filter(Boolean) as string[];
 const inflight=useRef(new Set<string>());
 useEffect(()=>{
  if(own||!m.recv)return;
  for(const key of needed){
   if(inflight.current.has(key)||m.consumers.has(key))continue;
   inflight.current.add(key);
   void m.receive(key).catch(e=>{if(!m.closed)fail(e.message);}).finally(()=>inflight.current.delete(key));
  }
 },[m,m.recv,needed.join()]);
 useEffect(()=>{if(!watch){if(v.tracks.screen)m.drop(v.tracks.screen);if(v.tracks.system)m.drop(v.tracks.system);}},[watch]);
 return <div className={'speaker '+((own?local:talk)&&v.tracks.mic?'speaking':'')}>
 <div className="speaker-line"><b>{v.name.slice(0,1)}</b>{v.name}{own?' (você)':''} {v.away?'Reconectando':v.muted?'Silenciado':v.tracks.mic?<Mic size={15}/>:<MicOff size={15}/>}
 {!own&&<input title="Volume individual" aria-label={'Volume de '+v.name} type="range" value={volume} onChange={e=>setVolume(+e.target.value)}/>}
 {v.canMute&&<button onClick={()=>void rpc('mute')}>{v.muted?'Liberar':'Silenciar'}</button>}
 {v.canKick&&<button onClick={()=>void rpc('kick')}>Desconectar</button>}
 {!own&&<details><summary>Mais</summary><button onClick={()=>void window.nebula.social.request('POST','/api/blocks/'+v.id,{}).catch(e=>fail(e.message))}>Bloquear</button>
 <button onClick={()=>{const reason=window.prompt('Motivo da denúncia');if(reason)void window.nebula.social.request('POST','/api/reports',{userId:v.id,reason}).then(()=>fail('Denúncia registrada.')).catch(e=>fail(e.message));}}>Denunciar</button></details>}
 </div>
 {v.tracks.screen&&<div>{!own&&<button onClick={()=>watching(!watch)}>{watch?'Parar de assistir':'Assistir tela'}</button>} Espectadores · {v.viewers.join(', ')||'nenhum'}</div>}
 {(Object.entries(v.tracks) as [Source,string][]).map(([source,k])=>{
  const track=own?m.producers.get(source)?.track:m.consumers.get(k)?.track;
  if(!track||own&&source!=='screen'||!own&&!needed.includes(k)||compact&&source==='screen')return null;
  return <Playback key={k} track={track} output={prefs.output} volume={volume*prefs.volume/10000} speak={source==='mic'?speak:undefined} fail={fail}/>;
 })}
 </div>;
}

export function VoicePanel(){
 const [room,setRoom]=useState<State>(),[ring,setRing]=useState<Call>(),[error,fail]=useState(''),[notice,tell]=useState(''),[compact,mini]=useState(false);
 const [quality,qualitySet]=useState('720'),[fps,rate]=useState(30),[system,sound]=useState(false),[talk,speak]=useState(false);
 const [clock,tick]=useState(Date.now()),[link,status]=useState(''),[prefs,configure]=useState(settings),[friends,list]=useState<SocialUser[]>([]);
 const [,draw]=useState(0),redraw=()=>draw(v=>v+1);
 const live=useRef<MediaSession|null>(null),state=useRef<State|undefined>(undefined),name=useRef('');
 const mic=useRef<{track:MediaStreamTrack;close:()=>void}|null>(null),screen=useRef<MediaStream|null>(null);
 const ringAudio=useRef<HTMLAudioElement|null>(null);
 const playSfx=(file:string)=>{const a=new Audio('/audio/'+file+'.mp3');a.volume=.7;void a.play().catch(()=>{});};
 const pending=useRef(false),retry=useRef(0);
 function stopMic(){
  const old=mic.current;mic.current=null;
  if(old){old.close();live.current?.stop('mic');speak(false);redraw();}
 }
 function stopScreen(){
  if(!screen.current)return;
  screen.current.getTracks().forEach(t=>t.stop());screen.current=null;
  live.current?.stop('screen');live.current?.stop('system');redraw();
 }
 function finish(send=true){
  const m=live.current;live.current=null;clearTimeout(retry.current);
  if(send&&m)playSfx('nebula_call_leave');
  stopScreen();stopMic();m?.close();
  if(send&&m)void m.call('leave').catch(()=>{});
  setRoom(undefined);state.current=undefined;mini(false);tell('');status('');list([]);
 }
 async function enter(c:Call,resume=false){
  if(!resume&&live.current){fail('Saia da chamada atual primeiro.');return;}
  ringAudio.current?.pause();
  if(resume){live.current?.close();stopMic();stopScreen();}
  fail('');setRing(undefined);name.current=c.name;
  const m:MediaSession=new MediaSession(c.id,window.nebula.voice.request,redraw,s=>{
   if(m!==live.current)return;
   if(s==='failed'||s==='disconnected'){
    status('Reconectando…');clearTimeout(retry.current);
    retry.current=window.setTimeout(()=>{if(m===live.current)void enter(c,true);},2500);
   }else if(s==='connected'){clearTimeout(retry.current);status('Mídia conectada');}
  });
  live.current=m;status('Conectando…');
  try{
   await m.open(resume);
   if(live.current!==m)return;
   status('Na sala');redraw();
   void window.nebula.social.request<SocialUser[]>('GET','/api/friends').then(list).catch(()=>{});
  }catch(e){if(m===live.current){finish();fail((e as Error).message);}}
 }
 useEffect(()=>{
  const ringtone=new Audio('/audio/nebula_call_ringtone.mp3');ringtone.loop=true;ringtone.volume=.65;ringAudio.current=ringtone;
  const start=(e:Event)=>void enter((e as CustomEvent<Call>).detail);
  const config=()=>configure(settings());
  const exit=()=>finish();
  window.addEventListener('call',start);window.addEventListener('voice-settings',config);window.addEventListener('beforeunload',exit);
  const off=window.nebula.social.onEvent(({event,data})=>{
   const m=live.current;
   if(event==='voice:ring'){setRing(data as Call);void ringtone.play().catch(()=>{});return;}
   if(event==='auth:logout'){finish(false);setRing(undefined);return;}
   if(event==='voice:end'){
    const d=data as {id:string;reason:string};
    setRing(x=>x?.id===d.id?undefined:x);
    if(m?.id===d.id){finish(false);fail(d.reason);playSfx('nebula_call_leave');}else ringtone.pause();
   }
   if(!m)return;
   if(event==='connection:state'){
    if(!(data as {connected:boolean}).connected){
     clearTimeout(retry.current);m.close();stopMic();stopScreen();status('Reconectando…');
     retry.current=window.setTimeout(()=>{finish(false);fail('Conexão perdida. Entre novamente.');},30000);
    }else if(m.closed){clearTimeout(retry.current);void enter({id:m.id,name:name.current},true);}
   }
   if(event==='voice:state'){
    const d=data as State;if(d.id!==m.id)return;
    if(d.event==='started'||d.event==='joined')playSfx('nebula_call_join');
    state.current=d;setRoom(d);
    const ids=d.people.flatMap(p=>Object.values(p.tracks));
    for(const id of m.consumers.keys())if(!ids.includes(id))m.drop(id);
    if(!d.mic)stopMic();if(!d.share)stopScreen();
    const msg=({joined:'entrou',left:'saiu',shareOn:'começou a transmitir',shareOff:'encerrou a transmissão',moderated:'alterou a moderação'} as Record<string,string>)[d.event];
    if(msg)tell(d.actor+' '+msg);
   }
  });
  return ()=>{off();ringtone.pause();ringtone.currentTime=0;ringAudio.current=null;window.removeEventListener('call',start);window.removeEventListener('voice-settings',config);window.removeEventListener('beforeunload',exit);finish();};
 },[]);
 useEffect(()=>{
  if(!room?.id)return;
  const timer=setInterval(async()=>{
   tick(Date.now());
   const m=live.current;
   const t=m?.recv?.connectionState==='connected'?m.recv:m?.send;
   if(t?.connectionState==='connected')try{
    const stats=await t.getStats();
    stats.forEach(x=>{if(x.type==='candidate-pair'&&x.nominated&&typeof x.currentRoundTripTime==='number'&&m===live.current)status('Mídia · '+Math.round(x.currentRoundTripTime*1000)+' ms');});
   }catch{}
  },1000);return ()=>clearInterval(timer);
 },[room?.id]);
 const m=live.current;
 async function activate(){
  if(mic.current)return stopMic();
  if(!m||pending.current)return;
  pending.current=true;
  try{
   const p=settings(),raw=await microphone(p);
   if(m!==live.current||m.closed||!state.current?.mic){raw.stop();return;}
   const gate=level(raw,v=>speak(v>p.threshold),p);
   mic.current={track:raw,close:()=>{raw.stop();gate.close();}};
   raw.onended=stopMic;redraw();await m.publish('mic',gate.track);
  }catch{stopMic();fail('Não foi possível ativar o microfone. Verifique o dispositivo e a permissão.');}
  finally{pending.current=false;}
 }
 async function share(){
  if(screen.current)return stopScreen();
  if(!m||pending.current)return;
  pending.current=true;
  try{
   const stream=await navigator.mediaDevices.getDisplayMedia({video:{width:{ideal:+quality*16/9|0},height:{ideal:+quality},frameRate:{ideal:fps}},audio:system});
   if(m!==live.current||m.closed||!state.current?.share){stream.getTracks().forEach(t=>t.stop());return;}
   screen.current=stream;redraw();
   const video=stream.getVideoTracks()[0];video.onended=stopScreen;
   await video.applyConstraints({width:{max:Math.round(+quality*16/9)},height:{max:+quality},frameRate:{max:fps}});
   await m.publish('screen',video);
   const audio=stream.getAudioTracks()[0];
   if(system&&audio&&screen.current===stream)await m.publish('system',audio);
   else if(system&&!audio)fail('O sistema não forneceu áudio.');
  }catch{stopScreen();fail('Captura cancelada ou indisponível.');}finally{pending.current=false;}
 }
 const elapsed=Math.max(0,Math.floor((clock-(room?.since||clock))/1000));
 return <div className="voice-overlay">
 {error&&<button onClick={()=>fail('')} role="alert">{error} ×</button>}
 {ring&&<section><strong>{ring.caller} está ligando · {ring.name}</strong>
 <button onClick={()=>void enter(ring)}><Phone size={16}/> Aceitar sem microfone</button>
 <button onClick={()=>{ringAudio.current?.pause();void window.nebula.voice.request({id:ring.id,op:'decline'}).catch(()=>{});setRing(undefined);}}>Recusar</button></section>}
 {m&&room&&<section className={compact?'voice-mini':''}>
 <header><strong>{room.kind==='direct'?room.people.find(v=>v.id!==room.self)?.name||name.current:room.name}</strong>
 <span>{room.since?Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0'):'Chamando…'} · {link}</span>
 <button aria-label="Alternar painel" onClick={()=>mini(!compact)}>{compact?<Maximize2 size={15}/>:<Minimize2 size={15}/>}</button></header>
 <div className="voice-controls">
 <button disabled={!room.mic||!m.send||m.closed} className={mic.current?'live':''} onClick={()=>void activate()}>{mic.current?<Mic size={16}/>:<MicOff size={16}/>}{mic.current?'Microfone ativo':'Ativar microfone'}</button>
 <button disabled={!room.share||!m.send||m.closed} className={screen.current?'live':''} onClick={()=>void share()}>{screen.current?<MonitorOff size={16}/>:<MonitorUp size={16}/>}{screen.current?'Parar transmissão':'Compartilhar'}</button>
 <button className="hang" onClick={()=>finish()}><PhoneOff size={15}/> Sair</button></div>
 {!compact&&!screen.current&&<div className="voice-controls">
 <select aria-label="Resolução" value={quality} onChange={e=>qualitySet(e.target.value)}>{[480,720,1080].map(q=><option key={q} value={q}>{q}p</option>)}</select>
 <select aria-label="Quadros por segundo" value={fps} onChange={e=>rate(+e.target.value)}>{[15,30,60].map(f=><option key={f} value={f}>{f} FPS</option>)}</select>
 <label><input type="checkbox" checked={system} onChange={e=>sound(e.target.checked)}/> Áudio de todo o PC</label></div>}
 {notice&&<small role="status">{notice}</small>}
 <div className="speakers" hidden={compact}>{room.people.map(v=><Member key={v.id} person={v} room={room} session={m} local={talk} prefs={prefs} compact={compact} fail={fail}/>)}</div>
 {!compact&&room.kind==='group'&&<select value="" onChange={async e=>{
  const userId=e.target.value;
  try{
   const group=(await window.nebula.social.request<{id:string;members:SocialUser[]}[]>('GET','/api/conversations')).find(x=>x.id===room.id);
   if(!group?.members.some(x=>x.id===userId)){
    if(!confirm('Adicionar este amigo ao grupo e dar acesso ao histórico de mensagens?'))return;
    await window.nebula.social.request('POST','/api/groups/'+room.id+'/members',{userId});
   }
   await m.call('invite',{target:userId});tell('Convite enviado');
  }catch(e){fail((e as Error).message);}
 }}><option value="">Convidar amigo ao grupo</option>{friends.filter(f=>!room.people.some(v=>v.id===f.id)).map(f=><option key={f.id} value={f.id}>{f.displayName}</option>)}</select>}
 </section>}
 </div>;
}
