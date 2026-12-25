import type {types as M} from 'mediasoup';
import {createHmac,randomUUID} from 'node:crypto';
import type {Server, Socket} from 'socket.io';

type Access={
 q:(sql:string,...args:string[])=>Record<string,unknown>[];
 valid:(token:string)=>unknown;
 blocked:(a:string,b:string)=>boolean;
 can:(s:string,u:string,p:string,c:string)=>boolean;
 rank:(s:string,u:string)=>number;
 audit:(s:string,u:string,action:string,target:string,data:unknown)=>void;
};
type Source='mic'|'screen'|'system';
type Peer={uid:string;name:string;socket:Socket;room:Room;muted:boolean;away:boolean;
 send?:M.WebRtcTransport;recv?:M.WebRtcTransport;tracks:Map<Source,M.Producer>;subs:Map<string,M.Consumer>};
type Room={id:string;server:string;kind:string;name:string;members:Map<string,Peer>;invites:Map<string,number>;since:number;created:number};
function ice(){
 const result:{urls:string;username?:string;credential?:string}[]=[];
 const {STUN_URL,TURN_URL,TURN_SECRET}=process.env;
 if(STUN_URL)result.push({urls:STUN_URL});
 if(TURN_URL&&TURN_SECRET){
  const username=Math.floor(Date.now()/1000+3600)+':'+randomUUID();
  result.push({urls:TURN_URL,username,credential:createHmac('sha1',TURN_SECRET).update(username).digest('base64')});
 }
 return result;
}
function check(ok:unknown,message='Sem permissão para esta ação.'):asserts ok{
 if(!ok)throw Error(message);
}
export function registerVoice(io:Server,{q,valid,blocked,can,rank,audit}:Access){
 const rooms=new Map<string,Room>(),peers=new Map<string,Peer>();
 let worker:M.Worker|undefined,router:Promise<M.Router>|undefined;
 async function boot(){
  const {createWorker}=await import('mediasoup');
  worker=await createWorker({logLevel:'error'});
  worker.on('died',()=>{router=undefined;for(const p of [...peers.values()])leave(p,'Servidor de mídia indisponível.');});
  return worker.createRouter({mediaCodecs:[
   {kind:'audio',mimeType:'audio/opus',clockRate:48000,channels:2},
   {kind:'video',mimeType:'video/VP8',clockRate:90000}
  ]});
 }
 const member=(r:Room,u:string)=>q('SELECT role FROM members WHERE conversation_id=? AND user_id=?',r.id,u)[0]?.role;
 const friends=(u:string,v:string)=>!!q('SELECT 1 FROM friendships WHERE a=? AND b=?',...[u,v].sort()).length;
 function allowed(r:Room,u:string){
  if(r.server){
   const c=q("SELECT is_private FROM server_channels WHERE id=? AND server_id=? AND kind='voice'",r.id,r.server)[0];
   if(!c||!can(r.server,u,'viewChannels',r.id)||!can(r.server,u,'connectVoice',r.id))return false;
   if(c.is_private&&rank(r.server,u)!==100000&&!q('SELECT allow_json FROM server_channel_roles a JOIN server_member_roles m ON m.role_id=a.role_id WHERE a.channel_id=? AND m.user_id=? AND m.server_id=?',r.id,u,r.server).some(x=>JSON.parse(String(x.allow_json)).includes('viewChannels')))return false;
  }else if(!member(r,u))return false;
  return [...r.members.keys()].every(v=>u===v||(!blocked(u,v)&&(r.kind!=='direct'||friends(u,v))));
 }
 function grants(p:Peer){
  const {server:s,id}=p.room;
  const muted=p.muted||!!(s&&String(q('SELECT muted_until FROM server_members WHERE server_id=? AND user_id=?',s,p.uid)[0]?.muted_until||'')>new Date().toISOString());
  return {mic:!muted&&(!s||can(s,p.uid,'speakVoice',id)),share:!muted&&(!s||can(s,p.uid,'shareScreen',id))};
 }
 function moderate(p:Peer,v:string,perm:string){
  const r=p.room,s=r.server;
  return v!==p.uid&&(s?can(s,p.uid,perm,r.id)&&rank(s,p.uid)>rank(s,v):r.kind==='group'&&member(r,p.uid)==='admin'&&member(r,v)!=='admin');
 }
 function roster(r:Room){
  return [...r.members.values()].map(p=>({id:p.uid,name:p.name,away:p.away,muted:p.muted,tracks:Object.fromEntries([...p.tracks].map(([k,t])=>[k,t.id])),viewers:[...r.members.values()].filter(v=>v.subs.has(p.tracks.get('screen')?.id||'')).map(v=>v.name)}));
 }
 function emitUser(uid:string,event:string,data:unknown){
  for(const s of io.sockets.sockets.values())if(s.data.user.id===uid&&valid(s.handshake.auth.token))s.emit(event,data);
 }
 function sync(r:Room,event:string,actor:string){
  const people=roster(r);
  for(const p of r.members.values())p.socket.emit('voice:state',{id:r.id,kind:r.kind,name:r.name,since:r.since,event,actor,self:p.uid,...grants(p),
   people:people.map(v=>({...v,canMute:moderate(p,v.id,'muteMembers'),canKick:moderate(p,v.id,'disconnectVoice')}))});
  if(r.server)for(const {user_id} of q('SELECT user_id FROM server_members WHERE server_id=?',r.server)){
   const u=String(user_id);
   emitUser(u,'voice:channel',{id:r.id,people:allowed(r,u)?people.map(v=>v.name):[]});
  }
 }
 function clear(p:Peer){
  p.send?.close();p.recv?.close();p.send=p.recv=undefined;p.tracks.clear();p.subs.clear();
 }
 function leave(p:Peer,reason='Chamada encerrada.'){
  const r=p.room;
  if(!r.members.delete(p.uid))return;
  peers.delete(p.uid);clear(p);p.socket.emit('voice:end',{id:r.id,reason});
  if(r.kind==='direct'&&r.since)for(const other of r.members.values())leave(other);
  if(!r.members.size){
   rooms.delete(r.id);
   for(const u of r.invites.keys())emitUser(u,'voice:end',{id:r.id,reason});
   r.invites.clear();
  }
  sync(r,'left',p.name);
 }
 function invite(r:Room,p:Peer,u:string){
  check(allowed(r,u)&&!r.members.has(u)&&!peers.has(u)&&!r.invites.has(u),'Participante ocupado ou indisponível.');
  r.invites.set(u,Date.now()+35000);
  emitUser(u,'voice:ring',{id:r.id,name:r.name,caller:p.name,kind:r.kind});
 }
 function clean(){
  for(const p of [...peers.values()]){
   if(!valid(p.socket.handshake.auth.token)||!allowed(p.room,p.uid)){leave(p,'Acesso encerrado.');continue;}
   const g=grants(p);
   for(const [k,t] of p.tracks)if(!(k==='mic'?g.mic:g.share)){t.close();p.tracks.delete(k);sync(p.room,'permission',p.name);}
  }
  for(const r of rooms.values()){
   for(const [u,end] of r.invites)if(end<Date.now()||!allowed(r,u)){
    r.invites.delete(u);emitUser(u,'voice:end',{id:r.id,reason:'Convite expirado.'});
   }
   if(!r.server&&!r.since&&!r.invites.size)for(const p of r.members.values())leave(p,'Chamada recusada ou sem resposta.');
  }
 }
 const timer=setInterval(clean,1500);timer.unref();
 io.on('connection',socket=>{
  const uid:string=socket.data.user.id;
  let count=0,epoch=0,active=false,lastRing=0;
  socket.on('disconnect',()=>{
   const p=peers.get(uid);if(p?.socket!==socket)return;
   clear(p);p.away=true;sync(p.room,'reconnecting',p.name);
   setTimeout(()=>{if(p.socket===socket&&p.away)leave(p);},30000).unref();
  });
  socket.on('voice',async(data,ack)=>{
   if(typeof ack!=='function')return;
   try{
    if(Date.now()-epoch>1000){epoch=Date.now();count=0;}
    check(++count<=90&&data&&typeof data==='object'&&JSON.stringify(data).length<64000&&valid(socket.handshake.auth.token));
    check(process.env.NLAUNCHER_DISABLE_VOICE!=='1','Sem infraestrutura de voz nesta hospedagem.');
    const {op,id,target,source}=data;
    check(typeof id==='string'&&/^[a-f0-9]{24}$/.test(id));
    const existing=peers.get(uid);
    if(op==='roster'){
     const r=rooms.get(id);
     return ack({ok:r?.server&&allowed(r,uid)?roster(r).map(v=>v.name):[]});
    }
    if(op==='decline'){
     const r=rooms.get(id);check(r?.invites.delete(uid));clean();return ack({ok:true});
    }
    if(op==='join'||op==='resume'){
     check(!active,'Conexão em andamento.');
     active=true;
     try{
      const c=q("SELECT server_id,name,kind FROM server_channels WHERE id=? AND kind='voice'",id)[0]||q('SELECT kind,name FROM conversations WHERE id=?',id)[0];
      check(c);
      const r:Room=rooms.get(id)??{id,server:String(c.server_id||''),kind:String(c.kind),name:String(c.name||'Chamada privada'),members:new Map(),invites:new Map(),created:Date.now(),since:0};
      check(allowed(r,uid));
      if(op==='resume'){
       check(existing&&existing.room===r&&existing.socket.handshake.auth.token===socket.handshake.auth.token);
       clear(existing);existing.socket=socket;existing.away=false;
      }else{
       check(!existing,'Você já está em uma chamada.');
       const limit=Number(q('SELECT capacity FROM voice_limits WHERE channel_id=?',id)[0]?.capacity||50);
       check(r.members.size<limit,'Canal lotado.');
       const first=!r.members.size;
       const targets=first&&!r.server?q('SELECT user_id FROM members WHERE conversation_id=? AND user_id<>?',id,uid).map(v=>String(v.user_id)).filter(v=>!blocked(uid,v)&&!peers.has(v)&&(r.kind!=='direct'||friends(uid,v))):[];
       if(first&&!r.server){check(targets.length,'Ocupado ou sem participantes disponíveis.');check(Date.now()-lastRing>3000,'Aguarde antes de ligar novamente.');lastRing=Date.now();}
       if(!first&&r.kind==='direct')check(r.invites.has(uid));
       const p:Peer={uid,name:socket.data.user.displayName,socket,room:r,muted:false,away:false,tracks:new Map(),subs:new Map()};
       rooms.set(id,r);peers.set(uid,p);r.members.set(uid,p);r.invites.delete(uid);
       if(!r.since&&(r.server||r.members.size>1))r.since=Date.now();
       for(const u of targets)invite(r,p,u);
      }
      sync(r,op==='resume'?'connected':r.members.size===1?'started':'joined',socket.data.user.displayName);
      const rt=await (router??=boot().catch(e=>{router=undefined;throw e;}));
      check(peers.get(uid)?.socket===socket);
      return ack({ok:{caps:rt.rtpCapabilities,iceServers:ice()}});
     }catch(e){const p=peers.get(uid);if(p?.socket===socket&&p.room.id===id&&!existing)leave(p);throw e;}
     finally{active=false;}
    }
    const p=existing;
    check(p&&p.socket===socket&&p.room.id===id&&allowed(p.room,uid));
    const r=p.room;
    const current=()=>peers.get(uid)===p&&p.socket===socket&&socket.connected&&allowed(r,uid);
    if(op==='leave'){leave(p);return ack({ok:true});}
    if(op==='invite'){
     check(typeof target==='string'&&r.kind==='group'&&friends(uid,target)&&Date.now()-lastRing>2000);
     invite(r,p,target);lastRing=Date.now();return ack({ok:true});
    }
    if(op==='mute'||op==='kick'){
     const v=r.members.get(target);check(v&&moderate(p,target,op==='mute'?'muteMembers':'disconnectVoice'));
     if(r.server)audit(r.server,uid,'voice.'+op,target,{channel:id});
     if(op==='kick')leave(v,'Desconectado pela moderação.');
     else{v.muted=!v.muted;clean();sync(r,'moderated',p.name);}
     return ack({ok:true});
    }
    const rt=await router;check(rt&&current());
    const side=data.side==='send'?'send':'recv';
    if(op==='transport'){
     check(!p[side]);
     const ip=process.env.MEDIA_BIND||'127.0.0.1',announcedAddress=process.env.MEDIA_PUBLIC_HOST;
     const t=await rt.createWebRtcTransport({listenInfos:(['udp','tcp'] as const).map(protocol=>({protocol,ip,announcedAddress,portRange:{min:41000,max:41999}}))});
     if(!current()||p[side]){t.close();throw Error('Transporte cancelado.');}
     p[side]=t;
     return ack({ok:{id:t.id,iceParameters:t.iceParameters,iceCandidates:t.iceCandidates,dtlsParameters:t.dtlsParameters}});
    }
    if(op==='connect'){
     const t=p[side];check(t&&t.id===data.transport);await t.connect({dtlsParameters:data.dtls});return ack({ok:true});
    }
    if(op==='publish'||op==='stop'){
     check(source==='mic'||source==='screen'||source==='system');
     if(op==='stop'){
      for(const k of [source,...(source==='screen'?['system']:[])]){p.tracks.get(k)?.close();p.tracks.delete(k);}
      sync(r,source==='mic'?'micOff':'shareOff',p.name);return ack({ok:true});
     }
     const permitted=()=>source==='mic'?grants(p).mic:grants(p).share&&(source==='screen'||p.tracks.has('screen'));
     const t=p.send;
     check(t&&permitted()&&!p.tracks.has(source));
     const producer=await t.produce({kind:source==='screen'?'video':'audio',rtpParameters:data.rtp});
     if(!current()||p.send!==t||!permitted()||p.tracks.has(source)){producer.close();throw Error('Publicação cancelada.');}
     p.tracks.set(source,producer);sync(r,source==='mic'?'micOn':source==='screen'?'shareOn':'audio',p.name);
     return ack({ok:{id:producer.id}});
    }
    const producerId=data.producer;
    check(typeof producerId==='string');
    if(op==='consume'){
     const owner=[...r.members.values()].find(v=>v!==p&&[...v.tracks.values()].some(t=>t.id===producerId));
     const t=p.recv;check(t&&owner&&!p.subs.has(producerId)&&rt.canConsume({producerId,rtpCapabilities:data.caps}));
     const sub=await t.consume({producerId,rtpCapabilities:data.caps,paused:true});
     if(!current()||p.recv!==t||p.subs.has(producerId)||!r.members.has(owner.uid)){sub.close();throw Error('Recepção cancelada.');}
     p.subs.set(producerId,sub);sub.on('producerclose',()=>p.subs.delete(producerId));
     return ack({ok:{id:sub.id,producerId,kind:sub.kind,rtpParameters:sub.rtpParameters}});
    }
    const sub=p.subs.get(producerId);check(sub);
    if(op==='play')await sub.resume();
    else if(op==='unwatch'){sub.close();p.subs.delete(producerId);}
    else throw Error('Operação inválida.');
    if(sub.kind==='video')sync(r,'viewers',p.name);
    ack({ok:true});
   }catch(e){ack({error:e instanceof Error&&/^(Sem |Canal |Você |Ocupado|Aguarde|Participante)/.test(e.message)?e.message:'Falha ao conectar mídia.'});}
  });
 });
 return {clean,close(){clearInterval(timer);worker?.close();}};
}
