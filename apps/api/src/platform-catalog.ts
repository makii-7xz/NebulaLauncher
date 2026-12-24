import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {SteamPublicView} from '../../../packages/shared/src/progression';
type Deps={
  q:(sql:string,...args:(string|number|null)[])=>Record<string,unknown>[];
  run:(sql:string,...args:(string|number|null)[])=>void;
  steamKey?:string;
  fetcher?:typeof fetch;
};
export function registerPlatformCatalog(app:FastifyInstance,d:Deps){
  const {q,run}=d,fetcher=d.fetcher??fetch;
  const uid=(r:FastifyRequest)=>(r as FastifyRequest&{user:{id:string}}).user.id;
  app.get('/api/progression/platforms',async r=>({steamAvailable:!!d.steamKey,
    steamReference:q("SELECT reference FROM progress_platform_refs WHERE user_id=? AND provider='steam'",uid(r))[0]?.reference??null,epicCloudAvailable:false}));
  app.get('/api/progression/platforms/steam',async r=>{
    const row=q("SELECT view_json FROM progress_platform_catalog WHERE user_id=? AND provider='steam'",uid(r))[0];
    return row?JSON.parse(String(row.view_json)):null;
  });
  app.delete('/api/progression/platforms/steam',async r=>{
    run("DELETE FROM progress_platform_catalog WHERE user_id=? AND provider='steam'",uid(r));
    run("DELETE FROM progress_platform_refs WHERE user_id=? AND provider='steam'",uid(r));return {ok:true};
  });
  app.post('/api/progression/platforms/steam',async(r,reply)=>{
    if(!d.steamKey)return reply.code(503).send({error:'Consulta Steam indisponível. Configure a chave da Web API no servidor.'});
    const b=(r.body??{}) as {steamId?:unknown};
    const saved=q("SELECT reference FROM progress_platform_refs WHERE user_id=? AND provider='steam'",uid(r))[0]?.reference;
    const steamId=String(b.steamId??saved??'');
    if(!/^\d{17}$/.test(steamId))return reply.code(400).send({error:'Informe um SteamID64 de 17 dígitos.'});
    try{
      const query=new URLSearchParams({key:d.steamKey,steamids:steamId});
      const profile=await fetcher('https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?'+query,{signal:AbortSignal.timeout(10000)});
      if(!profile.ok)throw new Error('unavailable');
      const p=(await profile.json() as {response?:{players?:{steamid:string;personaname:string;profileurl:string;avatarfull:string}[]}}).response?.players?.find(x=>x.steamid===steamId);
      if(!p)return reply.code(404).send({error:'Perfil público Steam não encontrado.'});
      const gamesResponse=await fetcher('https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?'+
        new URLSearchParams({key:d.steamKey,steamid:steamId,include_appinfo:'1'}),{signal:AbortSignal.timeout(10000)});
      if(!gamesResponse.ok)throw new Error('unavailable');
      const data=(await gamesResponse.json() as {response?:{games?:{appid:number;name:string;playtime_forever:number}[]}}).response;
      const view:SteamPublicView={steamId,name:p.personaname,profileUrl:p.profileurl,avatarUrl:p.avatarfull,
        games:data?.games?.map(g=>({appId:g.appid,name:g.name,minutes:g.playtime_forever}))??null,updatedAt:new Date().toISOString()};
      run("INSERT INTO progress_platform_refs VALUES(?,'steam',?,?) ON CONFLICT(user_id,provider) DO UPDATE SET reference=excluded.reference,updated_at=excluded.updated_at",uid(r),steamId,view.updatedAt);
      run("INSERT INTO progress_platform_catalog VALUES(?,'steam',?) ON CONFLICT(user_id,provider) DO UPDATE SET view_json=excluded.view_json",uid(r),JSON.stringify(view));
      return view;
    }catch{return reply.code(502).send({error:'A Steam não respondeu à consulta. Tente novamente mais tarde.'});}
  });
}
