import {createCipheriv,createDecipheriv,createHash,createPrivateKey,createPublicKey,generateKeyPairSync,randomBytes,sign,verify} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {request} from 'node:https';
import {createServer,type Server} from 'node:http';
import type {FastifyInstance} from 'fastify';

type Row=Record<string,unknown>;
type Presence={status:string;message:string;game:string|null;activeSince:string|null;lastActivity:string|null};
type Store={q:(sql:string,...args:(string|number|null)[])=>Row[];run:(sql:string,...args:(string|number|null)[])=>void;exec:(sql:string)=>unknown;notify:(id:string,type:string,data:unknown)=>void;emit:(id:string,event:string,data:unknown)=>void;presence:(id:string)=>Presence};
type Identity={key:string;fingerprint:string;username:string;displayName:string;endpoint:string};
type Envelope={payload:string;signature:string};
type Packet={v:1;from:Identity;to:string;eventId:string;kind:'request'|'accept'|'remove'|'message'|'presence'|'signal';body:string};
const digest=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const uid=()=>randomBytes(12).toString('hex');
const mirror=(fingerprint:string)=>'nebula_'+fingerprint;
function endpoint(value:unknown){
  if(typeof value!=='string'||value.length>250)throw Error('Endereço HTTPS inválido.');
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.port||!u.hostname.includes('.'))throw Error('Informe uma origem HTTPS pública, sem caminho ou porta.');
  return u.origin;
}
function identity(value:unknown):Identity{
  if(!value||typeof value!=='object')throw Error('Identidade inválida.');
  const i=value as Identity;
  if(typeof i.key!=='string'||i.key.length>256||typeof i.username!=='string'||!/^[-\w.]{1,64}$/.test(i.username)||typeof i.displayName!=='string'||!i.displayName.trim()||i.displayName.length>80)throw Error('Identidade inválida.');
  const key=createPublicKey({key:Buffer.from(i.key,'base64'),format:'der',type:'spki'});
  if(key.asymmetricKeyType!=='ed25519'||digest(key.export({format:'der',type:'spki'}))!==i.fingerprint)throw Error('Chave inválida.');
  return {...i,endpoint:endpoint(i.endpoint)};
}
function unpack(raw:unknown):{value:unknown;envelope:Envelope}{
  if(!raw||typeof raw!=='object')throw Error('Envelope inválido.');
  const e=raw as Envelope;
  if(typeof e.payload!=='string'||e.payload.length>90000||typeof e.signature!=='string'||e.signature.length>100)throw Error('Envelope inválido.');
  return {value:JSON.parse(Buffer.from(e.payload,'base64url').toString('utf8')),envelope:e};
}
function authenticated(raw:unknown,invite=false){
  const {value,envelope}=unpack(raw);
  const from=identity(invite?value:(value as Packet)?.from);
  if(!verify(null,Buffer.from(envelope.payload,'base64url'),createPublicKey({key:Buffer.from(from.key,'base64'),format:'der',type:'spki'}),Buffer.from(envelope.signature,'base64url')))throw Error('Assinatura inválida.');
  return {value,from};
}
async function deliver(origin:string,envelope:Envelope){
  const u=new URL(endpoint(origin));
  const addresses=await lookup(u.hostname,{all:true,family:4});
  const publicIp=(ip:string)=>{const [a,b,c]=ip.split('.').map(Number);return a!==0&&a!==10&&a!==127&&a<224&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&b===168)&&!(a===100&&b>=64&&b<=127)&&!(a===198&&(b===18||b===19))&&!(a===192&&b===0)&&!(a===192&&b===2)&&!(a===198&&b===51&&c===100)&&!(a===203&&b===0&&c===113);};
  if(!addresses.length||addresses.some(x=>!publicIp(x.address)))throw Error('O endereço precisa apontar para um IP público.');
  const body=JSON.stringify(envelope);
  await new Promise<void>((resolve,reject)=>{
    const req=request({hostname:u.hostname,path:'/federation/v1/inbox',method:'POST',family:4,headers:{'content-type':'application/json','content-length':Buffer.byteLength(body)},lookup:(_host,_opts,cb)=>cb(null,addresses[0].address,4),timeout:12000},res=>{res.resume();res.on('end',()=>res.statusCode===200?resolve():reject(Error('O servidor remoto recusou a operação.')));});
    req.on('timeout',()=>req.destroy(Error('Tempo de conexão esgotado.')));req.on('error',reject);req.end(body);
  });
}

