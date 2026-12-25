import { app, dialog, shell, safeStorage, type BrowserWindow } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { io, type Socket } from 'socket.io-client';
import type { SocialEvent, SocialStatus, SocialUser, SocialMessage } from '../../../../packages/shared/src/index';
import { socialTransportError } from './social-errors';
import {sendWindowEvent} from './window-events';

declare const __NEBULA_API_URL__: string;
let base = app.isPackaged ? (__NEBULA_API_URL__ || 'http://127.0.0.1:4317') : (process.env.NLAUNCHER_API_URL ?? 'http://127.0.0.1:4317');
export function setLocalServiceAvailable(available:boolean){if(app.isPackaged&&!__NEBULA_API_URL__)base=available?'http://127.0.0.1:4317':'';}
const key = app.isPackaged ? '' : (process.env.NLAUNCHER_DEV_AUTH_KEY ?? '');
const allowed = new Set(['GET /api/library','GET /api/library/friends','PUT /api/library','GET /api/me','POST /api/auth/logout','GET /api/users/search','GET /api/friends','GET /api/friends/requests','POST /api/friends/requests','POST /api/friends/requests/:id/:action','DELETE /api/friends/:userId','GET /api/blocks','POST /api/blocks/:userId','DELETE /api/blocks/:userId','GET /api/conversations','POST /api/conversations/direct','POST /api/groups','PATCH /api/groups/:id','POST /api/groups/:id/members','DELETE /api/groups/:id/members/:userId','GET /api/conversations/:id/messages','GET /api/conversations/:id/messages/search','POST /api/conversations/:id/messages','PATCH /api/messages/:id','DELETE /api/messages/:id','POST /api/messages/:id/pin','POST /api/messages/:id/reactions','POST /api/conversations/:id/read','POST /api/presence','GET /api/notifications','POST /api/notifications/:id/read','GET /api/preferences','PUT /api/preferences','POST /api/reports','GET /api/servers','GET /api/servers/:id','POST /api/servers','PATCH /api/servers/:id','POST /api/servers/:id/assets','DELETE /api/servers/:id','POST /api/servers/:id/transfer','POST /api/servers/:id/join','POST /api/servers/:id/leave','GET /api/servers/:id/members','GET /api/servers/:id/audit','GET /api/servers/:id/moderation','GET /api/servers/:id/reports','POST /api/servers/:id/reports','PATCH /api/servers/:id/reports/:reportId','GET /api/servers/:id/bans','GET /api/servers/:id/roles','POST /api/servers/:id/roles','PATCH /api/servers/:id/roles/:roleId','DELETE /api/servers/:id/roles/:roleId','PUT /api/servers/:id/members/:userId/roles','POST /api/servers/:id/categories','PATCH /api/servers/:id/categories/:categoryId','DELETE /api/servers/:id/categories/:categoryId','POST /api/servers/:id/channels','PATCH /api/servers/:id/channels/:channelId','DELETE /api/servers/:id/channels/:channelId','PUT /api/servers/:id/channels/:channelId/permissions/:roleId','GET /api/servers/:id/channels/:channelId/permissions','POST /api/servers/:id/invites','GET /api/servers/:id/invites','DELETE /api/servers/:id/invites/:code','POST /api/invites/:code/accept','GET /api/servers/:id/channels/:channelId/messages','GET /api/servers/:id/channels/:channelId/messages/search','GET /api/servers/:id/channels/:channelId/attachments/:key','POST /api/servers/:id/channels/:channelId/messages','PATCH /api/servers/:id/messages/:messageId','DELETE /api/servers/:id/messages/:messageId','POST /api/servers/:id/messages/:messageId/pin','POST /api/servers/:id/messages/:messageId/reactions','POST /api/servers/:id/channels/:channelId/threads','GET /api/servers/:id/channels/:channelId/threads','POST /api/servers/:id/members/:userId/kick','POST /api/servers/:id/members/:userId/ban','POST /api/servers/:id/members/:userId/unban','POST /api/servers/:id/members/:userId/mute','POST /api/servers/:id/members/:userId/warn','GET /api/discovery/servers']);
function isAllowed(method: string, route: string) { if((method==='GET'&&route==='/api/ai/status')||(method==='POST'&&route==='/api/ai/respond'))return true; if(method==='GET'&&(/^\/api\/conversations\/[a-f0-9]{24}\/attachments\/[a-f0-9]{24}\.(png|jpg|jpeg|webp|gif|pdf|txt|zip)$/.test(route)||/^\/api\/servers\/[a-f0-9]{24}\/channels\/[a-f0-9]{24}\/attachments\/[a-f0-9]{24}\.(png|jpg|jpeg|webp|gif|pdf|txt|zip)$/.test(route)||/^\/api\/servers\/[a-f0-9]{24}\/assets\/[a-f0-9]{24}\.(png|jpg|jpeg|webp|gif)$/.test(route)))return true;const m=route.split('?')[0].split('/'); if(/^\/api\/servers\/[a-f0-9]{24}\//.test(route)){const normalized=m.map(x=>/^[a-f0-9]{24}$/.test(x)?':id':/^nebula_[a-z0-9_-]+$/i.test(x)?':userId':x).join('/');for(const spec of allowed)if(spec.replace(/:(channelId|categoryId|roleId|messageId|reportId)/g,':id')===method+' '+normalized)return true;}const r=m.map(x=>x.length===24&&/^[a-f0-9]+$/.test(x)?':id':x.startsWith('nebula_')?':userId':x).join('/'); return allowed.has(`${method} ${r}`) || (method==='GET'&&route.startsWith('/api/users/search?')); }
for(const route of [
  'GET /api/spaces','POST /api/spaces','GET /api/spaces/:id','PATCH /api/spaces/:id','DELETE /api/spaces/:id',
  'PUT /api/spaces/:id/favorite','POST /api/spaces/:id/join','POST /api/spaces/:id/leave',
  'POST /api/spaces/:id/invitations','POST /api/spaces/invitations/:id/accept','POST /api/spaces/invitations/:id/decline',
  'POST /api/spaces/:id/rooms','PATCH /api/spaces/:id/rooms/:id','DELETE /api/spaces/:id/rooms/:id',
  'POST /api/spaces/:id/items','PATCH /api/spaces/:id/items/:id','PUT /api/spaces/:id/items/:id/participation',
  'GET /api/spaces/:id/items/:id/participants','GET /api/spaces/:id/items/:id/results','POST /api/spaces/:id/items/:id/results'
])allowed.add(route);
for(const route of [
  'GET /api/progression','GET /api/progression/history','PUT /api/progression/preferences','PUT /api/progression/achievements','PUT /api/progression/cosmetics','GET /api/progression/rankings',
  'GET /api/progression/platforms','GET /api/progression/platforms/steam','POST /api/progression/platforms/steam','DELETE /api/progression/platforms/steam'
])allowed.add(route);
for(const route of ['GET /api/federation/invite','GET /api/federation/status','PUT /api/federation/settings','POST /api/federation/connect','POST /api/federation/signal'])allowed.add(route);
class SessionExpired extends Error {}
export class SocialService {
  currentIdentityId(){return this.token ? this.user?.id ?? null : null;}
  private token: string | null = null; private user: SocialUser | null = null; private socket: Socket | null = null;
  constructor(private getWindow: () => BrowserWindow | undefined) { this.load(); }
  private file(){return path.join(app.getPath('userData'),'social-session.bin');}
  private load(){try{if(safeStorage.isEncryptionAvailable()){const raw=readFileSync(this.file());const value=JSON.parse(safeStorage.decryptString(raw));this.token=value.token??null;this.user=value.user??null;}}catch{this.token=null;this.user=null;}}
  private save(){if(!safeStorage.isEncryptionAvailable()||!this.token||!this.user)return;mkdirSync(app.getPath('userData'),{recursive:true});writeFileSync(this.file(),safeStorage.encryptString(JSON.stringify({token:this.token,user:this.user})));}
  async status():Promise<SocialStatus>{let connected=false,voiceAvailable:boolean|undefined;if(this.token)try{const user=await this.request<SocialUser>('GET','/api/me');this.user=user;if(!this.socket||(!this.socket.connected&&!this.socket.active))void this.connect();connected=this.socket?.connected??false;try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(3000),redirect:'error'});if(r.ok){const health=await r.json() as {voice?:boolean};voiceAvailable=health.voice;}}catch{/* Keep the existing session if the health check fails. */}}catch(e){if(e instanceof SessionExpired){this.token=null;this.user=null;void this.disconnect();}}return {connected,voiceAvailable,user:this.user,tokenReady:!!this.token,mode:!base?'unavailable':!app.isPackaged?'development':__NEBULA_API_URL__?'online':'local'};}
  async accounts(){if(app.isPackaged)return [];const res=await fetch(`${base}/api/dev/accounts`,{headers:{'x-dev-auth':key}});if(!res.ok)throw new Error('API social indisponível ou chave de desenvolvimento inválida.');return await res.json() as SocialUser[];}
  private discordAttempt?: AbortController;
  cancelDiscord(){this.discordAttempt?.abort();}
  async loginDiscord(){
    if(this.token||this.discordAttempt)throw new Error('Já existe uma sessão ou um login em andamento.');
    if(!base||(!app.isPackaged&&!key))throw new Error('O serviço de contas não está configurado neste ambiente.');
    const attempt=this.discordAttempt=new AbortController();
    const timeout=setTimeout(()=>attempt.abort(),180000);
    try{
      const start=await fetch(base+'/api/auth/discord/start',{
        method:'POST',headers:{'x-dev-auth':key,'x-nebula-client':'desktop'},redirect:'error',signal:attempt.signal
      });
      const {url,ticket,error}=await start.json();
      if(!start.ok)throw new Error(error||'Falha ao iniciar o login.');
      const target=new URL(url);
      if(target.origin!=='https://discord.com'||target.pathname!=='/oauth2/authorize'||!ticket)
        throw new Error('Endereço de autorização inválido.');
      await shell.openExternal(target.href);
      while(!attempt.signal.aborted){
        await new Promise(resolve=>setTimeout(resolve,1000));
        const result=await fetch(base+'/api/auth/complete',{
          method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket}),
          redirect:'error',signal:attempt.signal
        });
        if(result.status===202)continue;
        const data=await result.json();
        if(!result.ok||!data.token||!data.user)throw new Error(data.error||'Falha no login.');
        attempt.signal.throwIfAborted();
        this.token=data.token;
        this.user=data.user;
        this.save();
        void this.connect();
        const window=this.getWindow();if(window&&!window.isDestroyed())window.focus();
        sendWindowEvent(window,'social:event',{event:'auth:complete',data:{}});
        return this.status();
      }
      throw new Error('Login cancelado.');
    }catch(e){
      if(attempt.signal.aborted)throw new Error('Login cancelado ou expirado. Tente novamente.');
      throw e;
    }finally{clearTimeout(timeout);this.discordAttempt=undefined;}
  }
  async login(userId:string){if(app.isPackaged)throw new Error('Login de desenvolvimento indisponível.');if(this.discordAttempt)throw new Error('Cancele o login Discord primeiro.');if(!/^[a-z0-9_-]{3,80}$/i.test(userId))throw new Error('Identificador inválido.');const res=await fetch(`${base}/api/auth/dev-session`,{method:'POST',headers:{'content-type':'application/json','x-dev-auth':key},body:JSON.stringify({userId})});const data=await res.json() as {token:string;user:SocialUser;error?:string};if(!res.ok)throw new Error(data.error??'Não foi possível entrar.');this.token=data.token;this.user=data.user;this.save();await this.connect();return this.status();}
  async logout(){if(this.token)try{await this.request('POST','/api/auth/logout',{});}catch{}await this.disconnect();this.token=null;this.user=null;try{require('node:fs').unlinkSync(this.file());}catch{}}
  async request<T>(method:string,route:string,body?:unknown,signal?:AbortSignal):Promise<T>{if(!base)throw new Error('O serviço social está indisponível. Reinicie o launcher e verifique se a porta 4317 está livre.');if(!this.token)throw new Error('Entre em uma conta de teste para usar o social.');const m=method.toUpperCase();if(!isAllowed(m,route))throw new Error('Operação social não permitida.');let res:Response;try{res=await fetch(`${base}${route}`,{method:m,signal,headers:{authorization:`Bearer ${this.token}`,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});}catch(error){throw socialTransportError(base,error);}const data=await res.json().catch(()=>({}));if(res.status===401)throw new SessionExpired('Sessão expirada. Entre novamente.');if(!res.ok)throw new Error((data as {error?:string}).error??`Erro da API (${res.status}).`);return data as T;}
  async upload(conversationId:string,replyTo:string|null=null):Promise<SocialMessage|null>{if(!this.token)return null;const picked=await dialog.showOpenDialog(this.getWindow()!,{title:'Anexar arquivo',properties:['openFile'],filters:[{name:'Imagens e arquivos permitidos',extensions:['png','jpg','jpeg','webp','gif','pdf','txt','zip']}]});if(picked.canceled||!picked.filePaths[0])return null;const file=picked.filePaths[0],bytes=readFileSync(file);if(bytes.length>10*1024*1024)throw new Error('O limite de anexos é 10 MB.');const ext=path.extname(file).toLowerCase(),mime=({'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.pdf':'application/pdf','.txt':'text/plain','.zip':'application/zip'} as Record<string,string>)[ext];if(!mime)throw new Error('Formato de arquivo não permitido.');return this.request('POST',`/api/conversations/${conversationId}/messages`,{body:'',replyTo,attachment:{name:path.basename(file),mime,data:bytes.toString('base64')}});}
  async uploadServer(serverId:string,channelId:string,threadId:string|null=null){if(!this.token)return null;const picked=await dialog.showOpenDialog(this.getWindow()!,{title:'Anexar arquivo à comunidade',properties:['openFile'],filters:[{name:'Imagens e arquivos permitidos',extensions:['png','jpg','jpeg','webp','gif','pdf','txt','zip']}]});if(picked.canceled||!picked.filePaths[0])return null;const file=picked.filePaths[0],bytes=readFileSync(file);if(bytes.length>10*1024*1024)throw new Error('O limite de anexos é 10 MB.');const ext=path.extname(file).toLowerCase(),mime=({'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.pdf':'application/pdf','.txt':'text/plain','.zip':'application/zip'} as Record<string,string>)[ext];if(!mime)throw new Error('Formato de arquivo não permitido.');return this.request('POST',`/api/servers/${serverId}/channels/${channelId}/messages`,{body:'',threadId,attachment:{name:path.basename(file),mime,data:bytes.toString('base64')}});}
  async uploadServerAsset(serverId:string,kind:'icon'|'banner'){if(!this.token)return null;const picked=await dialog.showOpenDialog(this.getWindow()!,{title:kind==='icon'?'Escolher ícone do servidor':'Escolher banner do servidor',properties:['openFile'],filters:[{name:'Imagens PNG, JPG, WEBP ou GIF',extensions:['png','jpg','jpeg','webp','gif']}]});if(picked.canceled||!picked.filePaths[0])return null;const file=picked.filePaths[0],bytes=readFileSync(file),ext=path.extname(file).toLowerCase(),mime=({'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'} as Record<string,string>)[ext];if(bytes.length>(kind==='icon'?5:10)*1024*1024||!mime)throw new Error('Imagem inválida ou acima do limite.');const out=await this.request<{key:string}>('POST',`/api/servers/${serverId}/assets`,{kind,file:{name:path.basename(file),mime,data:bytes.toString('base64')}});return out.key;}
  async getServerAsset(serverId:string,key:string){if(!/^[a-f0-9]{24}\.(png|jpg|jpeg|webp|gif)$/.test(key))return null;const asset=await this.request<{mime:string;data:string}>('GET',`/api/servers/${serverId}/assets/${key}`);return `data:${asset.mime};base64,${asset.data}`;}
  async download(conversationId:string,key:string){if(!/^[a-f0-9]{24}\.(png|jpg|jpeg|webp|gif|pdf|txt|zip)$/.test(key))throw new Error('Anexo inválido.');const file=await this.request<{name:string;data:string}>('GET',`/api/conversations/${conversationId}/attachments/${key}`);const picked=await dialog.showSaveDialog(this.getWindow()!,{defaultPath:file.name});if(!picked.canceled&&picked.filePath)writeFileSync(picked.filePath,Buffer.from(file.data,'base64'));}
  async downloadServer(serverId:string,channelId:string,key:string){if(!/^[a-f0-9]{24}\.(png|jpg|jpeg|webp|gif|pdf|txt|zip)$/.test(key))throw new Error('Anexo inválido.');const file=await this.request<{name:string;data:string}>('GET',`/api/servers/${serverId}/channels/${channelId}/attachments/${key}`);const picked=await dialog.showSaveDialog(this.getWindow()!,{defaultPath:file.name});if(!picked.canceled&&picked.filePath)writeFileSync(picked.filePath,Buffer.from(file.data,'base64'));}
  async setActivity(game:string|null){if(this.token)try{await this.request('POST','/api/presence',{game});}catch{}}
  connect(){if(!this.token)return Promise.resolve(false);if(this.socket?.connected)return Promise.resolve(true);if(this.socket?.active)return Promise.resolve(false);this.socket?.disconnect();return new Promise(resolve=>{this.socket=io(base,{auth:{token:this.token},reconnection:true,reconnectionAttempts:Infinity,reconnectionDelay:500});this.socket.on('connect',()=>{resolve(true);sendWindowEvent(this.getWindow(),'social:event',{event:'connection:state',data:{connected:true}} satisfies SocialEvent);});this.socket.on('disconnect',()=>sendWindowEvent(this.getWindow(),'social:event',{event:'connection:state',data:{connected:false}} satisfies SocialEvent));this.socket.on('connect_error',()=>resolve(false));this.socket.onAny((event,data)=>sendWindowEvent(this.getWindow(),'social:event',{event,data} satisfies SocialEvent));});}
  async voice(data:unknown){
    if(!this.socket?.connected)throw Error('Sem conexão com o serviço de voz.');
    const answer=await this.socket.timeout(12000).emitWithAck('voice',data);
    if(answer.error)throw Error(answer.error);
    return answer.ok;
  }
  async disconnect(){const socket=this.socket;this.socket=null;if(socket){socket.removeAllListeners();socket.offAny();socket.disconnect();}}
  socketEvent(event:string,data:unknown){if(!this.socket?.connected||!data||typeof data!=='object')return false;const x=data as Record<string,unknown>;if(event==='typing'){if(typeof x.conversationId!=='string'||typeof x.typing!=='boolean')return false;this.socket.emit('typing',x.conversationId,x.typing);return true;}if(event==='conversation:join'){if(typeof x.conversationId!=='string')return false;this.socket.emit(event,x.conversationId);return true;}if(event==='server:channel:join'){if(typeof x.serverId!=='string'||typeof x.channelId!=='string')return false;this.socket.emit(event,x.serverId,x.channelId);return true;}if(event==='server:channel:typing'){if(typeof x.serverId!=='string'||typeof x.channelId!=='string'||typeof x.typing!=='boolean')return false;this.socket.emit(event,x.serverId,x.channelId,x.typing);return true;}return false;}
}
