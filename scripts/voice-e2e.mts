import {_electron} from 'playwright';
import {createSocialServer} from '../apps/api/src/server.ts';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

const authKey=randomUUID(),api=await createSocialServer({authKey}),base=await api.listen(0);
const apps=[],pages=[];
const u=['nebula_aster','nebula_luna','nebula_orion','nebula_vesper'];
try{
 for(const [i,user] of u.entries()){
  const app=await _electron.launch({args:['.','--use-fake-device-for-media-stream','--mute-audio','--nebula-instance=voice-e2e-'+i,'--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding'],env:{...process.env,NLAUNCHER_API_URL:base,NLAUNCHER_DEV_AUTH_KEY:authKey}});
  apps.push(app);console.log('Electron',i);
  app.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,100));});

  const page=await app.firstWindow({timeout:12000});pages.push(page);
  await page.waitForSelector('.sidebar');
  await page.evaluate(async user=>{
   const {MediaSession}=await import('/src/renderer/voice/media.ts');
   const api=window.nebula.social;
   window.events=[];
   api.onEvent(e=>events.push(e));
   await api.login(user);
   window.join=async(id,resume=false)=>{
    window.m=new MediaSession(id,window.nebula.voice.request,()=>{},()=>{});
    await m.open(resume);
   };
   window.signal=(id,op,args={})=>window.nebula.voice.request({id,op,...args});
   window.leave=async()=>{await m.call('leave');m.close();};
  },user);
 }
 const [a,b,c,d]=pages;
 const post=(path,body)=>a.evaluate(([p,v])=>window.nebula.social.request('POST',p,v),[path,body]);
 const join=(p,id)=>p.evaluate(id=>window.join(id),id);
 const leave=p=>p.evaluate(()=>window.leave());
 const observe=async(p,fn)=>p.waitForFunction(fn,null,{timeout:15000,polling:120});
 for(const uid of u.slice(1))api.run('INSERT INTO friendships VALUES(?,?,?)',u[0],uid,new Date().toISOString());
 const direct=(await post('/api/conversations/direct',{userId:u[1]})).id;
 await join(a,direct);
 await observe(b,()=>events.some(e=>e.event==='voice:ring'));
 await b.evaluate(id=>signal(id,'decline'),direct);
 await observe(a,()=>events.some(e=>e.event==='voice:end'));
 await a.evaluate(()=>m.close());
 await wait(3100);
 await join(a,direct);await join(b,direct);
 await assert.rejects(join(c,direct));
 const transmit=()=>a.evaluate(async()=>{
  const ctx=new AudioContext();await ctx.resume();
  const buffer=ctx.createBuffer(1,48000,48000),source=ctx.createBufferSource(),out=ctx.createMediaStreamDestination();
  const samples=buffer.getChannelData(0);for(let i=0;i<samples.length;i++)samples[i]=(Math.random()-.5)*.12;
  source.buffer=buffer;source.loop=true;source.connect(out);source.start();
  window.ctx=ctx;window.out=out;window.src=source;
  await m.publish('mic',out.stream.getAudioTracks()[0]);
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=240;
  const g=canvas.getContext('2d');
  window.animation=setInterval(()=>{g.fillStyle='rgb(22,190,'+Math.floor(Math.random()*120)+')';g.fillRect(0,0,320,240);},66);
  await m.publish('screen',canvas.captureStream(15).getVideoTracks()[0]);
  return [...m.producers.values()].map(x=>x.id);
 });
 const receive=async(p,tracks)=>{
  await p.evaluate(async([mic,screen])=>{
   const audio=await m.receive(mic),video=await m.receive(screen);
   const ctx=new AudioContext();await ctx.resume();window.an=ctx.createAnalyser();
   window.asrc=ctx.createMediaStreamSource(new MediaStream([audio]));asrc.connect(an);
   const off=ctx.createGain();off.gain.value=0;an.connect(off);off.connect(ctx.destination);
   window.el=new Audio();el.srcObject=new MediaStream([audio]);el.muted=true;await el.play();
   window.video=document.createElement('video');window.video.srcObject=new MediaStream([video]);window.video.muted=true;await window.video.play();
  },tracks);
  await wait(2000);
  console.log(await p.evaluate(async()=>{
    const buf=new Float32Array(an.fftSize);an.getFloatTimeDomainData(buf);
    const g=document.createElement('canvas').getContext('2d');g.drawImage(video,0,0);
    const result=[];for(const sub of m.consumers.values())for(const x of (await sub.getStats()).values())if(x.type==='inbound-rtp')result.push([x.kind,x.bytesReceived,x.framesDecoded,x.audioLevel]);
    return [Math.max(...buf),video.videoWidth,Array.from(g.getImageData(0,0,1,1).data),result,an.context.state];
  }));
  await observe(p,()=>{
   const buf=new Float32Array(an.fftSize);an.getFloatTimeDomainData(buf);
   const g=document.createElement('canvas').getContext('2d');g.drawImage(video,0,0);
   return buf.some(v=>Math.abs(v)>.004)&&g.getImageData(0,0,1,1).data[1]>150;
  });
  console.log('Áudio e vídeo decodificados',await p.evaluate(async()=>{
    const result=[];for(const sub of m.consumers.values())for(const x of (await sub.getStats()).values())if(x.type==='inbound-rtp')result.push([x.kind,x.bytesReceived,x.framesDecoded]);return result;
  }));
 };
 const stop=()=>a.evaluate(()=>{clearInterval(window.animation);ctx.close();m.stop('screen');m.stop('mic');});
 const ids=await transmit();await receive(b,ids);await stop();await leave(b);await a.evaluate(()=>m.close());
 await wait(3100);
 const group=(await post('/api/groups',{name:'Voz',userIds:u.slice(1)})).id;
 for(const p of pages)await join(p,group);
 const tracks=await transmit();
 await Promise.all(pages.slice(1).map(p=>receive(p,tracks)));
 await a.evaluate(target=>m.call('mute',{target}),u[1]);
 await assert.rejects(b.evaluate(target=>m.call('kick',{target}),u[0]));
 await stop();
 await d.evaluate(async()=>{m.close();await window.nebula.social.disconnect();await window.nebula.social.connect();});
 await d.evaluate(id=>join(id,true),group);
 await receive(d,await transmit());await stop();
 for(const p of [...pages].reverse())await leave(p);
 const server=await post('/api/servers',{name:'Voz',privacy:'public'});
 for(const p of pages.slice(1))await p.evaluate(id=>window.nebula.social.request('POST','/api/servers/'+id+'/join',{}),server.id);
 const channel=await post('/api/servers/'+server.id+'/channels',{name:'Sala',kind:'voice',capacity:2});
 await join(a,channel.id);await join(b,channel.id);await assert.rejects(join(c,channel.id));
 await receive(b,await transmit());await stop();await leave(b);await leave(a);
 const secret=await post('/api/servers/'+server.id+'/channels',{name:'Privado',kind:'voice',isPrivate:true});
 await assert.rejects(join(d,secret.id));
 await wait(3100);
 const btn=(page,name)=>page.getByRole('button',{name,exact:true});
 await a.evaluate(()=>window.nebula.social.request('GET','/api/me'));
 await btn(a,'Configurações').click();
 await a.locator('.audio-settings input[type=range]').last().fill('0');
 await a.locator('.audio-settings input[type=range]').last().press('ArrowRight');
 await a.reload();
 await btn(a,'Configurações').click();
 assert.equal(await a.locator('.audio-settings input[type=range]').last().inputValue(),'1');
 await btn(a,'Amigos').click();
 await a.locator('button[title=Ligar]').first().click({timeout:8000});
 const recipient=await Promise.race(pages.slice(1).map(async page=>{await btn(page,'Aceitar sem microfone').waitFor({timeout:10000});return page;}));
 await btn(recipient,'Aceitar sem microfone').click();
 await btn(a,'Ativar microfone').click({timeout:10000});
 await recipient.locator('audio').waitFor({state:'attached',timeout:10000});
 const volume=recipient.locator('input[title="Volume individual"]').first();
 await volume.fill('45');await volume.press('ArrowRight');
 await observe(recipient,()=>Math.abs(document.querySelector('audio')?.volume-.391)<.01);
 await btn(a,'Microfone ativo').click();
 await recipient.locator('audio').waitFor({state:'detached',timeout:8000});
 await a.locator('.hang').click();
 await recipient.locator('.voice-overlay section').waitFor({state:'detached',timeout:8000});
 console.log('OK: controles reais de microfone virtual, volume, persistência e saída');
 console.log('OK: quatro processos, DM, grupo, reconexão, capacidade e canal privado');
}finally{await api.close();
 await Promise.allSettled(apps.map(async app=>{
  const child=app.process();
  const killer=setTimeout(()=>{if(child.exitCode===null)child.kill();},4000);
  try{await app.close();}finally{clearTimeout(killer);}
 }));}