export function registerFederation(app:FastifyInstance,s:Store,options:{vaultKey:Buffer;port?:number;send?:typeof deliver}){
  if(options.vaultKey.length!==32)throw Error('Chave do cofre inválida.');
  function encrypt(value:string){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',options.vaultKey,iv);const bytes=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64');}
  function decrypt(value:string){const b=Buffer.from(value,'base64'),cipher=createDecipheriv('aes-256-gcm',options.vaultKey,b.subarray(0,12));cipher.setAuthTag(b.subarray(12,28));return Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]).toString('utf8');}
  const {q,run}=s,send=options.send??deliver;
  const presenceCache=new Map<string,{at:number;value:Presence}>(),lastPresence=new Map<string,number>();
  s.exec(`CREATE TABLE IF NOT EXISTS federation_settings(owner TEXT PRIMARY KEY,endpoint TEXT NOT NULL,private_key TEXT NOT NULL,public_key TEXT NOT NULL,fingerprint TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS federation_peers(owner TEXT NOT NULL,remote_id TEXT NOT NULL,identity TEXT NOT NULL,PRIMARY KEY(owner,remote_id));
    CREATE TABLE IF NOT EXISTS federation_received(owner TEXT NOT NULL,remote_id TEXT NOT NULL,event_id TEXT NOT NULL,PRIMARY KEY(owner,remote_id,event_id));
    CREATE TABLE IF NOT EXISTS federation_outbox(owner TEXT NOT NULL,remote_id TEXT NOT NULL,event_id TEXT NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(owner,remote_id,event_id));`);
  function local(owner:string):Identity{
    const row=q('SELECT * FROM federation_settings WHERE owner=?',owner)[0];
    const user=q('SELECT username,display_name AS displayName FROM users WHERE id=?',owner)[0];
    if(!row||!user||!row.endpoint)throw Error('Configure seu endereço público primeiro.');
    return {key:String(row.public_key),fingerprint:String(row.fingerprint),username:String(user.username),displayName:String(user.displayName),endpoint:String(row.endpoint)};
  }
  function seal(owner:string,value:unknown):Envelope{
    const row=q('SELECT private_key FROM federation_settings WHERE owner=?',owner)[0];if(!row)throw Error('Identidade local ausente.');
    const bytes=Buffer.from(JSON.stringify(value));return {payload:bytes.toString('base64url'),signature:sign(null,bytes,createPrivateKey(decrypt(String(row.private_key)))).toString('base64url')};
  }
  function peer(owner:string,remote:string):Identity|undefined{const row=q('SELECT identity FROM federation_peers WHERE owner=? AND remote_id=?',owner,remote)[0];return row?JSON.parse(String(row.identity)):undefined;}
  function remember(owner:string,i:Identity){
    const rid=mirror(i.fingerprint);
    if(!q('SELECT id FROM users WHERE id=?',rid).length)run('INSERT INTO users VALUES(?,?,?,?)',rid,'peer_'+i.fingerprint.slice(0,48),i.displayName,new Date().toISOString());
    run('INSERT OR REPLACE INTO federation_peers VALUES(?,?,?)',owner,rid,JSON.stringify(i));return rid;
  }
  function queue(owner:string,remote:string,eventId:string,kind:Packet['kind'],body=''){
    if(q('SELECT 1 FROM federation_received WHERE owner=? AND remote_id=? AND event_id=?',owner,remote,'sent:'+eventId).length)return;
    run('INSERT OR IGNORE INTO federation_outbox VALUES(?,?,?,?,?)',owner,remote,eventId,kind,body);
  }
  function remove(owner:string,remote:string){
    if(!peer(owner,remote))return;
    run('DELETE FROM federation_outbox WHERE owner=? AND remote_id=?',owner,remote);
    queue(owner,remote,'remove:'+uid(),'remove');
    run("DELETE FROM federation_received WHERE owner=? AND remote_id=? AND (event_id='accepted-local' OR event_id LIKE 'sent:accept:%')",owner,remote);
    void flush().catch(()=>{});
  }
  async function receive(raw:unknown){
    const {value,from}=authenticated(raw);const p=value as Packet;
    if(p.v!==1||!['request','accept','remove','message','presence','signal'].includes(p.kind)||typeof p.eventId!=='string'||!/^[-\w:]{1,120}$/.test(p.eventId)||typeof p.body!=='string'||p.body.length>(p.kind==='signal'?60000:4000)||typeof p.to!=='string'||!/^[a-f0-9]{64}$/.test(p.to))throw Error('Evento inválido.');
    const row=q('SELECT owner FROM federation_settings WHERE fingerprint=?',p.to)[0];if(!row)throw Error('Destinatário inválido.');
    const owner=String(row.owner),rid=mirror(from.fingerprint),stamp=new Date().toISOString();
    if(q('SELECT 1 FROM blocks WHERE (owner_id=? AND target_id=?) OR (owner_id=? AND target_id=?)',owner,rid,rid,owner).length){if(p.kind==='remove')return;throw Error('Contato bloqueado.');}
    if(q('SELECT 1 FROM federation_received WHERE owner=? AND remote_id=? AND event_id=?',owner,rid,p.eventId).length)return;
    const known=peer(owner,rid);
    if(p.kind==='remove'&&!known)return;
    if(p.kind!=='request'&&!known)throw Error('Contato desconhecido.');
    if(p.kind==='signal'){
      const pair=[owner,rid].sort();if(!q('SELECT 1 FROM friendships WHERE a=? AND b=?',...pair).length)throw Error('Sem amizade.');
      const signal=validateSignal(JSON.parse(p.body));run('INSERT OR IGNORE INTO federation_received VALUES(?,?,?)',owner,rid,p.eventId);s.emit(owner,'federation:signal',{from:rid,signal});return;
    }
    if(p.kind==='presence'){
      const pair=[owner,rid].sort();if(!q('SELECT 1 FROM friendships WHERE a=? AND b=?',...pair).length)throw Error('Sem amizade.');
      const data=JSON.parse(p.body) as Presence;
      if(!['online','away','busy','offline'].includes(data.status)||typeof data.message!=='string'||data.message.length>120||!(data.game===null||typeof data.game==='string'&&data.game.length<=120))throw Error('Presença inválida.');
      const value={status:data.status,message:data.message,game:data.game,activeSince:typeof data.activeSince==='string'?data.activeSince.slice(0,40):null,lastActivity:typeof data.lastActivity==='string'?data.lastActivity.slice(0,40):null};
      presenceCache.set(owner+':'+rid,{at:Date.now(),value});s.emit(owner,'presence:changed',{userId:rid,...value});return;
    }
    if(p.kind==='request'){
      remember(owner,from);
      const pair=[owner,rid].sort();
      if(!q('SELECT 1 FROM friendships WHERE a=? AND b=?',...pair).length&&!q('SELECT 1 FROM friend_requests WHERE from_id=? AND to_id=?',rid,owner).length){
        run('INSERT OR IGNORE INTO friend_requests VALUES(?,?,?,?)',uid(),rid,owner,stamp);s.notify(owner,'friend-request',{user:{id:rid,username:from.username,displayName:from.displayName}});
      }
    }else if(p.kind==='accept'){
      const pair=[owner,rid].sort();
      if(!q('SELECT 1 FROM friend_requests WHERE from_id=? AND to_id=?',owner,rid).length&&!q('SELECT 1 FROM friendships WHERE a=? AND b=?',...pair).length)throw Error('Solicitação inexistente.');
      run('DELETE FROM friend_requests WHERE from_id=? AND to_id=?',owner,rid);run('INSERT OR IGNORE INTO friendships VALUES(?,?,?)',...pair,stamp);s.notify(owner,'friend-accepted',{user:{id:rid,displayName:from.displayName}});
    }else if(p.kind==='remove'){
      const pair=[owner,rid].sort();run('DELETE FROM friendships WHERE a=? AND b=?',...pair);run('DELETE FROM friend_requests WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)',owner,rid,rid,owner);
    }else{
      const pair=[owner,rid].sort();if(!q('SELECT 1 FROM friendships WHERE a=? AND b=?',...pair).length||!p.body.trim()||!/^msg:[a-f0-9]{24}$/.test(p.eventId))throw Error('Mensagem não autorizada.');
      let cid=String(q("SELECT c.id FROM conversations c JOIN members a ON a.conversation_id=c.id JOIN members b ON b.conversation_id=c.id WHERE c.kind='direct' AND a.user_id=? AND b.user_id=?",owner,rid)[0]?.id??'');
      if(!cid){cid=uid();run('INSERT INTO conversations VALUES(?,?,?,?)',cid,'direct',null,stamp);for(const id of pair)run('INSERT INTO members VALUES(?,?,?,?)',cid,id,'member',stamp);}
      const mid=p.eventId.slice(4);
      if(q('SELECT 1 FROM messages WHERE id=?',mid).length)throw Error('Identificador duplicado.');
      run('INSERT INTO messages(id,conversation_id,sender_id,body,created_at) VALUES(?,?,?,?,?)',mid,cid,rid,p.body,stamp);
      const message={id:mid,conversationId:cid,senderId:rid,username:from.username,displayName:from.displayName,body:p.body,createdAt:stamp,editedAt:null,deleted:0,pinned:0,attachment:null,replyTo:null};
      s.emit(owner,'conversation:message',message);s.notify(owner,'message',{conversationId:cid,message});
    }
    run('INSERT OR IGNORE INTO federation_received VALUES(?,?,?)',owner,rid,p.eventId);
  }
  let server:Server|undefined;
  const retries=new Map<string,{count:number;after:number}>();
  async function flush(){
    if(flushing)return;flushing=true;
    try{
      // Derive outbound events only from local, authorized social records.
      for(const row of q('SELECT owner,remote_id FROM federation_peers')){
        const owner=String(row.owner),rid=String(row.remote_id);
        const req=q('SELECT id FROM friend_requests WHERE from_id=? AND to_id=?',owner,rid)[0];
        if(req)queue(owner,rid,'request:'+req.id,'request');
        const incoming=q('SELECT id FROM friend_requests WHERE from_id=? AND to_id=?',rid,owner)[0];
        const pair=[owner,rid].sort();
        if(!incoming&&q('SELECT 1 FROM friendships WHERE a=? AND b=?',...pair).length){
          const marker='accept:'+digest(pair.join(':')).slice(0,32);
          if(!q('SELECT 1 FROM federation_received WHERE owner=? AND remote_id=? AND event_id=?',owner,rid,'accepted-local').length){queue(owner,rid,marker,'accept');run('INSERT OR IGNORE INTO federation_received VALUES(?,?,?)',owner,rid,'accepted-local');}
          for(const m of q("SELECT m.id,m.body FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN members a ON a.conversation_id=c.id AND a.user_id=? JOIN members b ON b.conversation_id=c.id AND b.user_id=? WHERE c.kind='direct' AND m.sender_id=? AND m.deleted=0 AND m.body<>''",owner,rid,owner))queue(owner,rid,'msg:'+m.id,'message',String(m.body));
          const key=owner+':'+rid,remote=peer(owner,rid);
          if(remote&&Date.now()-(lastPresence.get(key)??0)>30000){
            lastPresence.set(key,Date.now());
            try{const packet:Packet={v:1,from:local(owner),to:remote.fingerprint,eventId:'presence:'+uid(),kind:'presence',body:JSON.stringify(s.presence(owner))};void send(remote.endpoint,seal(owner,packet)).catch(()=>{});}catch{/* Presence expires locally if the peer is unreachable. */}
          }
        }
      }
      for(const row of q('SELECT * FROM federation_outbox LIMIT 100')){
        const retryKey=String(row.owner)+':'+String(row.remote_id),retry=retries.get(retryKey);
        if(retry&&retry.after>Date.now())continue;
        try{
          const owner=String(row.owner),rid=String(row.remote_id),remote=peer(owner,rid);if(!remote)continue;
          const packet:Packet={v:1,from:local(owner),to:remote.fingerprint,eventId:String(row.event_id),kind:row.kind as Packet['kind'],body:String(row.body)};
          await send(remote.endpoint,seal(owner,packet));run('DELETE FROM federation_outbox WHERE owner=? AND remote_id=? AND event_id=?',owner,rid,packet.eventId);
          run('INSERT OR IGNORE INTO federation_received VALUES(?,?,?)',owner,rid,'sent:'+packet.eventId);
          retries.delete(retryKey);
        }catch{const count=(retry?.count??0)+1;retries.set(retryKey,{count,after:Date.now()+Math.min(300000,5000*2**Math.min(count,6))});}
      }
    }finally{flushing=false;}
  }
  let flushing=false;
  function validateSignal(value:unknown){
    if(!value||typeof value!=='object')throw Error('Sinal inválido.');
    const x=value as {callId?:unknown;type?:unknown;data?:unknown};
    if(typeof x.callId!=='string'||! /^[a-f0-9-]{36}$/.test(x.callId)||typeof x.type!=='string'||!['ring','accept','reject','offer','answer','ice','hangup'].includes(x.type))throw Error('Sinal inválido.');
    if((x.type==='offer'||x.type==='answer')&&(typeof x.data!=='string'||x.data.length>50000))throw Error('SDP inválido.');
    if(x.type==='ice'&&(typeof x.data!=='string'||x.data.length>2000))throw Error('ICE inválido.');
    return {callId:x.callId,type:x.type,data:typeof x.data==='string'?x.data:''};
  }
  app.get('/api/federation/invite',async(req:any,reply)=>{try{const i=local(req.user.id);return {invite:Buffer.from(JSON.stringify(seal(req.user.id,i))).toString('base64url')};}catch{return reply.code(400).send({error:'Configure seu endereço público primeiro.'});}});
  app.get('/api/federation/status',async(req:any)=>({
    configured:!!q('SELECT 1 FROM federation_settings WHERE owner=?',req.user.id).length,
    listening:listener.listening,
    pending:Number(q('SELECT COUNT(*) AS count FROM federation_outbox WHERE owner=?',req.user.id)[0]?.count??0),
    retrying:[...retries.keys()].filter(k=>k.startsWith(req.user.id+':')).length
  }));
  app.put('/api/federation/settings',async(req:any,reply)=>{try{
    const origin=endpoint(req.body?.endpoint),owner=req.user.id;
    const existing=q('SELECT owner FROM federation_settings WHERE owner=?',owner)[0];
    if(existing)run('UPDATE federation_settings SET endpoint=? WHERE owner=?',origin,owner);
    else{const keys=generateKeyPairSync('ed25519'),pub=keys.publicKey.export({format:'der',type:'spki'});run('INSERT INTO federation_settings VALUES(?,?,?,?,?)',owner,origin,encrypt(keys.privateKey.export({format:'pem',type:'pkcs8'}).toString()),pub.toString('base64'),digest(pub));}
    return {ok:true};
  }catch{return reply.code(400).send({error:'Informe um endereço HTTPS público válido.'});}});
  app.post('/api/federation/connect',async(req:any,reply)=>{try{
    if(typeof req.body?.invite!=='string'||req.body.invite.length>18000)throw Error();
    const raw=JSON.parse(Buffer.from(req.body.invite,'base64url').toString('utf8'));
    const {from}=authenticated(raw,true),owner=req.user.id;
    if(local(owner).fingerprint===from.fingerprint)throw Error();
    const rid=remember(owner,from);
    if(q('SELECT 1 FROM blocks WHERE owner_id=? AND target_id=?',owner,rid).length)throw Error();
    const pair=[owner,rid].sort();if(q('SELECT 1 FROM friendships WHERE a=? AND b=?',...pair).length)throw Error();
    if(!q('SELECT 1 FROM friend_requests WHERE from_id=? AND to_id=?',owner,rid).length){const id=uid();run('INSERT INTO friend_requests VALUES(?,?,?,?)',id,owner,rid,new Date().toISOString());queue(owner,rid,'request:'+id,'request');}
    void flush().catch(()=>{});return {ok:true};
  }catch{return reply.code(400).send({error:'Convite inválido ou contato indisponível.'});}});
  app.post('/api/federation/signal',async(req:any,reply)=>{try{
    const owner=String(req.user.id),rid=String(req.body?.userId??''),remote=peer(owner,rid),pair=[owner,rid].sort();
    if(!remote||!q('SELECT 1 FROM friendships WHERE a=? AND b=?',...pair).length||q('SELECT 1 FROM blocks WHERE (owner_id=? AND target_id=?) OR (owner_id=? AND target_id=?)',owner,rid,rid,owner).length)throw Error();
    const signal=validateSignal(req.body?.signal),packet:Packet={v:1,from:local(owner),to:remote.fingerprint,eventId:'signal:'+uid(),kind:'signal',body:JSON.stringify(signal)};
    await send(remote.endpoint,seal(owner,packet));return {ok:true};
  }catch{return reply.code(503).send({error:'Não foi possível conectar ao amigo para a chamada.'});}});
  // This listener exposes only signed federation traffic. Put it behind HTTPS.
  const limits=new Map<string,{n:number;until:number}>();
  server=createServer((req,res)=>{
    if(req.method!=='POST'||req.url!=='/federation/v1/inbox'){res.writeHead(404).end();return;}
    const ip=req.socket.remoteAddress??'unknown',now=Date.now();let rate=limits.get(ip);
    if(!rate||rate.until<=now){if(limits.size>1000)limits.clear();rate={n:0,until:now+60000};limits.set(ip,rate);}
    if(++rate.n>120){res.writeHead(429).end();return;}
    let size=0;const chunks:Buffer[]=[];
    req.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>100000){req.destroy();return;}chunks.push(chunk);});
    req.on('end',()=>{void (async()=>{try{await receive(JSON.parse(Buffer.concat(chunks).toString()));res.writeHead(200).end('ok');}catch{res.writeHead(400).end('invalid');}})();});
  });
  const listener=server;listener.on('error',()=>{});listener.listen(options.port??4318,'127.0.0.1');
  const timer=setInterval(()=>void flush().catch(()=>{}),5000);timer.unref();
  return {flush,remove,presence:(owner:string,remote:string)=>{const p=presenceCache.get(owner+':'+remote);return p&&Date.now()-p.at<90000?p.value:undefined;},address:()=>listener.address(),close(){clearInterval(timer);listener.close();}};
}
