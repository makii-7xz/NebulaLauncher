import { describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { registerAI } from './ai';

describe('proxy Gemini',()=>{
  it('valida consentimento, protege a chave e limita solicitações',async()=>{
    const app=Fastify();
    app.addHook('preHandler',async req=>{Object.assign(req,{user:{id:'test-user'}});});
    const fetcher=vi.fn(async()=>Response.json({candidates:[{content:{parts:[{text:'Resposta de teste'}]}}]}));
    registerAI(app,{enabled:true,key:'test-only',fetcher:fetcher as typeof fetch});
    try{
      const status=await app.inject({url:'/api/ai/status'});
      expect(status.json().provider).toBe('Gemini');expect(status.body).not.toContain('test-only');
      const payload={consent:false,section:'library',messages:[{role:'user',content:'Como adicionar jogo?'}]};
      expect((await app.inject({method:'POST',url:'/api/ai/respond',payload})).statusCode).toBe(400);
      expect(fetcher).not.toHaveBeenCalled();
      payload.consent=true;
      for(let i=0;i<10;i++)expect((await app.inject({method:'POST',url:'/api/ai/respond',payload})).statusCode).toBe(200);
      expect((await app.inject({method:'POST',url:'/api/ai/respond',payload})).statusCode).toBe(429);
    }finally{await app.close();}
  });
  it('mantém o provedor desligado sem configuração',async()=>{
    const app=Fastify();registerAI(app,{enabled:false,key:''});
    try{expect((await app.inject({url:'/api/ai/status'})).json().state).toBe('unconfigured');
      expect((await app.inject({method:'POST',url:'/api/ai/respond',payload:{}})).statusCode).toBe(503);
    }finally{await app.close();}
  });
});
