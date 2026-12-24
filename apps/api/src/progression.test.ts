import {describe,expect,it} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createSocialServer} from './server';
import {levelFor} from './progression-config';
import {periods} from './progression';

describe('Progressão Nebula',()=>{
 it('calcula a curva e os limites de calendário no fuso configurado',()=>{
  expect(levelFor(99)).toEqual({level:1,levelStart:0,nextLevelXp:100});
  expect(levelFor(100)).toEqual({level:2,levelStart:100,nextLevelXp:250});
  expect(levelFor(250).level).toBe(3);
  expect(periods(new Date('2026-01-05T01:00:00Z')).daily.id).toBe('2026-01-04');
  expect(periods(new Date('2026-01-05T03:00:00Z')).weekly.id).toBe('2026-01-05');
 });
 it('registra ganhos, missões, recompensas, ranking e renovação persistentes',async()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'nebula-progress-'));
  let now=new Date(Date.now()-1000);
  const options={authKey:'progress-test-development-key',databasePath:path.join(dir,'social.sqlite'),progressNow:()=>now};
  let server=await createSocialServer(options);
  const tokens:Record<string,string>={};
  const call=async(method:'GET'|'POST'|'PUT',url:string,u:string,payload?:object)=>{
   const r=await server.app.inject({method,url,headers:{authorization:'Bearer '+tokens[u]},payload});
   expect(r.statusCode,r.body).toBeLessThan(300);return r.json();
  };
  try{
   for(const u of ['nebula_aster','nebula_luna','nebula_orion']){
    const r=await server.app.inject({method:'POST',url:'/api/auth/dev-session',headers:{'x-dev-auth':options.authKey},payload:{userId:u}});
    tokens[u]=r.json().token;
   }
   const a='nebula_aster',b='nebula_luna';
   const initial=await call('GET','/api/progression',a);
   expect(initial.totalXp).toBe(0);expect(initial.achievements.find((x:{id:string})=>x.id==='secret').goal).toBe(0);
   await call('POST','/api/friends/requests',a,{userId:b});
   const requests=await call('GET','/api/friends/requests',b);
   await call('POST','/api/friends/requests/'+requests.received[0].id+'/accept',b);
   const space=await call('POST','/api/spaces',a,{name:'Clube XP',privacy:'public'});
   const detail=await call('GET','/api/spaces/'+space.id,a),channel=detail.rooms[0].id;
   await call('POST',`/api/servers/${space.id}/channels/${channel}/messages`,a,{body:'Olá'});
   const activities=[];
   for(let i=0;i<3;i++){
    const item=await call('POST',`/api/spaces/${space.id}/items`,a,{kind:'activity',title:'Atividade '+i,
      description:'Sessão',game:'',image:'',startsAt:new Date(Date.now()+3600000).toISOString(),
      durationMinutes:60,capacity:8,requirements:'',status:'open'});
    activities.push(item.id);
    await call('PUT',`/api/spaces/${space.id}/items/${item.id}/participation`,a,{join:true});
   }
   await call('PUT',`/api/spaces/${space.id}/items/${activities[0]}/participation`,a,{join:false});
   await call('PUT',`/api/spaces/${space.id}/items/${activities[0]}/participation`,a,{join:true});
   const first=await call('GET','/api/progression',a);
   expect(first.level).toBeGreaterThan(1);
   expect(first.missions.find((x:{id:string})=>x.id==='daily-chat').completedAt).toBeTruthy();
   expect(first.missions.find((x:{id:string})=>x.id==='weekly-play').completedAt).toBeTruthy();
   expect(first.achievements.find((x:{id:string})=>x.id==='secret').unlockedAt).toBeTruthy();
   expect(first.cosmetics.find((x:{id:string})=>x.id==='violet-theme').ownedAt).toBeTruthy();
   const again=await call('GET','/api/progression',a);expect(again.totalXp).toBe(first.totalXp);
   await call('PUT','/api/progression/cosmetics',a,{id:'violet-theme',equipped:true});
   await call('PUT','/api/progression/achievements',a,{id:'space-founder',favorite:true,selected:true});
   await call('PUT','/api/progression/preferences',a,{rankingPublic:true});
   await call('PUT','/api/progression/preferences',b,{rankingPublic:true});
   const ranking=await call('GET','/api/progression/rankings?metric=xp&scope=global',a);
   expect(ranking.rows[0].userId).toBe(a);
   now=new Date(now.getTime()+86400000);
   const nextDay=periods(now).daily.start;
   server.run('INSERT INTO server_messages(id,server_id,channel_id,sender_id,body,created_at) VALUES(?,?,?,?,?,?)',
    'test-next-day',space.id,channel,a,'Outro dia',nextDay);
   const renewed=await call('GET','/api/progression',a);
   expect(renewed.missionHistory.filter((m:{id:string})=>m.id==='daily-chat')).toHaveLength(2);
   await server.close();server=await createSocialServer(options);
   const saved=await call('GET','/api/progression',a);
   expect(saved.totalXp).toBe(renewed.totalXp);
   expect(saved.cosmetics.find((x:{id:string})=>x.id==='violet-theme').equipped).toBe(true);
   expect(saved.achievements.find((x:{id:string})=>x.id==='space-founder').selected).toBe(true);
  }finally{await server.close();rmSync(dir,{recursive:true,force:true});}
 },20000);
 it('consulta catálogo Steam com respostas controladas e informa biblioteca indisponível',async()=>{
  const steamId='76561198000000000';
  let visible=false;
  const steamFetcher:typeof fetch=async input=>{
   const url=String(input);
   const response=url.includes('GetPlayerSummaries')?{response:{players:[{steamid:steamId,personaname:'Perfil',profileurl:'https://steamcommunity.com/profiles/'+steamId,avatarfull:''}]}}:
    visible?{response:{games:[{appid:10,name:'Jogo de teste',playtime_forever:12}]}}:{response:{}};
   return new Response(JSON.stringify(response),{status:200,headers:{'content-type':'application/json'}});
  };
  const key='platform-test-development-key',server=await createSocialServer({authKey:key,steamKey:'test-key',steamFetcher});
  try{
   const session=await server.app.inject({method:'POST',url:'/api/auth/dev-session',headers:{'x-dev-auth':key},payload:{userId:'nebula_aster'}});
   const headers={authorization:'Bearer '+session.json().token};
   const lookup=await server.app.inject({method:'POST',url:'/api/progression/platforms/steam',headers,payload:{steamId}});
   expect(lookup.statusCode).toBe(200);expect(lookup.json().games).toBeNull();
   const status=await server.app.inject({url:'/api/progression/platforms',headers});
   expect(status.json().steamReference).toBe(steamId);
   visible=true;
   await server.app.inject({method:'POST',url:'/api/progression/platforms/steam',headers,payload:{}});
   const cached=await server.app.inject({url:'/api/progression/platforms/steam',headers});
   expect(cached.json().games[0]).toMatchObject({appId:10,minutes:12});
   await server.app.inject({method:'DELETE',url:'/api/progression/platforms/steam',headers});
   expect((await server.app.inject({url:'/api/progression/platforms/steam',headers})).json()).toBeNull();
  }finally{await server.close();}
 });
});
