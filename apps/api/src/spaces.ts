import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Space, SpaceHistory, SpaceItem, SpaceItemKind, SpaceItemStatus, SpaceRoom, SpaceRoomKind } from '../../../packages/shared/src/spaces';

type Row = Record<string, unknown>;
type SqlValue = string | number | null;
type Dependencies = {
  q:(sql:string,...args:SqlValue[])=>Row[];
  run:(sql:string,...args:SqlValue[])=>void;
  id:()=>string;
  member:(spaceId:string,userId:string)=>boolean;
  can:(spaceId:string,userId:string,permission:string,channelId?:string)=>boolean;
  notify:(userId:string,type:string,data:unknown)=>void;
  emitUser:(userId:string,event:string,data:unknown)=>void;
};
type Request = FastifyRequest & {user:{id:string}};
type Params = {id:string; roomId:string; itemId:string};
const bodyOf=(req:FastifyRequest)=> (req.body??{}) as Record<string,unknown>;
const paramsOf=(req:FastifyRequest)=>req.params as Params;
const userOf=(req:FastifyRequest)=>(req as Request).user.id;
const text=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
const number=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max?v:null;
const roomKinds:SpaceRoomKind[]=['conversation','meeting','planning','information'];
const itemKinds:SpaceItemKind[]=['activity','event','competition'];
const statuses:SpaceItemStatus[]=['planned','open','active','finished','cancelled'];

