import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {AchievementView,CosmeticView,MissionView,ProgressEvent,ProgressionView,RankingPage,RankingRow} from '../../../packages/shared/src/progression';
import {levelFor,progressionConfig as config} from './progression-config';

type Row=Record<string,unknown>;
type Deps={
  q:(sql:string,...args:(string|number|null)[])=>Row[];
  run:(sql:string,...args:(string|number|null)[])=>void;
  id:()=>string;
  notify:(uid:string,type:string,data:unknown)=>void;
  emitUser:(uid:string,event:string,data:unknown)=>void;
  now?:()=>Date;
};
type Source=keyof typeof config.sources;
const dateParts=(d:Date)=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{
  timeZone:config.timezone,year:'numeric',month:'2-digit',day:'2-digit'
}).formatToParts(d).map(p=>[p.type,p.value]));
export function localDay(d:Date){const p=dateParts(d);return p.year+'-'+p.month+'-'+p.day;}
// Find midnight in the configured zone, including historical offset changes.
const dayStarts=new Map<string,string>();
export function dayStart(day:string){
  const cached=dayStarts.get(day);if(cached)return cached;
  const center=Date.parse(day+'T12:00:00Z');
  let lo=center-36*3600000,hi=center+36*3600000;
  while(hi-lo>1){const mid=Math.floor((lo+hi)/2);if(localDay(new Date(mid))<day)lo=mid;else hi=mid;}
  const result=new Date(hi).toISOString();dayStarts.set(day,result);return result;
}
const shiftDay=(day:string,n:number)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
export function periods(now:Date){
  const day=localDay(now),weekday=new Date(day+'T12:00:00Z').getUTCDay(),monday=shiftDay(day,-((weekday+6)%7));
  return {daily:{id:day,start:dayStart(day),end:dayStart(shiftDay(day,1))},
    weekly:{id:monday,start:dayStart(monday),end:dayStart(shiftDay(monday,7))}};
}
export const progressionSchema=`
CREATE TABLE IF NOT EXISTS progress_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS progress_users(user_id TEXT PRIMARY KEY REFERENCES users(id),started_at TEXT NOT NULL,last_level INTEGER NOT NULL DEFAULT 1,ranking_public INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS progress_ledger(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),source_key TEXT NOT NULL,kind TEXT NOT NULL,xp INTEGER NOT NULL,label TEXT NOT NULL,occurred_at TEXT NOT NULL,recorded_at TEXT NOT NULL,UNIQUE(user_id,source_key));
CREATE INDEX IF NOT EXISTS progress_ledger_user_time ON progress_ledger(user_id,occurred_at);
CREATE TABLE IF NOT EXISTS progress_achievements(user_id TEXT REFERENCES users(id),achievement_id TEXT,unlocked_at TEXT NOT NULL,favorite INTEGER NOT NULL DEFAULT 0,selected INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,achievement_id));
CREATE TABLE IF NOT EXISTS progress_missions(user_id TEXT REFERENCES users(id),mission_id TEXT,period_id TEXT,starts_at TEXT NOT NULL,ends_at TEXT,completed_at TEXT NOT NULL,PRIMARY KEY(user_id,mission_id,period_id));
CREATE TABLE IF NOT EXISTS progress_cosmetics(user_id TEXT REFERENCES users(id),item_id TEXT,owned_at TEXT NOT NULL,equipped INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,item_id));
CREATE TABLE IF NOT EXISTS progress_levels(user_id TEXT REFERENCES users(id),level INTEGER,created_at TEXT NOT NULL,PRIMARY KEY(user_id,level));
CREATE TABLE IF NOT EXISTS progress_notices(user_id TEXT REFERENCES users(id),notice_key TEXT,PRIMARY KEY(user_id,notice_key));
CREATE TABLE IF NOT EXISTS progress_ranks(user_id TEXT REFERENCES users(id),ranking_key TEXT,day TEXT,position INTEGER NOT NULL,value INTEGER NOT NULL,PRIMARY KEY(user_id,ranking_key,day));
CREATE TABLE IF NOT EXISTS progress_platform_refs(user_id TEXT REFERENCES users(id),provider TEXT,reference TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(user_id,provider));
CREATE TABLE IF NOT EXISTS progress_platform_catalog(user_id TEXT REFERENCES users(id),provider TEXT,view_json TEXT NOT NULL,PRIMARY KEY(user_id,provider));
`;

