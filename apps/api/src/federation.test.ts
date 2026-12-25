import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {describe,expect,it,vi} from 'vitest';
import {createSocialServer} from './server';

describe('federação entre servidores locais',()=>{
 it('troca convites, amizade e mensagens assinadas entre dois bancos',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'nebula-fed-'));
  type Node=Awaited<ReturnType<typeof createSocialServer>>;
  let a:Node|undefined,b:Node|undefined;
  const send=async(origin:string,envelope:unknown)=>{
   const node=origin==='https://alice.example.com'?a:b;
   const address=node?.federation?.address();if(!address||typeof address==='string')throw Error('Servidor indisponível.');
   const response=await fetch(`http://127.0.0.1:${address.port}/federation/v1/inbox`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(envelope)});
   if(!response.ok)throw Error('Envelope recusado.');
  };
  async function create(name:string){
   const n=await createSocialServer({authKey:'',production:true,localOnly:true,databasePath:path.join(dir,name+'.sqlite'),attachmentDir:path.join(dir,name),discordRedirectUri:'http://127.0.0.1:4317/api/auth/discord/callback',federationKey:randomBytes(32),federationPort:0,federationSend:send});
   const id='nebula_'+name,token=randomBytes(32).toString('hex'),now=new Date().toISOString();
   n.run('INSERT INTO users VALUES(?,?,?,?)',id,name,name,now);
   n.run('INSERT INTO sessions VALUES(?,?,?)',createHash('sha256').update(token).digest('hex'),id,new Date(Date.now()+600000).toISOString());
   return {n,token};
  }
  const api=async(n:Node,token:string,method:'GET'|'POST'|'PUT'|'DELETE',url:string,payload?:unknown)=>{
   const res=await n.app.inject({method,url,headers:{host:'127.0.0.1:4317',authorization:'Bearer '+token},...(payload===undefined?{}:{payload:payload as object})});
   return {status:res.statusCode,data:res.json()};
  };
  try{
   const alice=await create('alice');a=alice.n;const bob=await create('bob');b=bob.n;
   await vi.waitFor(()=>{expect(a!.federation!.address()).toBeTruthy();expect(b!.federation!.address()).toBeTruthy();});
   expect((await api(a,alice.token,'PUT','/api/federation/settings',{endpoint:'https://alice.example.com'})).status).toBe(200);
   expect((await api(b,bob.token,'PUT','/api/federation/settings',{endpoint:'https://bob.example.com'})).status).toBe(200);
   const invite=(await api(b,bob.token,'GET','/api/federation/invite')).data.invite;
   expect((await api(a,alice.token,'POST','/api/federation/connect',{invite:'invalid'})).status).toBe(400);
   expect((await api(a,alice.token,'POST','/api/federation/connect',{invite})).status).toBe(200);
   await vi.waitFor(async()=>{await a!.federation!.flush();expect((await api(b!,bob.token,'GET','/api/friends/requests')).data.received).toHaveLength(1);},{timeout:15000});
   const request=(await api(b,bob.token,'GET','/api/friends/requests')).data.received[0];
   expect((await api(b,bob.token,'POST',`/api/friends/requests/${request.id}/accept`,{})).status).toBe(200);
   await vi.waitFor(async()=>{await b!.federation!.flush();expect((await api(a!,alice.token,'GET','/api/friends')).data).toHaveLength(1);},{timeout:15000});
   const friend=(await api(a,alice.token,'GET','/api/friends')).data[0];
   const conversation=(await api(a,alice.token,'POST','/api/conversations/direct',{userId:friend.id})).data.id;
   expect((await api(a,alice.token,'POST',`/api/conversations/${conversation}/messages`,{body:'Olá de outro computador'})).status).toBe(200);
   await vi.waitFor(async()=>{await a!.federation!.flush();expect(b!.q('SELECT body FROM messages WHERE body=?','Olá de outro computador')).toHaveLength(1);},{timeout:15000});
   expect((await api(a,alice.token,'POST','/api/federation/signal',{userId:friend.id,signal:{callId:randomUUID(),type:'ring'}})).status).toBe(200);
   expect((await api(a,alice.token,'POST','/api/federation/signal',{userId:'nebula_unknown',signal:{callId:randomBytes(16).toString('hex'),type:'ring'}})).status).toBe(503);
   expect((await api(a,alice.token,'DELETE','/api/friends/'+friend.id)).status).toBe(200);
   await vi.waitFor(async()=>{await a!.federation!.flush();expect((await api(b!,bob.token,'GET','/api/friends')).data).toHaveLength(0);},{timeout:15000});
  }finally{await a?.close();await b?.close();await rm(dir,{recursive:true,force:true});}
 },40000);
});
