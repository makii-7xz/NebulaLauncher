import type { FastifyInstance } from 'fastify';
import type { AIIntegration } from '../../../packages/shared/src/nebula-ai';
import { searchKnowledge } from '../../../packages/shared/src/ai-knowledge';

const sections=new Set(['','home','library','profile','settings','friends','messages','communities','spaces','achievements','monitor','mods','ai']);
const personality='Você é Nubi, assistente simpático e claro do Nebula Launcher. Responda em português brasileiro. Reconheça limites. Não execute ações.';
export function registerAI(app:FastifyInstance,options:{enabled?:boolean;key?:string;model?:string;fetcher?:typeof fetch}={}){
  const key=options.key??process.env.GEMINI_API_KEY??'';
  const model=options.model??process.env.NLAUNCHER_GEMINI_MODEL??'gemini-2.5-flash';
  const enabled=(options.enabled??process.env.NLAUNCHER_GEMINI_ENABLED==='1')&&!!key&&/^gemini-[a-z0-9.-]+$/.test(model);
  const status:AIIntegration=enabled?{state:'configured',provider:'Gemini',model}:{state:'unconfigured',provider:null,model:null};
  const rates=new Map<string,{count:number;until:number}>();
  let active=0,globalCount=0,globalUntil=0;
  app.get('/api/ai/status',async()=>status);
  app.post('/api/ai/respond',async(req,reply)=>{
    if(!enabled)return reply.code(503).send({error:'NebulaIA ainda não configurada.'});
    const body=req.body as {consent?:unknown;section?:unknown;messages?:unknown}|undefined;
    if(body?.consent!==true||typeof body.section!=='string'||!sections.has(body.section)||!Array.isArray(body.messages)||body.messages.length<1||body.messages.length>12||
      body.messages.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||!m.content.trim()||m.content.length>16000)||
      body.messages.at(-1).role!=='user'||body.messages.at(-1).content.length>4000)
      return reply.code(400).send({error:'Mensagem ou consentimento inválido.'});
    const uid=String((req as unknown as {user:{id:string}}).user.id),now=Date.now();
    if(globalUntil<=now){globalUntil=now+60000;globalCount=0;for(const [id,r] of rates)if(r.until<=now)rates.delete(id);}
    const r=rates.get(uid);
    if(active>=8||globalCount>=60||(r&&r.until>now&&r.count>=10))return reply.code(429).send({error:'Limite de solicitações atingido. Aguarde um minuto.'});
    rates.set(uid,r&&r.until>now?{...r,count:r.count+1}:{count:1,until:now+60000});globalCount++;active++;
    const controller=new AbortController(),abort=()=>controller.abort(),closed=()=>{if(!reply.raw.writableEnded)controller.abort();};
    req.raw.on('aborted',abort);
    reply.raw.on('close',closed);
    try{
      const messages=body.messages as Array<{role:'user'|'assistant';content:string}>;
      const matches=searchKnowledge(messages[messages.length-1].content,body.section);
      const system=personality+(body.section?' Seção atual: '+body.section+'.':'')+
        (matches.length?' Documentação relevante: '+matches.map(m=>m.title+': '+m.text).join('\n'):'');
      const res=await (options.fetcher??fetch)(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
        method:'POST',headers:{'content-type':'application/json','x-goog-api-key':key},
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(60000)]),
        body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:messages.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]})),generationConfig:{maxOutputTokens:2048}})
      });
      if(!res.ok)return reply.code(res.status===429?429:502).send({error:res.status===429?'Limite do Gemini atingido.':'O Gemini não conseguiu responder.'});
      const data=await res.json() as {candidates?:Array<{content?:{parts?:Array<{text?:string;thought?:boolean}>}}>};
      const content=data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join('').trim();
      if(!content)return reply.code(502).send({error:'O Gemini não retornou texto.'});
      return {content:content.slice(0,16000)};
    }catch{return reply.code(502).send({error:'Falha na conexão com o Gemini.'});}
    finally{active--;req.raw.removeListener('aborted',abort);reply.raw.removeListener('close',closed);}
  });
}