export function registerProgression(app:FastifyInstance,d:Deps){
  const {q,run,id,notify,emitUser}=d,clock=d.now??(()=>new Date());
  let lastSnapshot='';
  const stamp=()=>clock().toISOString();
  const uid=(r:FastifyRequest)=>(r as FastifyRequest&{user:{id:string}}).user.id;
  const body=(r:FastifyRequest)=>(r.body??{}) as Record<string,unknown>;
  const one=(sql:string,...args:(string|number|null)[])=>q(sql,...args)[0];
  if(!one("SELECT value FROM progress_meta WHERE key='started'"))run('INSERT INTO progress_meta VALUES(?,?)','started',stamp());
  const epoch=String(one("SELECT value FROM progress_meta WHERE key='started'")?.value);
  const total=(u:string)=>Number(one('SELECT COALESCE(SUM(xp),0) n FROM progress_ledger WHERE user_id=?',u)?.n??0);
  const ensure=(u:string)=>{
    if(!one('SELECT 1 FROM progress_users WHERE user_id=?',u)){
      const created=String(one('SELECT created_at FROM users WHERE id=?',u)?.created_at??epoch);
      run('INSERT INTO progress_users(user_id,started_at) VALUES(?,?)',u,created>epoch?created:epoch);
      run('INSERT OR IGNORE INTO progress_levels VALUES(?,?,?)',u,1,created>epoch?created:epoch);
    }
    return String(one('SELECT started_at FROM progress_users WHERE user_id=?',u)?.started_at??epoch);
  };
  const award=(u:string,key:string,kind:string,xp:number,label:string,at:string)=>{
    if(one('SELECT 1 FROM progress_ledger WHERE user_id=? AND source_key=?',u,key))return false;
    run('INSERT INTO progress_ledger VALUES(?,?,?,?,?,?,?,?)',id(),u,key,kind,xp,label,at,stamp());
    return true;
  };
  const collect=(u:string,since:string)=>{
    const events:{key:string;kind:Source;at:string}[]=[];
    const add=(kind:Source,rows:Row[],key:(r:Row)=>string)=>{for(const r of rows)events.push({kind,key:key(r),at:String(r.at)});};
    add('friendship',q('SELECT a,b,created_at AS at FROM friendships WHERE (a=? OR b=?) AND created_at>=?',u,u,since),r=>String(r.a)+':'+String(r.b));
    add('community',q('SELECT server_id,joined_at AS at FROM server_members WHERE user_id=? AND joined_at>=?',u,since),r=>String(r.server_id));
    add('conversation',q('SELECT id,created_at AS at FROM server_messages WHERE sender_id=? AND deleted=0 AND created_at>=? ORDER BY created_at',u,since),r=>localDay(new Date(String(r.at))));
    add('space',q("SELECT id,created_at AS at FROM space_history WHERE actor_id=? AND action='space.create' AND created_at>=?",u,since),r=>String(r.id));
    add('activity',q('SELECT id,created_at AS at FROM space_items WHERE creator_id=? AND created_at>=?',u,since),r=>String(r.id));
    add('participation',q('SELECT item_id,joined_at AS at FROM space_enrollments WHERE user_id=? AND joined_at>=?',u,since),r=>String(r.item_id));
    return events.sort((a,b)=>a.at.localeCompare(b.at));
  };
  const count=(u:string,source:string,start?:string,end?:string)=>{
    const args:(string|number|null)[]=[u];
    let sql="SELECT COUNT(*) n FROM progress_ledger WHERE user_id=? AND kind IN ('friendship','community','conversation','space','activity','participation')";
    if(source!=='all'){sql+=' AND kind=?';args.push(source);}
    if(start){sql+=' AND occurred_at>=?';args.push(start);}
    if(end){sql+=' AND occurred_at<?';args.push(end);}
    return Number(one(sql,...args)?.n??0);
  };
  const missionPeriod=(type:string,now:Date)=>{
    const p=periods(now);
    if(type==='daily'||type==='weekly')return {id:p[type].id,start:p[type].start,end:p[type].end};
    return {id:'all',start:epoch,end:null};
  };
  const missionView=(u:string,m:typeof config.missions[number],now:Date):MissionView=>{
    const p=missionPeriod(m.type,now);
    const done=one('SELECT completed_at FROM progress_missions WHERE user_id=? AND mission_id=? AND period_id=?',u,m.id,p.id);
    return {id:m.id,periodId:p.id,name:m.name,description:m.description,type:m.type,goal:m.goal,xp:m.xp,
      progress:Math.min(m.goal,count(u,m.source,p.start,p.end??undefined)),startsAt:p.start,endsAt:p.end,completedAt:done?String(done.completed_at):null};
  };
  const sync=(u:string)=>{
    const since=ensure(u),now=clock();let changed=false;
    for(const e of collect(u,since)){
      const key=e.kind+':'+e.key,rule=config.sources[e.kind];
      if(one('SELECT 1 FROM progress_ledger WHERE user_id=? AND source_key=?',u,key))continue;
      const day=localDay(new Date(e.at));
      const n=Number(one('SELECT COUNT(*) n FROM progress_ledger WHERE user_id=? AND kind=? AND occurred_at>=? AND occurred_at<?',u,e.kind,dayStart(day),dayStart(shiftDay(day,1)))?.n??0);
      if(n>=rule.daily)continue;
      changed=award(u,key,e.kind,rule.xp,rule.label,e.at)||changed;
    }
    for(const a of config.achievements){
      if(count(u,a.source)<a.goal||one('SELECT 1 FROM progress_achievements WHERE user_id=? AND achievement_id=?',u,a.id))continue;
      run('INSERT INTO progress_achievements VALUES(?,?,?,0,0)',u,a.id,stamp());
      if(a.xp)award(u,'achievement:'+a.id,'achievement',a.xp,'Conquista · '+a.name,stamp());
      notify(u,'progress-achievement',{name:a.name});changed=true;
    }
    for(const m of config.missions){
      const view=missionView(u,m,now);
      if(view.progress<view.goal||view.completedAt)continue;
      run('INSERT INTO progress_missions VALUES(?,?,?,?,?,?)',u,m.id,view.periodId,view.startsAt,view.endsAt,stamp());
      award(u,'mission:'+m.id+':'+view.periodId,'mission',m.xp,'Missão · '+m.name,stamp());
      notify(u,'progress-mission',{name:m.name});changed=true;
    }
    const xp=total(u),level=levelFor(xp).level;
    const previous=Number(one('SELECT last_level FROM progress_users WHERE user_id=?',u)?.last_level??1);
    if(level>previous){
      for(let n=previous+1;n<=level;n++)run('INSERT OR IGNORE INTO progress_levels VALUES(?,?,?)',u,n,stamp());
      run('UPDATE progress_users SET last_level=? WHERE user_id=?',level,u);
      notify(u,'progress-level',{level});changed=true;
    }
    for(const c of config.cosmetics){
      const [kind,value]=c.requirement.split(':');
      const eligible=kind==='level'?level>=Number(value):kind==='achievement'?!!one('SELECT 1 FROM progress_achievements WHERE user_id=? AND achievement_id=?',u,value):kind==='mission'?!!one('SELECT 1 FROM progress_missions WHERE user_id=? AND mission_id=?',u,value):false;
      if(eligible&&!one('SELECT 1 FROM progress_cosmetics WHERE user_id=? AND item_id=?',u,c.id)){
        run('INSERT INTO progress_cosmetics VALUES(?,?,?,0)',u,c.id,stamp());
        notify(u,'progress-reward',{name:c.name});changed=true;
      }
    }
    for(const s of config.seasons){
      const t=now.getTime(),start=Date.parse(s.startsAt),end=Date.parse(s.endsAt);
      const state=t>=end?'end':t>=start?'start':null;
      if(state&&!one('SELECT 1 FROM progress_notices WHERE user_id=? AND notice_key=?',u,s.id+':'+state)){
        run('INSERT INTO progress_notices VALUES(?,?)',u,s.id+':'+state);
        notify(u,'progress-season',{name:s.name,state});changed=true;
      }
    }
    if(changed)emitUser(u,'progress:changed',{});
  };
  const view=(u:string):ProgressionView=>{
    sync(u);const now=clock(),xp=total(u),levels=levelFor(xp);
    const achievements=config.achievements.map((a):AchievementView=>{
      const row=one('SELECT * FROM progress_achievements WHERE user_id=? AND achievement_id=?',u,a.id),hidden=a.hidden&&!row;
      return {id:a.id,name:hidden?'Conquista oculta':a.name,description:hidden?'Continue explorando o Nebula.':a.description,
        category:a.category,rarity:a.rarity,hidden:a.hidden,progress:hidden?0:Math.min(a.goal,count(u,a.source)),goal:hidden?0:a.goal,
        xp:hidden?0:a.xp,unlockedAt:row?String(row.unlocked_at):null,favorite:!!row?.favorite,selected:!!row?.selected};
    });
    const history=q('SELECT * FROM progress_missions WHERE user_id=? ORDER BY completed_at DESC LIMIT 100',u).flatMap(r=>{
      const m=config.missions.find(x=>x.id===r.mission_id);return m?[{id:m.id,periodId:String(r.period_id),name:m.name,description:m.description,type:m.type,goal:m.goal,progress:m.goal,xp:m.xp,startsAt:String(r.starts_at),endsAt:r.ends_at as string|null,completedAt:String(r.completed_at)}]:[];
    });
    return {totalXp:xp,...levels,startedAt:ensure(u),rankingPublic:!!one('SELECT ranking_public FROM progress_users WHERE user_id=?',u)?.ranking_public,
      completedMissions:Number(one('SELECT COUNT(*) n FROM progress_missions WHERE user_id=?',u)?.n??0),
      events:q('SELECT id,kind,xp,label,occurred_at AS occurredAt FROM progress_ledger WHERE user_id=? ORDER BY recorded_at DESC,rowid DESC LIMIT 100',u) as unknown as ProgressEvent[],
      achievements,missions:config.missions.map(m=>missionView(u,m,now)),missionHistory:history,
      cosmetics:config.cosmetics.map((c):CosmeticView=>{const row=one('SELECT * FROM progress_cosmetics WHERE user_id=? AND item_id=?',u,c.id);return {...c,ownedAt:row?String(row.owned_at):null,equipped:!!row?.equipped};}),
      seasons:config.seasons,levelHistory:q('SELECT level,created_at AS createdAt FROM progress_levels WHERE user_id=? ORDER BY level DESC',u) as unknown as ProgressionView['levelHistory']};
  };
  app.get('/api/progression',async r=>view(uid(r)));
  app.get('/api/progression/history',async r=>{
    const u=uid(r),offset=Math.max(0,Math.min(100000,Number.parseInt(String((r.query as Row).offset??0),10)||0));
    const rows=q('SELECT id,kind,xp,label,occurred_at AS occurredAt FROM progress_ledger WHERE user_id=? ORDER BY recorded_at DESC,rowid DESC LIMIT 51 OFFSET ?',u,offset);
    return {items:rows.slice(0,50),nextOffset:rows.length>50?offset+50:null};
  });
  app.put('/api/progression/preferences',async(r,reply)=>{
    const u=uid(r),b=body(r);ensure(u);
    if(typeof b.rankingPublic!=='boolean')return reply.code(400).send({error:'Preferência inválida.'});
    run('UPDATE progress_users SET ranking_public=? WHERE user_id=?',Number(b.rankingPublic),u);lastSnapshot='';return view(u);
  });
  app.put('/api/progression/achievements',async(r,reply)=>{
    const u=uid(r),b=body(r),key=String(b.id??'');sync(u);
    if(!one('SELECT 1 FROM progress_achievements WHERE user_id=? AND achievement_id=?',u,key))return reply.code(404).send({error:'Conquista indisponível.'});
    if(typeof b.favorite!=='boolean'||typeof b.selected!=='boolean')return reply.code(400).send({error:'Preferência inválida.'});
    if(b.selected&&Number(one('SELECT COUNT(*) n FROM progress_achievements WHERE user_id=? AND selected=1 AND achievement_id<>?',u,key)?.n)>=3)
      return reply.code(409).send({error:'Selecione até três conquistas.'});
    run('UPDATE progress_achievements SET favorite=?,selected=? WHERE user_id=? AND achievement_id=?',Number(b.favorite),Number(b.selected),u,key);
    emitUser(u,'progress:changed',{});return view(u);
  });
  app.put('/api/progression/cosmetics',async(r,reply)=>{
    const u=uid(r),b=body(r),key=String(b.id??'');sync(u);
    const item=config.cosmetics.find(c=>c.id===key);
    if(!item||!one('SELECT 1 FROM progress_cosmetics WHERE user_id=? AND item_id=?',u,key)||typeof b.equipped!=='boolean')
      return reply.code(400).send({error:'Item indisponível.'});
    if(b.equipped)for(const c of config.cosmetics.filter(c=>c.category===item.category))
      run('UPDATE progress_cosmetics SET equipped=0 WHERE user_id=? AND item_id=?',u,c.id);
    run('UPDATE progress_cosmetics SET equipped=? WHERE user_id=? AND item_id=?',Number(b.equipped),u,key);
    emitUser(u,'progress:changed',{});return view(u);
  });
  app.get('/api/progression/rankings',async(r,reply)=>{
    const u=uid(r);sync(u);
    const query=r.query as Row,metric=String(query.metric??'xp'),season=String(query.season??''),scope=String(query.scope??'global'),period=String(query.period??'all');
    if(!['xp','level','achievements','activity'].includes(metric)||!['global','friends'].includes(scope)||!['all','day','week','month'].includes(period))return reply.code(400).send({error:'Filtro inválido.'});
    const s=season?config.seasons.find(x=>x.id===season):null;
    if(season&&!s)return reply.code(404).send({error:'Temporada não encontrada.'});
    const now=clock(),p=periods(now),day=localDay(now),month=day.slice(0,7);
    const start=s?.startsAt??(period==='day'?p.daily.start:period==='week'?p.weekly.start:period==='month'?dayStart(month+'-01'):null);
    const nextMonth=new Date(Date.parse(month+'-01T12:00:00Z'));nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);
    const end=s?.endsAt??(period==='day'?p.daily.end:period==='week'?p.weekly.end:period==='month'?dayStart(nextMonth.toISOString().slice(0,10)):null);
    const friends=new Set(q('SELECT CASE WHEN a=? THEN b ELSE a END id FROM friendships WHERE a=? OR b=?',u,u,u).map(x=>String(x.id)));
    const rows:RankingRow[]=[];
    for(const p of q('SELECT p.user_id,p.ranking_public,u.username,u.display_name FROM progress_users p JOIN users u ON u.id=p.user_id')){
      const id=String(p.user_id);if(id!==u&&(!p.ranking_public||(scope==='friends'&&!friends.has(id))))continue;
      const xp=Number(one('SELECT COALESCE(SUM(xp),0) n FROM progress_ledger WHERE user_id=? AND (? IS NULL OR occurred_at>=?) AND (? IS NULL OR occurred_at<?)',id,start,start,end,end)?.n??0);
      const level=levelFor(xp).level;
      const value=metric==='xp'?xp:metric==='level'?level:metric==='achievements'?Number(one('SELECT COUNT(*) n FROM progress_achievements WHERE user_id=? AND (? IS NULL OR unlocked_at>=?) AND (? IS NULL OR unlocked_at<?)',id,start,start,end,end)?.n??0):Number(one("SELECT COUNT(*) n FROM progress_ledger WHERE user_id=? AND kind IN ('friendship','community','conversation','space','activity','participation') AND (? IS NULL OR occurred_at>=?) AND (? IS NULL OR occurred_at<?)",id,start,start,end,end)?.n??0);
      rows.push({userId:id,username:String(p.username),displayName:String(p.display_name),position:0,value,level,xp});
    }
    rows.sort((a,b)=>b.value-a.value||a.userId.localeCompare(b.userId));
    rows.forEach((x,i)=>{x.position=i&&rows[i-1].value===x.value?rows[i-1].position:i+1;});
    const key=[metric,scope,season||period,scope==='friends'?u:''].join(':'),self=rows.find(x=>x.userId===u)??null;
    if(self){
      run('INSERT INTO progress_ranks VALUES(?,?,?,?,?) ON CONFLICT(user_id,ranking_key,day) DO UPDATE SET position=excluded.position,value=excluded.value',u,key,day,self.position,self.value);
    }
    const term=String(query.q??'').toLowerCase().slice(0,80),filtered=rows.filter(x=>(x.displayName+' '+x.username).toLowerCase().includes(term));
    const offset=Math.max(0,Math.min(100000,Number.parseInt(String(query.offset??0),10)||0));
    return {rows:filtered.slice(offset,offset+20),self,nextOffset:filtered.length>offset+20?offset+20:null,
      history:q('SELECT day AS date,position,value FROM progress_ranks WHERE user_id=? AND ranking_key=? ORDER BY day DESC LIMIT 90',u,key) as unknown as RankingPage['history']} satisfies RankingPage;
  });
  const snapshot=()=>{
    const day=localDay(clock());if(day===lastSnapshot)return;
    const publicUsers=q('SELECT user_id FROM progress_users WHERE ranking_public=1');
    const rows=publicUsers.map(r=>{const u=String(r.user_id);sync(u);return {u,xp:total(u)};}).sort((a,b)=>b.xp-a.xp||a.u.localeCompare(b.u));
    let position=0,previous=-1;
    rows.forEach((r,i)=>{
      if(r.xp!==previous)position=i+1;previous=r.xp;
      const key='xp:global:all:';
      const exists=one('SELECT 1 FROM progress_ranks WHERE user_id=? AND ranking_key=? AND day=?',r.u,key,day);
      const old=one('SELECT position FROM progress_ranks WHERE user_id=? AND ranking_key=? AND day<? ORDER BY day DESC LIMIT 1',r.u,key,day);
      if(!exists&&old&&Math.abs(Number(old.position)-position)>=3)notify(r.u,'progress-ranking',{position});
      run('INSERT INTO progress_ranks VALUES(?,?,?,?,?) ON CONFLICT(user_id,ranking_key,day) DO UPDATE SET position=excluded.position,value=excluded.value',r.u,key,day,position,r.xp);
    });
    lastSnapshot=day;
  };
  return {sync,snapshot,close:()=>{}};
}
