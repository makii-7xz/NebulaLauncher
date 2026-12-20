import {Device,type types as M} from 'mediasoup-client';
export type Source='mic'|'screen'|'system';
export type Person={id:string;name:string;muted:boolean;away:boolean;canMute:boolean;canKick:boolean;tracks:Partial<Record<Source,string>>;viewers:string[]};
export type State={id:string;name:string;kind:string;self:string;people:Person[];mic:boolean;share:boolean;since:number;event:string;actor:string};
export type Signal=<T>(data:{id:string;op:string;[key:string]:unknown})=>Promise<T>;
export const defaults={input:'',output:'',gain:100,volume:85,threshold:3,ptt:false,key:'Space',noise:true,echo:true};
export type Prefs=typeof defaults;
export function settings():Prefs{
 try{return {...defaults,...JSON.parse(localStorage.getItem('voice.v1')||'{}')};}catch{return {...defaults};}
}
export function level(track:MediaStreamTrack,onLevel:(v:number)=>void,prefs?:Prefs){
 const ctx=new AudioContext(),input=ctx.createMediaStreamSource(new MediaStream([track]));
 const meter=ctx.createAnalyser(),gain=ctx.createGain(),dest=ctx.createMediaStreamDestination();
 meter.fftSize=1024;
 input.connect(meter);meter.connect(gain);gain.connect(dest);
 const data=new Float32Array(meter.fftSize);
 let pressed=false,last=0;
 gain.gain.value=0;
 const down=(e:KeyboardEvent)=>{if(e.code===prefs?.key&&!/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName))pressed=true;};
 const up=(e:KeyboardEvent)=>{if(e.code===prefs?.key)pressed=false;};
 const reset=()=>{pressed=false;};
 window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',reset);
 void ctx.resume();
 const timer=setInterval(()=>{
  meter.getFloatTimeDomainData(data);
  const rms=Math.sqrt(data.reduce((v,x)=>v+x*x,0)/data.length)*100;
  if(rms>=(prefs?.threshold??1))last=Date.now();
  const open=prefs?.ptt?pressed:Date.now()-last<270;
  gain.gain.value=open?(prefs?.gain??100)/100:0;
  onLevel(prefs?.ptt&&!pressed?0:rms);
 },75);
 return {track:dest.stream.getAudioTracks()[0],close(){
  clearInterval(timer);window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',reset);
  dest.stream.getTracks().forEach(t=>t.stop());void ctx.close();
 }};
}
export async function microphone(p:Prefs){
 return (await navigator.mediaDevices.getUserMedia({audio:{deviceId:p.input?{exact:p.input}:undefined,noiseSuppression:p.noise,echoCancellation:p.echo,autoGainControl:false},video:false})).getAudioTracks()[0];
}
export class MediaSession{
 device=new Device();
 send?:M.Transport;recv?:M.Transport;
 producers=new Map<Source,M.Producer>();
 consumers=new Map<string,M.Consumer>();
 closed=false;
 constructor(readonly id:string,readonly rpc:Signal,readonly update:()=>void,readonly status:(s:string)=>void){}
 call<T>(op:string,data:Record<string,unknown>={}){
  return this.rpc<T>({id:this.id,op,...data});
 }
 async open(resume=false){
  const info=await this.call<{caps:M.RtpCapabilities;iceServers:RTCIceServer[]}>(resume?'resume':'join');
  await this.device.load({routerRtpCapabilities:info.caps});
  for(const side of ['send','recv'] as const){
   if(this.closed)return;
   const opts=await this.call<M.TransportOptions>('transport',{side});
   if(this.closed)return;
   const options={...opts,iceServers:info.iceServers};
   const t=side==='send'?this.device.createSendTransport(options):this.device.createRecvTransport(options);
   this[side]=t;
   t.on('connect',({dtlsParameters},ok,fail)=>{this.call('connect',{side,dtls:dtlsParameters,transport:t.id}).then(()=>ok(),fail);});
   t.on('connectionstatechange',s=>{if(!this.closed)this.status(s);});
   if(side==='send')t.on('produce',({rtpParameters,appData},ok,fail)=>{
    this.call<{id:string}>('publish',{rtp:rtpParameters,source:appData.source}).then(ok,fail);
   });
  }
  this.update();
 }
 async publish(source:Source,track:MediaStreamTrack){
  if(!this.send||this.closed)throw Error('Chamada indisponível.');
  const producer=await this.send.produce({track,appData:{source},stopTracks:false,
   ...(source==='screen'?{encodings:[{maxBitrate:5500000}]}:{codecOptions:{opusDtx:true,opusStereo:source==='system'}})});
  if(this.closed||track.readyState==='ended'){producer.close();if(!this.closed)await this.call('stop',{source});return;}
  this.producers.set(source,producer);this.update();
 }
 stop(source:Source){
  this.producers.get(source)?.close();this.producers.delete(source);
  if(!this.closed)void this.call('stop',{source}).catch(()=>this.status('failed'));
  this.update();
 }
 async receive(producer:string){
  if(!this.recv||this.closed)return;
  const info=await this.call<M.ConsumerOptions>('consume',{producer,caps:this.device.rtpCapabilities});
  if(this.closed)return;
  const sub=await this.recv.consume(info);
  this.consumers.set(producer,sub);
  sub.on('transportclose',()=>this.consumers.delete(producer));
  await this.call('play',{producer});this.update();return sub.track;
 }
 drop(producer:string){
  const sub=this.consumers.get(producer);
  if(!sub)return;
  sub.close();this.consumers.delete(producer);
  if(!this.closed)void this.call('unwatch',{producer}).catch(()=>{});
 }
 close(){
  this.closed=true;this.send?.close();this.recv?.close();this.producers.clear();this.consumers.clear();
 }
}
