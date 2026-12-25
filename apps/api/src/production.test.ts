import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSocialServer } from './server';

describe('modo de produção', () => {
  it('desativa contas de desenvolvimento e exige autenticação', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'nebula-production-'));
    const server = await createSocialServer({ authKey: '', production: true, databasePath: path.join(dir, 'social.sqlite'), discordClientId: 'test', discordRedirectUri: 'https://example.com/api/auth/discord/callback' });
    try {
      expect((await server.app.inject({ method: 'GET', url: '/api/dev/accounts' })).statusCode).toBe(404);
      expect((await server.app.inject({ method: 'POST', url: '/api/auth/dev-session', payload: { userId: 'nebula_aster' } })).statusCode).toBe(404);
      expect((await server.app.inject({ method: 'GET', url: '/api/me' })).statusCode).toBe(401);
      expect((await server.app.inject({ method: 'GET', url: '/api/ai/status' })).statusCode).toBe(401);
      expect((await server.app.inject({ method: 'POST', url: '/api/ai/respond', payload: {} })).statusCode).toBe(401);
      expect(server.q('SELECT id FROM users')).toHaveLength(0);
    } finally { await server.close(); rmSync(dir, { recursive: true, force: true }); }
  });
  it('vincula identidades Discord verificadas e permite interação entre contas', async () => {
    const dir=mkdtempSync(path.join(os.tmpdir(),'nebula-oauth-'));
    const fetcher=(async(input:RequestInfo|URL,init?:RequestInit)=>{
      if(String(input).endsWith('/oauth2/token')){
        const code=(init?.body as URLSearchParams).get('code');
        return Response.json({access_token:code});
      }
      const id=String((init?.headers as Record<string,string>).authorization).replace('Bearer ','');
      return Response.json({id,username:'jogador'+id,global_name:'Jogador '+id});
    }) as typeof fetch;
    const server=await createSocialServer({authKey:'',production:true,messageEncryptionKey:Buffer.alloc(32,7),databasePath:path.join(dir,'social.sqlite'),discordClientId:'123456',discordRedirectUri:'https://example.com/api/auth/discord/callback',fetcher});
    try{
      async function login(code:string){
        const start=(await server.app.inject({method:'POST',url:'/api/auth/discord/start'})).json();
        const state=new URL(start.url).searchParams.get('state');
        const callback=await server.app.inject({url:`/api/auth/discord/callback?state=${state}&code=${code}&iss=https%3A%2F%2Fdiscord.com`});
        expect(callback.statusCode).toBe(200);
        return (await server.app.inject({method:'POST',url:'/api/auth/complete',payload:{ticket:start.ticket}})).json();
      }
      const a=await login('111111'),b=await login('222222');
      const auth=(token:string)=>({authorization:`Bearer ${token}`});
      const found=await server.app.inject({url:'/api/users/search?q=%40jogador222222',headers:auth(a.token)});
      expect(found.json()).toMatchObject([{id:b.user.id,username:'jogador222222'}]);
      expect((await server.app.inject({method:'POST',url:`/api/blocks/${b.user.id}`,headers:auth(a.token),payload:{}})).statusCode).toBe(200);
      expect((await server.app.inject({url:'/api/users/search?q=jogador222222',headers:auth(a.token)})).json()).toEqual([]);
      await server.app.inject({method:'DELETE',url:`/api/blocks/${b.user.id}`,headers:auth(a.token)});
      expect((await server.app.inject({method:'POST',url:'/api/friends/requests',headers:auth(a.token),payload:{userId:b.user.id}})).statusCode).toBe(200);
      const requests=(await server.app.inject({url:'/api/friends/requests',headers:auth(b.token)})).json();
      expect(requests.received).toHaveLength(1);
      expect((await server.app.inject({method:'POST',url:`/api/friends/requests/${requests.received[0].id}/accept`,headers:auth(b.token),payload:{}})).statusCode).toBe(200);
      const direct=await server.app.inject({method:'POST',url:'/api/conversations/direct',headers:auth(a.token),payload:{userId:b.user.id}});
      const cid=direct.json().id;
      const sent=await server.app.inject({method:'POST',url:`/api/conversations/${cid}/messages`,headers:auth(a.token),payload:{body:'Mensagem privada de teste'}});
      expect(sent.statusCode).toBe(200);
      expect(String(server.q('SELECT body FROM messages WHERE conversation_id=?',cid)[0].body)).toMatch(/^nebulaenc:v1:/);
      expect(JSON.stringify(server.q('SELECT data FROM notifications'))).not.toContain('Mensagem privada de teste');
      const history=await server.app.inject({url:`/api/conversations/${cid}/messages`,headers:auth(b.token)});
      expect(history.json()[0].body).toBe('Mensagem privada de teste');
      const search=await server.app.inject({url:`/api/conversations/${cid}/messages/search?q=privada`,headers:auth(b.token)});
      expect(search.json()).toHaveLength(1);
      const community=await server.app.inject({method:'POST',url:'/api/servers',headers:auth(a.token),payload:{name:'Comunidade de teste',privacy:'private'}});
      expect(community.statusCode).toBe(200);
      expect((await server.app.inject({url:`/api/servers/${community.json().id}`,headers:auth(b.token)})).statusCode).toBe(403);
    }finally{await server.close();rmSync(dir,{recursive:true,force:true});}
  },20000);
});
