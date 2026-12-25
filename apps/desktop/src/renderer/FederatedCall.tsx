import {useEffect,useRef,useState} from 'react';
import {Mic,MicOff,MonitorUp,Phone,PhoneOff} from 'lucide-react';

type Signal={callId:string;type:'ring'|'accept'|'reject'|'offer'|'answer'|'ice'|'hangup';data?:string};
type Call={id:string;userId:string;name:string;initiator:boolean;phase:'ringing'|'incoming'|'connecting'|'connected'};
export function FederatedCall(){
 const [call,setCall]=useState<Call>(),[error,setError]=useState(''),[muted,setMuted]=useState(false),[sharing,setSharing]=useState(false),[remoteVideo,setRemoteVideo]=useState(false);
 const current=useRef<Call|undefined>(undefined),pc=useRef<RTCPeerConnection|undefined>(undefined),mic=useRef<MediaStream|undefined>(undefined),screen=useRef<MediaStream|undefined>(undefined),video=useRef<HTMLVideoElement>(null);
 const pendingIce=useRef<RTCIceCandidateInit[]>([]),ready=useRef(false),makingOffer=useRef(false),outgoing=useRef(Promise.resolve()),incoming=useRef(Promise.resolve());
 useEffect(()=>{window.nebula.social.federatedActivity(!!call);return()=>window.nebula.social.federatedActivity(false);},[!!call]);
 const update=(c:Call|undefined)=>{current.current=c;setCall(c);};
 function cleanup(){
  ready.current=false;makingOffer.current=false;pc.current?.close();pc.current=undefined;
  mic.current?.getTracks().forEach(t=>t.stop());mic.current=undefined;screen.current?.getTracks().forEach(t=>t.stop());screen.current=undefined;
  if(video.current)video.current.srcObject=null;pendingIce.current=[];setMuted(false);setSharing(false);setRemoteVideo(false);update(undefined);
 }
 function send(c:Call,type:Signal['type'],data=''){
  const task=outgoing.current.catch(()=>{}).then(async()=>{await window.nebula.social.request('POST','/api/federation/signal',{userId:c.userId,signal:{callId:c.id,type,data}});});
  outgoing.current=task;return task;
 }
 async function finish(type:'hangup'|'reject'='hangup'){
  const c=current.current;if(!c)return;cleanup();try{await send(c,type);}catch{ /* Remote timeout handles a lost hangup. */ }
 }
 async function setup(c:Call){
  if(pc.current)return pc.current;
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
  if(current.current?.id!==c.id){stream.getTracks().forEach(t=>t.stop());throw Error('Chamada encerrada.');}
  mic.current=stream;
  const p=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});pc.current=p;
  stream.getTracks().forEach(t=>p.addTrack(t,stream));
  const remote=new MediaStream();
  p.ontrack=e=>{remote.addTrack(e.track);if(e.track.kind==='video'){setRemoteVideo(true);e.track.onmute=()=>setRemoteVideo(false);e.track.onunmute=()=>setRemoteVideo(true);}if(video.current){video.current.srcObject=remote;void video.current.play().catch(()=>{});}};
  p.onicecandidate=e=>{if(e.candidate)void send(c,'ice',JSON.stringify(e.candidate.toJSON())).catch(err=>setError(err.message));};
  p.onconnectionstatechange=()=>{if(p.connectionState==='connected'&&current.current?.id===c.id)update({...current.current,phase:'connected'});if(p.connectionState==='failed'){setError('A conexão direta falhou. A rede pode exigir TURN.');void finish();}};
  p.onnegotiationneeded=()=>{if(ready.current&&current.current?.id===c.id)void offer(c).catch(e=>setError(e.message));};
  return p;
 }
 async function offer(c:Call){
  const p=pc.current;if(!p||p.signalingState!=='stable'||makingOffer.current)return;
  makingOffer.current=true;try{await p.setLocalDescription(await p.createOffer());await send(c,'offer',p.localDescription?.sdp??'');}finally{makingOffer.current=false;}
 }
 async function handle(from:string,s:Signal){
  let c=current.current;
  if(s.type==='ring'){
   if(c){await send({id:s.callId,userId:from,name:'',initiator:false,phase:'incoming'},'reject');return;}
   let name=from;try{const friends=await window.nebula.social.request<Array<{id:string;displayName:string}>>('GET','/api/friends');name=friends.find(f=>f.id===from)?.displayName??from;}catch{}
   update({id:s.callId,userId:from,name,initiator:false,phase:'incoming'});return;
  }
  if(!c||c.id!==s.callId||c.userId!==from)return;
  if(s.type==='reject'||s.type==='hangup'){cleanup();if(s.type==='reject')setError('Chamada recusada.');return;}
  if(s.type==='accept'&&c.initiator){update({...c,phase:'connecting'});await setup(c);ready.current=true;await offer(c);return;}
  const p=pc.current;if(!p)return;
  if(s.type==='ice'){const candidate=JSON.parse(s.data??'{}') as RTCIceCandidateInit;if(p.remoteDescription)await p.addIceCandidate(candidate);else pendingIce.current.push(candidate);return;}
  if(s.type==='offer'){
   if(p.signalingState!=='stable'){if(c.initiator)return;await p.setLocalDescription({type:'rollback'});}
   await p.setRemoteDescription({type:'offer',sdp:s.data});
   for(const ice of pendingIce.current.splice(0))await p.addIceCandidate(ice);
   await p.setLocalDescription(await p.createAnswer());await send(c,'answer',p.localDescription?.sdp??'');ready.current=true;
  }else if(s.type==='answer'&&p.signalingState==='have-local-offer'){
   await p.setRemoteDescription({type:'answer',sdp:s.data});for(const ice of pendingIce.current.splice(0))await p.addIceCandidate(ice);
  }
 }
 useEffect(()=>{
  const start=(e:Event)=>{const {userId,name}=(e as CustomEvent<{userId:string;name:string}>).detail;
   if(current.current){setError('Encerre a chamada atual primeiro.');return;}
   const c:Call={id:crypto.randomUUID(),userId,name,initiator:true,phase:'ringing'};setError('');update(c);
   void (async()=>{try{await setup(c);await send(c,'ring');}catch(err){setError((err as Error).message);cleanup();}})();
  };
  const off=window.nebula.social.onEvent(({event,data})=>{if(event!=='federation:signal')return;const d=data as {from:string;signal:Signal};
   incoming.current=incoming.current.catch(()=>{}).then(()=>handle(d.from,d.signal)).catch(e=>{setError((e as Error).message);void finish();});
  });
  window.addEventListener('federated-call',start);return()=>{off();window.removeEventListener('federated-call',start);pc.current?.close();mic.current?.getTracks().forEach(t=>t.stop());screen.current?.getTracks().forEach(t=>t.stop());};
 },[]);
 useEffect(()=>{if(!call||call.phase==='connected')return;const timer=setTimeout(()=>{setError('A chamada expirou.');void finish();},60000);return()=>clearTimeout(timer);},[call?.id,call?.phase]);
 async function accept(){const c=current.current;if(!c)return;try{update({...c,phase:'connecting'});await setup(c);await send(c,'accept');}catch(e){setError((e as Error).message);void finish('reject');}}
 async function share(){
  const p=pc.current;if(!p)return;
  if(screen.current){const s=screen.current;for(const sender of p.getSenders())if(s.getTracks().includes(sender.track!))p.removeTrack(sender);s.getTracks().forEach(t=>t.stop());screen.current=undefined;setSharing(false);return;}
  try{const s=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});if(pc.current!==p){s.getTracks().forEach(t=>t.stop());return;}screen.current=s;setSharing(true);for(const t of s.getTracks()){p.addTrack(t,s);t.onended=()=>{if(screen.current===s)void share();};}}catch(e){setError((e as Error).message||'Compartilhamento cancelado.');}
 }
 return <>{(call||error)&&<aside className="federated-call" role="status"><video ref={video} hidden={!remoteVideo} autoPlay playsInline/><strong>{call?.name??'Chamada entre launchers'}</strong><small>{call?({ringing:'Chamando…',incoming:'Chamada recebida',connecting:'Conectando…',connected:'Conexão direta ativa'}[call.phase]):''}</small>
  {error&&<p>{error}</p>}{call?.phase==='incoming'?<button onClick={()=>void accept()}><Phone size={15}/> Aceitar microfone</button>:call&&<><button onClick={()=>{const next=!muted;mic.current?.getAudioTracks().forEach(t=>t.enabled=!next);setMuted(next);}}>{muted?<MicOff size={15}/>:<Mic size={15}/>} Microfone</button>{call.phase==='connected'&&<button onClick={()=>void share()}><MonitorUp size={15}/> {sharing?'Parar tela':'Compartilhar tela'}</button>}</>}
  {call?<button onClick={()=>void finish(call.phase==='incoming'?'reject':'hangup')}><PhoneOff size={15}/> Encerrar</button>:<button onClick={()=>setError('')}>Fechar</button>}
 </aside>}</>;
}