export function registerSpaces(app:FastifyInstance,d:Dependencies){
  const {q,run,id,member,can,notify,emitUser}=d;
  const stamp=()=>new Date().toISOString();
  // Spaces share the existing community, its channels and its membership.
  // Only Space-specific information is stored in the tables below.
  const history=(sid:string,uid:string,action:string,detail:string)=>{
    run('INSERT INTO space_history VALUES(?,?,?,?,?,?)',id(),sid,uid,action,detail,stamp());
  };
  const announce=(sid:string,kind:string,itemId?:string)=>{
    for(const row of q('SELECT user_id FROM server_members WHERE server_id=?',sid))
      emitUser(String(row.user_id),'spaces:changed',{spaceId:sid,kind,itemId});
  };
  const find=(sid:string)=>q('SELECT s.*,p.rules,p.linked,p.category FROM space_profiles p JOIN servers s ON s.id=p.server_id WHERE p.server_id=?',sid)[0];
  const summarize=(row:Row,uid:string):Space=>{
    const sid=String(row.id);
    let visual:Record<string,string>={};
    try{visual=JSON.parse(String(row.visual_json)) as Record<string,string>;}catch{}
    return {id:sid,name:String(row.name),description:String(row.description),privacy:row.privacy as Space['privacy'],
      icon:row.icon as string|null,banner:row.banner as string|null,ownerId:String(row.owner_id),createdAt:String(row.created_at),
      memberCount:Number(q('SELECT COUNT(*) n FROM server_members WHERE server_id=?',sid)[0]?.n??0),
      member:member(sid,uid),favorite:!!q('SELECT 1 FROM space_favorites WHERE server_id=? AND user_id=?',sid,uid).length,
      rules:String(row.rules??''),gameTag:String(row.game_tag??''),category:String(row.category??''),welcome:String(row.welcome??''),visual,linkedServer:!!row.linked};
  };
  const callExisting=async(req:FastifyRequest,method:'POST'|'PATCH'|'DELETE',url:string,payload?:Record<string,unknown>)=>{
    const response=await app.inject({method,url,headers:{authorization:String(req.headers.authorization??'')},payload});
    return {status:response.statusCode,data:response.json() as Record<string,unknown>};
  };
  const itemView=(row:Row,uid:string):SpaceItem=>{
    const itemId=String(row.id),capacity=Number(row.capacity);
    const entries=q('SELECT user_id,reminder_minutes FROM space_enrollments WHERE item_id=? ORDER BY joined_at,user_id',itemId);
    const index=entries.findIndex(e=>e.user_id===uid);
    let status=row.status as SpaceItemStatus;
    if(status==='open'&&entries.length>=capacity)status='full';
    return {id:itemId,spaceId:String(row.server_id),kind:row.kind as SpaceItemKind,title:String(row.title),
      description:String(row.description),game:String(row.game),image:String(row.image),creatorId:String(row.creator_id),
      creatorName:String(row.display_name??''),startsAt:String(row.starts_at),durationMinutes:Number(row.duration_minutes),
      capacity,requirements:String(row.requirements),status,createdAt:String(row.created_at),
      participantCount:Math.min(entries.length,capacity),participation:index<0?null:index<capacity?'confirmed':'waiting',
      reminderMinutes:index<0?null:entries[index].reminder_minutes as number|null};
  };
  const getItem=(sid:string,iid:string)=>q('SELECT i.*,u.display_name FROM space_items i JOIN users u ON u.id=i.creator_id WHERE i.id=? AND i.server_id=?',iid,sid)[0];
  const itemFields=(b:Record<string,unknown>)=>{
    const title=text(b.title,100),description=text(b.description,2000),game=text(b.game,100),requirements=text(b.requirements,1000);
    const kind=b.kind as SpaceItemKind,status=b.status as SpaceItemStatus,startsAt=text(b.startsAt,40);
    const duration=number(b.durationMinutes,1,10080),capacity=number(b.capacity,1,10000);
    const image=text(b.image,500);
    if(title.length<2||!itemKinds.includes(kind)||!statuses.includes(status)||!Number.isFinite(Date.parse(startsAt))||duration===null||capacity===null||
      (image&&!/^https?:\/\//i.test(image)))return null;
    return {title,description,game,requirements,kind,status,startsAt:new Date(startsAt).toISOString(),duration,capacity,image};
  };
  const requireMember=(sid:string,uid:string)=>!!find(sid)&&member(sid,uid);
  const pageOffset=(v:unknown)=>Math.max(0,Math.min(100000,Number.parseInt(String(v??0),10)||0));

  app.get('/api/spaces',async(req)=>{
    const uid=userOf(req),query=req.query as Record<string,unknown>,offset=pageOffset(query.offset),term=text(query.q,100);
    const joined=q('SELECT s.*,p.rules,p.linked,p.category FROM space_profiles p JOIN servers s ON s.id=p.server_id JOIN server_members m ON m.server_id=s.id WHERE m.user_id=? ORDER BY s.name',uid).map(r=>summarize(r,uid));
    const category=text(query.category,60);
    const order=query.sort==='recent'?'s.created_at DESC,s.id':'(SELECT COUNT(*) FROM server_members m WHERE m.server_id=s.id) DESC,s.created_at DESC,s.id';
    const rows=q(`SELECT s.*,p.rules,p.linked,p.category FROM space_profiles p JOIN servers s ON s.id=p.server_id WHERE s.privacy='public' AND (?='' OR p.category=?) AND (?='' OR s.name LIKE ? OR s.description LIKE ? OR s.game_tag LIKE ?) ORDER BY ${order} LIMIT 21 OFFSET ?`,category,category,term,`%${term}%`,`%${term}%`,`%${term}%`,offset);
    const invitations=q('SELECT i.id,i.server_id,s.name,u.display_name,i.created_at,i.code FROM space_invitations i JOIN servers s ON s.id=i.server_id JOIN users u ON u.id=i.from_id WHERE i.to_id=? AND i.state=? ORDER BY i.created_at DESC',uid,'pending').map(r=>({id:r.id,spaceId:r.server_id,spaceName:r.name,fromName:r.display_name,createdAt:r.created_at,code:r.code}));
    return {joined,discovery:{items:rows.slice(0,20).map(r=>summarize(r,uid)),nextOffset:rows.length>20?offset+20:null},invitations};
  });
  app.post('/api/spaces',async(req,reply)=>{
    const uid=userOf(req),b=bodyOf(req),existing=text(b.serverId,24);
    let sid=existing;
    if(sid){
      if(!can(sid,uid,'manageServer')||!member(sid,uid))return reply.code(403).send({error:'Não foi possível associar esta comunidade.'});
      if(find(sid))return reply.code(409).send({error:'Esta comunidade já está associada a um Space.'});
    }else{
      const created=await callExisting(req,'POST','/api/servers',b);
      if(created.status>=400)return reply.code(created.status).send(created.data);
      sid=String(created.data.id);
      if(b.visual){
        const updated=await callExisting(req,'PATCH',`/api/servers/${sid}`,{...b,welcome:text(b.welcome,500)});
        if(updated.status>=400){
          await callExisting(req,'DELETE',`/api/servers/${sid}`);
          return reply.code(updated.status).send(updated.data);
        }
      }
    }
    run('INSERT INTO space_profiles(server_id,rules,linked,category) VALUES(?,?,?,?)',sid,text(b.rules,4000),existing?1:0,text(b.category,60));
    history(sid,uid,existing?'space.link':'space.create',existing?'Comunidade associada':'Space criado');
    announce(sid,'created');
    return {id:sid};
  });
  app.get('/api/spaces/:id',async(req,reply)=>{
    const sid=paramsOf(req).id,uid=userOf(req),row=find(sid);
    if(!row||(!member(sid,uid)&&row.privacy!=='public'))return reply.code(404).send({error:'Space não encontrado.'});
    const space=summarize(row,uid);
    if(!space.member)return {space,rooms:[],items:[],history:[],nextHistoryOffset:null};
    const rooms=q('SELECT c.*,r.kind AS space_kind FROM server_channels c LEFT JOIN space_rooms r ON r.channel_id=c.id WHERE c.server_id=? ORDER BY c.position,c.created_at',sid)
      .filter(c=>can(sid,uid,'viewChannels',String(c.id))).map((c):SpaceRoom=>({id:String(c.id),name:String(c.name),description:String(c.description),
        kind:(c.space_kind??(c.kind==='announcement'?'information':'conversation')) as SpaceRoomKind,position:Number(c.position),isPrivate:!!c.is_private,
        categoryId:c.category_id as string|null,topic:String(c.topic??'')}));
    const items=q('SELECT i.*,u.display_name FROM space_items i JOIN users u ON u.id=i.creator_id WHERE i.server_id=? ORDER BY i.starts_at DESC LIMIT 200',sid).map(r=>itemView(r,uid));
    const offset=pageOffset((req.query as Row).historyOffset);
    const rows=q('SELECT h.id,h.action,h.detail,h.created_at AS createdAt,u.display_name AS actorName FROM space_history h JOIN users u ON u.id=h.actor_id WHERE h.server_id=? ORDER BY h.created_at DESC,h.rowid DESC LIMIT 21 OFFSET ?',sid,offset) as unknown as SpaceHistory[];
    return {space,rooms,items,history:rows.slice(0,20),nextHistoryOffset:rows.length>20?offset+20:null};
  });
  app.patch('/api/spaces/:id',async(req,reply)=>{
    const sid=paramsOf(req).id,uid=userOf(req),b=bodyOf(req);
    if(!find(sid)||!can(sid,uid,'manageServer'))return reply.code(403).send({error:'Sem acesso à edição.'});
    const updated=await callExisting(req,'PATCH',`/api/servers/${sid}`,b);
    if(updated.status>=400)return reply.code(updated.status).send(updated.data);
    run('UPDATE space_profiles SET rules=?,category=? WHERE server_id=?',text(b.rules,4000),text(b.category,60),sid);
    history(sid,uid,'space.update','Informações atualizadas');announce(sid,'updated');return {ok:true};
  });
  app.delete('/api/spaces/:id',async(req,reply)=>{
    const sid=paramsOf(req).id,uid=userOf(req),space=find(sid);
    if(!space)return reply.code(404).send({error:'Space não encontrado.'});
    if(space.owner_id!==uid)return reply.code(403).send({error:'Apenas o proprietário pode excluir o Space.'});
    const recipients=q('SELECT user_id FROM server_members WHERE server_id=?',sid);
    if(!space.linked){
      const result=await callExisting(req,'DELETE',`/api/servers/${sid}`);
      if(result.status>=400)return reply.code(result.status).send(result.data);
    }
    for(const table of ['space_results','space_enrollments'])run(`DELETE FROM ${table} WHERE item_id IN (SELECT id FROM space_items WHERE server_id=?)`,sid);
    for(const table of ['space_items','space_history','space_invitations','space_favorites'])run(`DELETE FROM ${table} WHERE server_id=?`,sid);
    run('DELETE FROM space_rooms WHERE channel_id IN (SELECT id FROM server_channels WHERE server_id=?)',sid);
    run('DELETE FROM space_profiles WHERE server_id=?',sid);
    for(const row of recipients)emitUser(String(row.user_id),'spaces:changed',{spaceId:sid,kind:'deleted'});
    return {ok:true};
  });
  app.put('/api/spaces/:id/favorite',async(req,reply)=>{
    const sid=paramsOf(req).id,uid=userOf(req),b=bodyOf(req),row=find(sid);
    if(!row||(!member(sid,uid)&&row.privacy!=='public'))return reply.code(404).send({error:'Space não encontrado.'});
    if(typeof b.favorite!=='boolean')return reply.code(400).send({error:'Preferência inválida.'});
    if(b.favorite)run('INSERT OR IGNORE INTO space_favorites VALUES(?,?)',sid,uid);
    else run('DELETE FROM space_favorites WHERE server_id=? AND user_id=?',sid,uid);
    return {ok:true};
  });
  app.post('/api/spaces/:id/join',async(req,reply)=>{
    const sid=paramsOf(req).id,uid=userOf(req);
    const space=find(sid);
    if(!space||space.privacy!=='public')return reply.code(404).send({error:'Entre neste Space por convite.'});
    const result=await callExisting(req,'POST',`/api/servers/${sid}/join`,{});
    if(result.status>=400)return reply.code(result.status).send(result.data);
    history(sid,uid,'member.join','Entrada no Space');announce(sid,'membership');return {ok:true};
  });
  app.post('/api/spaces/:id/leave',async(req,reply)=>{
    const sid=paramsOf(req).id,uid=userOf(req);
    if(!requireMember(sid,uid))return reply.code(404).send({error:'Space não encontrado.'});
    const result=await callExisting(req,'POST',`/api/servers/${sid}/leave`,{});
    if(result.status>=400)return reply.code(result.status).send(result.data);
    history(sid,uid,'member.leave','Saída do Space');announce(sid,'membership');return {ok:true};
  });
  app.post('/api/spaces/:id/invitations',async(req,reply)=>{
    const sid=paramsOf(req).id,uid=userOf(req),target=text(bodyOf(req).userId,80);
    if(!find(sid)||!target||!q('SELECT 1 FROM friendships WHERE (a=? AND b=?) OR (a=? AND b=?)',uid,target,target,uid).length)
      return reply.code(400).send({error:'Escolha um amigo para convidar.'});
    const invite=await callExisting(req,'POST',`/api/servers/${sid}/invites`,{expiresHours:24,maxUses:1});
    if(invite.status>=400)return reply.code(invite.status).send(invite.data);
    const iid=id(),code=String(invite.data.code);
    run('INSERT INTO space_invitations VALUES(?,?,?,?,?,?,?)',iid,sid,uid,target,code,'pending',stamp());
    notify(target,'space-invite',{spaceId:sid,invitationId:iid});history(sid,uid,'invite.create','Convite enviado');
    return {id:iid};
  });
  app.post('/api/spaces/invitations/:id/:action',async(req,reply)=>{
    const p=req.params as {id:string;action:string},uid=userOf(req);
    const row=q("SELECT * FROM space_invitations WHERE id=? AND to_id=? AND state='pending'",p.id,uid)[0];
    if(!row||!['accept','decline'].includes(p.action))return reply.code(404).send({error:'Convite não encontrado.'});
    if(p.action==='accept'){
      const result=await callExisting(req,'POST',`/api/invites/${String(row.code)}/accept`,{});
      if(result.status>=400)return reply.code(result.status).send(result.data);
      history(String(row.server_id),uid,'member.join','Entrada por convite');announce(String(row.server_id),'membership');
    }
    run('UPDATE space_invitations SET state=? WHERE id=?',p.action==='accept'?'accepted':'declined',p.id);
    return {spaceId:row.server_id};
  });
  app.post('/api/spaces/:id/rooms',async(req,reply)=>{
    const sid=paramsOf(req).id,uid=userOf(req),b=bodyOf(req),kind=b.kind as SpaceRoomKind;
    if(!find(sid)||!can(sid,uid,'manageChannels'))return reply.code(403).send({error:'Sem acesso à criação de salas.'});
    if(!roomKinds.includes(kind))return reply.code(400).send({error:'Tipo de sala inválido.'});
    const result=await callExisting(req,'POST',`/api/servers/${sid}/channels`,{...b,kind:kind==='information'?'announcement':'text'});
    if(result.status>=400)return reply.code(result.status).send(result.data);
    run('INSERT INTO space_rooms VALUES(?,?)',String(result.data.id),kind);
    history(sid,uid,'room.create',text(b.name,60));announce(sid,'rooms');return result.data;
  });
  app.patch('/api/spaces/:id/rooms/:roomId',async(req,reply)=>{
    const {id:sid,roomId}=paramsOf(req),uid=userOf(req),b=bodyOf(req),kind=b.kind as SpaceRoomKind;
    if(!find(sid)||!can(sid,uid,'manageChannels'))return reply.code(403).send({error:'Sem acesso à edição de salas.'});
    if(!roomKinds.includes(kind))return reply.code(400).send({error:'Tipo de sala inválido.'});
    const result=await callExisting(req,'PATCH',`/api/servers/${sid}/channels/${roomId}`,b);
    if(result.status>=400)return reply.code(result.status).send(result.data);
    run('INSERT OR REPLACE INTO space_rooms VALUES(?,?)',roomId,kind);
    history(sid,uid,'room.update',text(b.name,60));announce(sid,'rooms');return {ok:true};
  });
  app.delete('/api/spaces/:id/rooms/:roomId',async(req,reply)=>{
    const {id:sid,roomId}=paramsOf(req),uid=userOf(req);
    if(!find(sid))return reply.code(404).send({error:'Space não encontrado.'});
    const result=await callExisting(req,'DELETE',`/api/servers/${sid}/channels/${roomId}`);
    if(result.status>=400)return reply.code(result.status).send(result.data);
    history(sid,uid,'room.delete',roomId);announce(sid,'rooms');return {ok:true};
  });
  app.post('/api/spaces/:id/items',async(req,reply)=>{
    const sid=paramsOf(req).id,uid=userOf(req),f=itemFields(bodyOf(req));
    if(!requireMember(sid,uid)||!can(sid,uid,'sendMessages'))return reply.code(403).send({error:'Sem acesso à criação de atividades.'});
    if(!f)return reply.code(400).send({error:'Revise os dados da atividade.'});
    const iid=id();
    run('INSERT INTO space_items VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',iid,sid,f.kind,f.title,f.description,f.game,f.image,uid,f.startsAt,f.duration,f.capacity,f.requirements,f.status,stamp(),stamp());
    history(sid,uid,'item.create',f.title);announce(sid,'items',iid);return {id:iid};
  });
  app.patch('/api/spaces/:id/items/:itemId',async(req,reply)=>{
    const {id:sid,itemId}=paramsOf(req),uid=userOf(req),old=getItem(sid,itemId),f=itemFields(bodyOf(req));
    if(!old||!requireMember(sid,uid)||(old.creator_id!==uid&&!can(sid,uid,'manageServer')))return reply.code(403).send({error:'Sem acesso à edição.'});
    if(!f||f.kind!==old.kind)return reply.code(400).send({error:'Revise os dados da atividade.'});
    run('UPDATE space_items SET title=?,description=?,game=?,image=?,starts_at=?,duration_minutes=?,capacity=?,requirements=?,status=?,updated_at=? WHERE id=?',
      f.title,f.description,f.game,f.image,f.startsAt,f.duration,f.capacity,f.requirements,f.status,stamp(),itemId);
    history(sid,uid,'item.update',f.title);announce(sid,'items',itemId);
    for(const e of q('SELECT user_id FROM space_enrollments WHERE item_id=?',itemId))if(e.user_id!==uid)notify(String(e.user_id),'space-item-update',{spaceId:sid,itemId});
    return {ok:true};
  });
  app.put('/api/spaces/:id/items/:itemId/participation',async(req,reply)=>{
    const {id:sid,itemId}=paramsOf(req),uid=userOf(req),b=bodyOf(req),item=getItem(sid,itemId);
    if(!item||!requireMember(sid,uid))return reply.code(404).send({error:'Atividade não encontrada.'});
    if(typeof b.join!=='boolean')return reply.code(400).send({error:'Inscrição inválida.'});
    if(b.join){
      if(!['open','planned'].includes(String(item.status)))return reply.code(409).send({error:'Inscrições encerradas.'});
      const reminder=b.reminderMinutes==null?null:number(b.reminderMinutes,1,10080);
      if(b.reminderMinutes!=null&&reminder===null)return reply.code(400).send({error:'Lembrete inválido.'});
      run('INSERT INTO space_enrollments VALUES(?,?,?,?,NULL) ON CONFLICT(item_id,user_id) DO UPDATE SET reminder_minutes=excluded.reminder_minutes',itemId,uid,stamp(),reminder);
    }else run('DELETE FROM space_enrollments WHERE item_id=? AND user_id=?',itemId,uid);
    history(sid,uid,b.join?'item.join':'item.leave',String(item.title));announce(sid,'items',itemId);
    if(item.creator_id!==uid)notify(String(item.creator_id),'space-participation',{spaceId:sid,itemId,userId:uid});
    return itemView(item,uid);
  });
  app.get('/api/spaces/:id/items/:itemId/participants',async(req,reply)=>{
    const {id:sid,itemId}=paramsOf(req),uid=userOf(req);
    if(!getItem(sid,itemId)||!requireMember(sid,uid))return reply.code(404).send({error:'Atividade não encontrada.'});
    return q('SELECT u.id,u.username,u.display_name AS displayName,e.joined_at AS joinedAt FROM space_enrollments e JOIN users u ON u.id=e.user_id WHERE e.item_id=? ORDER BY e.joined_at,e.user_id',itemId);
  });
  app.get('/api/spaces/:id/items/:itemId/results',async(req,reply)=>{
    const {id:sid,itemId}=paramsOf(req),uid=userOf(req);
    if(!getItem(sid,itemId)||!requireMember(sid,uid))return reply.code(404).send({error:'Competição não encontrada.'});
    return q('SELECT r.id,r.item_id AS itemId,r.user_id AS userId,u.display_name AS displayName,r.points,r.evidence,r.recorded_by AS recordedBy,r.created_at AS createdAt FROM space_results r JOIN users u ON u.id=r.user_id WHERE r.item_id=? ORDER BY r.created_at DESC,r.rowid DESC',itemId);
  });
  app.post('/api/spaces/:id/items/:itemId/results',async(req,reply)=>{
    const {id:sid,itemId}=paramsOf(req),uid=userOf(req),item=getItem(sid,itemId),b=bodyOf(req);
    if(!item||item.kind!=='competition'||!requireMember(sid,uid)||!can(sid,uid,'manageServer'))return reply.code(403).send({error:'Sem acesso ao registro de resultados.'});
    const target=text(b.userId,80),points=number(b.points,0,1000000),evidence=text(b.evidence,1000);
    if(points===null||!evidence||!q('SELECT 1 FROM space_enrollments WHERE item_id=? AND user_id=?',itemId,target).length)
      return reply.code(400).send({error:'Informe participante inscrito, pontuação e referência do resultado.'});
    run('INSERT INTO space_results VALUES(?,?,?,?,?,?,?)',id(),itemId,target,points,evidence,uid,stamp());
    history(sid,uid,'competition.result',String(item.title));announce(sid,'items',itemId);return {ok:true};
  });
  // Scheduled transitions and reminders run while the API is online.
  const reminders=setInterval(()=>{
    const now=Date.now();
    for(const r of q("SELECT e.item_id,e.user_id,e.reminder_minutes,i.server_id,i.title,i.starts_at FROM space_enrollments e JOIN space_items i ON i.id=e.item_id WHERE e.reminder_minutes IS NOT NULL AND e.reminded_at IS NULL AND i.status IN ('planned','open')")){
      const remaining=Date.parse(String(r.starts_at))-now;
      if(remaining>=0&&remaining<=Number(r.reminder_minutes)*60000){
        notify(String(r.user_id),'space-reminder',{spaceId:r.server_id,itemId:r.item_id,title:r.title});
        run('UPDATE space_enrollments SET reminded_at=? WHERE item_id=? AND user_id=?',stamp(),String(r.item_id),String(r.user_id));
      }
    }
    for(const item of q("SELECT id,server_id,title,creator_id,starts_at,duration_minutes,status FROM space_items WHERE status IN ('planned','open','active')")){
      const start=Date.parse(String(item.starts_at)),end=start+Number(item.duration_minutes)*60000;
      const next=now>=end?'finished':now>=start?'active':null;
      if(!next||next===item.status)continue;
      run('UPDATE space_items SET status=?,updated_at=? WHERE id=?',next,stamp(),String(item.id));
      history(String(item.server_id),String(item.creator_id),next==='active'?'item.start':'item.finish',String(item.title));
      if(next==='active')for(const e of q('SELECT user_id FROM space_enrollments WHERE item_id=?',String(item.id)))
        notify(String(e.user_id),'space-start',{spaceId:item.server_id,itemId:item.id,title:item.title});
      announce(String(item.server_id),'items',String(item.id));
    }
  },60000);
  reminders.unref();
  return ()=>clearInterval(reminders);
}

export const spacesSchema=`
CREATE TABLE IF NOT EXISTS space_profiles(server_id TEXT PRIMARY KEY REFERENCES servers(id) ON DELETE CASCADE,rules TEXT NOT NULL DEFAULT '',linked INTEGER NOT NULL DEFAULT 0,category TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS space_rooms(channel_id TEXT PRIMARY KEY REFERENCES server_channels(id) ON DELETE CASCADE,kind TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS space_favorites(server_id TEXT REFERENCES space_profiles(server_id) ON DELETE CASCADE,user_id TEXT REFERENCES users(id) ON DELETE CASCADE,PRIMARY KEY(server_id,user_id));
CREATE TABLE IF NOT EXISTS space_invitations(id TEXT PRIMARY KEY,server_id TEXT REFERENCES space_profiles(server_id) ON DELETE CASCADE,from_id TEXT REFERENCES users(id),to_id TEXT REFERENCES users(id),code TEXT NOT NULL,state TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS space_items(id TEXT PRIMARY KEY,server_id TEXT REFERENCES space_profiles(server_id) ON DELETE CASCADE,kind TEXT NOT NULL,title TEXT NOT NULL,description TEXT NOT NULL,game TEXT NOT NULL,image TEXT NOT NULL,creator_id TEXT REFERENCES users(id),starts_at TEXT NOT NULL,duration_minutes INTEGER NOT NULL,capacity INTEGER NOT NULL,requirements TEXT NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS space_enrollments(item_id TEXT REFERENCES space_items(id) ON DELETE CASCADE,user_id TEXT REFERENCES users(id),joined_at TEXT NOT NULL,reminder_minutes INTEGER,reminded_at TEXT,PRIMARY KEY(item_id,user_id));
CREATE TABLE IF NOT EXISTS space_results(id TEXT PRIMARY KEY,item_id TEXT REFERENCES space_items(id) ON DELETE CASCADE,user_id TEXT REFERENCES users(id),points INTEGER NOT NULL,evidence TEXT NOT NULL,recorded_by TEXT REFERENCES users(id),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS space_history(id TEXT PRIMARY KEY,server_id TEXT REFERENCES space_profiles(server_id) ON DELETE CASCADE,actor_id TEXT REFERENCES users(id),action TEXT NOT NULL,detail TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS space_items_schedule ON space_items(server_id,starts_at);
CREATE INDEX IF NOT EXISTS space_invitations_recipient ON space_invitations(to_id,state);
CREATE INDEX IF NOT EXISTS space_history_order ON space_history(server_id,created_at);
`;
