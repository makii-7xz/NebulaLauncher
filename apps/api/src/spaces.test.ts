import {afterEach,describe,expect,it} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {io,type Socket} from 'socket.io-client';
import {createSocialServer} from './server';

const key='spaces-integration-test-key';
const dirs:string[]=[];
const sockets:Socket[]=[];
afterEach(()=>{for(const s of sockets.splice(0))s.disconnect();for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});

describe('Nebula Spaces',()=>{
 it('mantém espaços, salas, inscrições, resultados e histórico entre sessões e reinícios',async()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'nebula-spaces-'));dirs.push(dir);
  const options={authKey:key,databasePath:path.join(dir,'social.sqlite'),attachmentDir:path.join(dir,'attachments')};
  let server=await createSocialServer(options);
  const tokens:Record<string,string>={};
  const send=async(method:'GET'|'POST'|'PATCH'|'PUT'|'DELETE',url:string,user:string,payload?:object)=>{
   const res=await server.app.inject({method,url,headers:{authorization:'Bearer '+tokens[user]},payload});
   expect(res.statusCode,res.body).toBeLessThan(300);return res.json();
  };
  try{
   for(const user of ['nebula_aster','nebula_luna','nebula_orion','nebula_vesper']){
    const res=await server.app.inject({method:'POST',url:'/api/auth/dev-session',headers:{'x-dev-auth':key},payload:{userId:user}});
    tokens[user]=res.json().token;
   }
   const a='nebula_aster',b='nebula_luna',c='nebula_orion',d='nebula_vesper';
   const request=await send('POST','/api/friends/requests',a,{userId:b});
   const requests=await send('GET','/api/friends/requests',b);
   await send('POST','/api/friends/requests/'+requests.received[0].id+'/accept',b,{});
   expect(request).toBeTruthy();
   const url=await server.listen(0);
   const socket=io(url,{auth:{token:tokens[b]},transports:['websocket']});sockets.push(socket);
   await new Promise<void>((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);});
   const created=await send('POST','/api/spaces',a,{name:'Clube Nebula',description:'Jogos em grupo',privacy:'public',rules:'Respeito',category:'Competitivo'});
   const sid=created.id as string;
   await send('PATCH','/api/spaces/'+sid,a,{name:'Clube Nebula',description:'Jogos em grupo',privacy:'private',rules:'Respeito',welcome:'',gameTag:'',visual:{primary:'#8B5CF6',secondary:'#171320',accent:'#C4A0FF',gradient:'linear'}});
   const notice=new Promise<unknown>(resolve=>socket.once('notification:new',resolve));
   await send('POST',`/api/spaces/${sid}/invitations`,a,{userId:b});
   expect(await notice).toMatchObject({type:'space-invite'});
   const home=await send('GET','/api/spaces',b);
   await send('POST','/api/spaces/invitations/'+home.invitations[0].id+'/accept',b,{});
   await send('PATCH','/api/spaces/'+sid,a,{name:'Clube Nebula',description:'Jogos em grupo',privacy:'public',rules:'Respeito',welcome:'',gameTag:'',visual:{primary:'#8B5CF6',secondary:'#171320',accent:'#C4A0FF',gradient:'linear'}});
   await send('POST',`/api/spaces/${sid}/join`,c,{});
   await send('POST',`/api/spaces/${sid}/join`,d,{});
   const room=await send('POST',`/api/spaces/${sid}/rooms`,a,{name:'Encontro',description:'Conversa',kind:'meeting',position:1});
   await new Promise<void>(resolve=>socket.emit('server:channel:join',sid,room.id,()=>resolve()));
   const message=new Promise<unknown>(resolve=>socket.once('server:message',resolve));
   await send('POST',`/api/servers/${sid}/channels/${room.id}/messages`,a,{body:'Olá, equipe'});
   expect(await message).toMatchObject({body:'Olá, equipe'});
   const start=new Date(Date.now()+3600000).toISOString();
   const common={title:'Partida',description:'Sessão em grupo',game:'Rocket League',image:'',startsAt:start,durationMinutes:60,capacity:2,requirements:'',status:'open'};
   const activity=await send('POST',`/api/spaces/${sid}/items`,a,{...common,kind:'activity'});
   await send('POST',`/api/spaces/${sid}/items`,a,{...common,kind:'event',title:'Encontro semanal'});
   const competition=await send('POST',`/api/spaces/${sid}/items`,a,{...common,kind:'competition',title:'Campeonato'});
   const enrollments=[];
   for(const user of [a,b,c])enrollments.push(await send('PUT',`/api/spaces/${sid}/items/${activity.id}/participation`,user,{join:true,reminderMinutes:15}));
   expect(enrollments.map(e=>e.participation)).toEqual(['confirmed','confirmed','waiting']);
   await send('PUT',`/api/spaces/${sid}/items/${activity.id}/participation`,a,{join:false});
   for(const user of [a,b])await send('PUT',`/api/spaces/${sid}/items/${competition.id}/participation`,user,{join:true});
   await send('POST',`/api/spaces/${sid}/items/${competition.id}/results`,a,{userId:b,points:12,evidence:'Placar da partida 1'});
   const results=await send('GET',`/api/spaces/${sid}/items/${competition.id}/results`,b);
   expect(results[0]).toMatchObject({userId:b,points:12,evidence:'Placar da partida 1'});
   await send('PUT',`/api/spaces/${sid}/favorite`,b,{favorite:true});
   const detail=await send('GET','/api/spaces/'+sid,c);
   expect(detail.rooms).toEqual(expect.arrayContaining([expect.objectContaining({id:room.id,kind:'meeting'})]));
   expect(detail.items).toEqual(expect.arrayContaining([expect.objectContaining({id:activity.id,participation:'confirmed'})]));
   expect(detail.history.length).toBeGreaterThan(0);
   socket.disconnect();await server.close();
   server=await createSocialServer(options);
   const reopened=await send('GET','/api/spaces/'+sid,b);
   expect(reopened.space.favorite).toBe(true);expect(reopened.items).toHaveLength(3);
   expect(await send('GET',`/api/servers/${sid}/channels/${room.id}/messages`,b)).toEqual(expect.arrayContaining([expect.objectContaining({body:'Olá, equipe'})]));
   await send('POST',`/api/spaces/${sid}/leave`,d,{});
   const community=await send('POST','/api/servers',a,{name:'Comunidade existente',privacy:'private'});
   await send('POST','/api/spaces',a,{serverId:community.id,rules:'Regras'});
   await send('DELETE','/api/spaces/'+community.id,a);
   expect((await send('GET','/api/servers/'+community.id,a)).name).toBe('Comunidade existente');
  }finally{await server.close();}
 },20000);
});
