import { randomUUID } from 'node:crypto';
import type { Database } from 'sql.js';
import { defaultNubiPreferences, type AIConversation, type AIMessage, type NubiPreferences, type NebulaAIApi } from '../../../../packages/shared/src/nebula-ai';
import { unavailableAI, type AITransport } from './ai-provider';
import { searchKnowledge } from '../../../../packages/shared/src/ai-knowledge';

const sections=new Set(['home','library','profile','settings','friends','messages','communities','spaces','achievements','monitor','mods','ai']);
const idPattern=/^[a-f0-9-]{36}$/i;
export class AIConversationService {
  private pending=new Map<string,AbortController>();
  private requests=new Map<string,{count:number;until:number}>();
  constructor(private db:Database,private persist:()=>void,private provider:AITransport=unavailableAI) {}
  initialize(){
    this.db.exec(`CREATE TABLE IF NOT EXISTS ai_preferences(owner_id TEXT PRIMARY KEY,config_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ai_conversations(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,title TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ai_messages(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,role TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS ai_conversations_owner ON ai_conversations(owner_id,updated_at);
      CREATE INDEX IF NOT EXISTS ai_messages_conversation ON ai_messages(conversation_id,created_at);`);
  }
  private rows(sql:string,...args:string[]):Record<string,unknown>[]{
    const stmt=this.db.prepare(sql);try{stmt.bind(args);const out=[];while(stmt.step())out.push(stmt.getAsObject());return out;}finally{stmt.free();}
  }
  private own(owner:string,id:unknown){
    if(typeof id!=='string'||!idPattern.test(id)||!this.rows('SELECT id FROM ai_conversations WHERE id=? AND owner_id=?',id,owner).length)throw Error('Conversa não encontrada.');
    return id;
  }
  preferences(owner:string):NubiPreferences {
    const row=this.rows('SELECT config_json FROM ai_preferences WHERE owner_id=?',owner)[0];
    try{return {...defaultNubiPreferences,...JSON.parse(String(row?.config_json??'{}'))};}catch{return {...defaultNubiPreferences};}
  }
  savePreferences(owner:string,p:NubiPreferences){
    if(!p||![p.enabled,p.visible,p.animations,p.reducedMotion,p.tips,p.useContext].every(v=>typeof v==='boolean')||!['panel','menu'].includes(p.opening))throw Error('Preferências inválidas.');
    const clean:NubiPreferences={enabled:p.enabled,visible:p.visible,animations:p.animations,reducedMotion:p.reducedMotion,tips:p.tips,useContext:p.useContext,opening:p.opening};
    this.db.run('INSERT INTO ai_preferences VALUES(?,?) ON CONFLICT(owner_id) DO UPDATE SET config_json=excluded.config_json',[owner,JSON.stringify(clean)]);this.persist();return clean;
  }
  async integration(owner?:string){try{return await this.provider.status(owner);}catch{return unavailableAI.status();}}
  conversations(owner:string,offset=0):AIConversation[]{
    return this.rows('SELECT id,title,created_at AS createdAt,updated_at AS updatedAt FROM ai_conversations WHERE owner_id=? ORDER BY updated_at DESC,id DESC LIMIT 50 OFFSET ?',owner,String(pageOffset(offset))) as AIConversation[];
  }
  create(owner:string):AIConversation{
    const now=new Date().toISOString(),id=randomUUID(),title='Nova conversa';
    this.db.run('INSERT INTO ai_conversations VALUES(?,?,?,?,?)',[id,owner,title,now,now]);this.persist();return {id,title,createdAt:now,updatedAt:now};
  }
  rename(owner:string,id:unknown,title:unknown){
    const key=this.own(owner,id);if(typeof title!=='string'||!title.trim()||title.trim().length>80)throw Error('Nome inválido.');
    this.db.run('UPDATE ai_conversations SET title=? WHERE id=?',[title.trim(),key]);this.persist();
  }
  delete(owner:string,id:unknown){
    const key=this.own(owner,id);this.cancel(owner,key);this.db.run('DELETE FROM ai_messages WHERE conversation_id=?',[key]);this.db.run('DELETE FROM ai_conversations WHERE id=?',[key]);this.persist();
  }
  clear(owner:string){
    for(const row of this.rows('SELECT id FROM ai_conversations WHERE owner_id=?',owner))this.cancel(owner,String(row.id));
    this.db.run('DELETE FROM ai_messages WHERE conversation_id IN (SELECT id FROM ai_conversations WHERE owner_id=?)',[owner]);
    this.db.run('DELETE FROM ai_conversations WHERE owner_id=?',[owner]);this.persist();
  }
  messages(owner:string,id:unknown,offset=0):AIMessage[]{
    const key=this.own(owner,id);
    return this.rows('SELECT id,conversation_id AS conversationId,role,content,created_at AS createdAt FROM ai_messages WHERE conversation_id=? ORDER BY rowid DESC LIMIT 100 OFFSET ?',key,String(pageOffset(offset))).reverse() as AIMessage[];
  }
  cancel(owner:string,id:unknown){
    const key=this.own(owner,id);this.pending.get(owner+':'+key)?.abort();
  }
  async send(owner:string,id:unknown,text:unknown,section:unknown,consent:unknown):ReturnType<NebulaAIApi['send']>{
    const key=this.own(owner,id);
    if(typeof text!=='string'||!text.trim()||text.trim().length>4000||typeof section!=='string'||!sections.has(section))throw Error('Mensagem ou contexto inválido.');
    if(typeof consent!=='boolean')throw Error('Consentimento inválido.');
    const pendingKey=owner+':'+key;
    if(this.pending.has(pendingKey))throw Error('Aguarde a resposta atual.');
    const integration=await this.integration(owner);
    const configured=integration.state==='configured';
    if(consent&&configured){
      const now=Date.now(),rate=this.requests.get(owner);
      if(rate&&rate.until>now&&rate.count>=10)throw Error('Limite de solicitações atingido. Aguarde um minuto.');
      this.requests.set(owner,rate&&rate.until>now?{...rate,count:rate.count+1}:{count:1,until:now+60000});
    }
    const message:AIMessage={id:randomUUID(),conversationId:key,role:'user',content:text.trim(),createdAt:new Date().toISOString()};
    this.db.run('INSERT INTO ai_messages VALUES(?,?,?,?,?)',[message.id,key,message.role,message.content,message.createdAt]);
    this.db.run("UPDATE ai_conversations SET updated_at=?,title=CASE WHEN title='Nova conversa' THEN ? ELSE title END WHERE id=?",[message.createdAt,message.content.slice(0,60),key]);this.persist();
    const matches=searchKnowledge(message.content,this.preferences(owner).useContext?section:'');
    const result={message,matches,integration};
    if(!consent||!configured)return result;
    const controller=new AbortController();this.pending.set(pendingKey,controller);
    try{
      const history=this.rows('SELECT role,content FROM ai_messages WHERE conversation_id=? ORDER BY rowid DESC LIMIT 12',key).reverse()
        .filter(r=>r.role==='user'||r.role==='assistant').map(r=>({role:r.role as 'user'|'assistant',content:String(r.content)}));
      const content=await this.provider.respond({owner,messages:history,section:this.preferences(owner).useContext?section:'',signal:controller.signal});
      controller.signal.throwIfAborted();
      this.own(owner,key);
      const reply:AIMessage={id:randomUUID(),conversationId:key,role:'assistant',content,createdAt:new Date().toISOString()};
      this.db.run('INSERT INTO ai_messages VALUES(?,?,?,?,?)',[reply.id,key,reply.role,reply.content,reply.createdAt]);this.persist();
      return {...result,reply};
    }catch(error){
      return {...result,error:controller.signal.aborted?'Resposta cancelada.':error instanceof Error&&/^(O Gemini|Limite do Gemini)/.test(error.message)?error.message:'Não foi possível conectar ao Gemini.'};
    }finally{this.pending.delete(pendingKey);}
  }
}
function pageOffset(value:unknown){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>100000)throw Error('Página inválida.');return value;}
