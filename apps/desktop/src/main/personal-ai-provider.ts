import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { safeStorage } from 'electron';
import type { AITransport } from './ai-provider';
import type { AIIntegration } from '../../../../packages/shared/src/nebula-ai';
import { searchKnowledge } from '../../../../packages/shared/src/ai-knowledge';

const model='gemini-2.5-flash';
const configured:AIIntegration={state:'configured',provider:'Gemini',model};
const unavailable:AIIntegration={state:'unconfigured',provider:null,model:null};

/** Personal keys stay on this Windows account and are never returned to the renderer. */
export class PersonalAIProvider {
  constructor(private directory:string){}
  private file(owner:string){return path.join(this.directory,'gemini-'+createHash('sha256').update(owner).digest('hex')+'.bin');}
  private key(owner?:string){
    if(!owner||!safeStorage.isEncryptionAvailable())return '';
    try{const file=this.file(owner);return existsSync(file)?safeStorage.decryptString(readFileSync(file)):'';}catch{return '';}
  }
  configure(owner:string,value:unknown){
    const file=this.file(owner);
    if(value===null){if(existsSync(file))unlinkSync(file);return;}
    // Gemini authorization keys can contain a dot (for example, the AQ. prefix).
    if(typeof value!=='string'||!/^[A-Za-z0-9_.-]{20,200}$/.test(value.trim()))throw Error('Informe uma chave Gemini válida.');
    if(!safeStorage.isEncryptionAvailable())throw Error('O armazenamento seguro do Windows está indisponível.');
    const temp=file+'.'+randomUUID()+'.tmp';
    try{writeFileSync(temp,safeStorage.encryptString(value.trim()),{flag:'wx',mode:0o600});renameSync(temp,file);}
    finally{if(existsSync(temp))unlinkSync(temp);}
  }
  transport(fallback:AITransport):AITransport{
    return {
      status:async owner=>this.key(owner)?configured:fallback.status(owner),
      respond:async request=>{
        const key=this.key(request.owner);
        if(!key)return fallback.respond(request);
        const last=request.messages.at(-1)?.content??'';
        const matches=searchKnowledge(last,request.section);
        const system='Você é Nubi, assistente simpático e claro do Nebula Launcher. Responda em português brasileiro. Reconheça limites. Não execute ações.'+
          (request.section?' Seção atual: '+request.section+'.':'')+
          (matches.length?' Documentação relevante: '+matches.map(m=>m.title+': '+m.text).join('\n'):'');
        try{
          const res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
            method:'POST',headers:{'content-type':'application/json','x-goog-api-key':key},
            signal:AbortSignal.any([request.signal,AbortSignal.timeout(60000)]),
            body:JSON.stringify({systemInstruction:{parts:[{text:system}]},
              contents:request.messages.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]})),
              generationConfig:{maxOutputTokens:2048}})
          });
          if(res.status===429)throw Error('Limite do Gemini atingido. Aguarde e tente novamente.');
          if(!res.ok)throw Error('O Gemini recusou a solicitação. Verifique a chave e o acesso ao modelo.');
          const data=await res.json() as {candidates?:Array<{content?:{parts?:Array<{text?:string;thought?:boolean}>}}>};
          const content=data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join('').trim();
          if(!content)throw Error('O Gemini não retornou texto.');
          return content.slice(0,16000);
        }catch(error){
          if(error instanceof Error&&/^(O Gemini|Limite do Gemini)/.test(error.message))throw error;
          throw Error('Não foi possível conectar ao Gemini.');
        }
      }
    };
  }
}
export { unavailable as unconfiguredPersonalAI };
