import {useCallback,useEffect,useMemo,useState,type FormEvent} from 'react';
import {ArrowLeft,CalendarDays,Clock,Compass,Gamepad2,Hash,Heart,History,LoaderCircle,LogIn,LogOut,MessageCircle,Plus,Radio,Search,Settings,Trophy,UserPlus,Users,X} from 'lucide-react';
import type {CommunityMember,CommunityRole,CommunityServer,Game,SocialUser,Space,SpaceDetails,SpaceHome,SpaceItem,SpaceItemKind,SpaceItemStatus,SpaceResult,SpaceRoom,SpaceRoomKind} from '../../../../packages/shared/src';
import {call} from './voice/VoicePanel';
import './spaces.css';

type Props={onSocial:()=>void;onCommunities:(id?:string)=>void;onNotice:(s:string)=>void;games:Game[];initialSpaceId?:string|null};
type Tab='overview'|'rooms'|'schedule'|'competitions'|'members'|'history';
type FormField={key:string;label:string;type?:'text'|'textarea'|'number'|'datetime-local'|'select'|'color';options?:[string,string][];required?:boolean;min?:number;max?:number};
type DialogState={title:string;fields:FormField[];values:Record<string,string>;submit:(v:Record<string,string>)=>Promise<void>};
const privacyOptions:[string,string][]=[['public','Público'],['private','Privado'],['unlisted','Não listado']];
const roomOptions:[string,string][]=[['conversation','Conversa'],['meeting','Encontro'],['planning','Organização'],['information','Informações']];
const kindOptions:[string,string][]=[['activity','Atividade'],['event','Evento'],['competition','Competição']];
const statusOptions:[string,string][]=[['planned','Planejada'],['open','Inscrições abertas'],['active','Em andamento'],['finished','Finalizada'],['cancelled','Cancelada']];
const statusNames:Record<SpaceItemStatus,string>={planned:'Planejada',open:'Inscrições abertas',full:'Lotada',active:'Em andamento',finished:'Finalizada',cancelled:'Cancelada'};
const kindNames:Record<SpaceItemKind,string>={activity:'Atividade',event:'Evento',competition:'Competição'};
const roomNames:Record<SpaceRoomKind,string>={conversation:'Conversa',meeting:'Encontro',planning:'Organização',information:'Informações'};
const req=<T,>(method:string,path:string,body?:unknown)=>window.nebula.social.request<T>(method,path,body);
const date=(s:string)=>new Date(s).toLocaleString('pt-BR',{dateStyle:'medium',timeStyle:'short'});
const localDate=(s:Date)=>new Date(s.getTime()-s.getTimezoneOffset()*60000).toISOString().slice(0,16);
const initialHome:SpaceHome={joined:[],discovery:{items:[],nextOffset:null},invitations:[]};
const errorText=(e:unknown)=>e instanceof Error?e.message:'Não foi possível concluir a operação.';
const gradient=(v:Record<string,string>)=>`${v.gradient==='radial'?'radial-gradient(circle':'linear-gradient(125deg'},${v.primary??'#8B5CF6'},${v.secondary??'#171320'})`;

function Editor({dialog,close}:{dialog:DialogState;close:()=>void}){
 const [values,setValues]=useState(dialog.values),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const submit=async(e:FormEvent)=>{e.preventDefault();setBusy(true);setError('');try{await dialog.submit(values);close();}catch(err){setError(errorText(err));}finally{setBusy(false);}};
 return <div className="spaces-modal-backdrop"><form className="spaces-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-label={dialog.title}>
   <header><h2>{dialog.title}</h2><button type="button" onClick={close} aria-label="Fechar"><X size={18}/></button></header>
   {dialog.fields.map((f,i)=><label key={f.key}>{f.label}
     {f.type==='textarea'?<textarea autoFocus={!i} required={f.required} value={values[f.key]??''} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value}))}/>:
      f.type==='select'?<select autoFocus={!i} value={values[f.key]??''} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value}))}>{f.options?.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>:
      <input autoFocus={!i} type={f.type??'text'} required={f.required} min={f.min} max={f.max} value={values[f.key]??''} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value}))}/>}
   </label>)}
   {error&&<p className="spaces-error" role="alert">{error}</p>}
   <footer><button type="button" onClick={close}>Cancelar</button><button className="spaces-primary" disabled={busy}>{busy?'Salvando…':'Salvar'}</button></footer>
 </form></div>;
}
function SpaceCard({space,open,favorite}:{space:Space;open:()=>void;favorite:()=>void}){
 const [art,setArt]=useState<{icon?:string;banner?:string}>({});
 useEffect(()=>{let live=true;setArt({});
  for(const kind of ['icon','banner'] as const)if(space[kind])void window.nebula.social.getServerAsset(space.id,space[kind]!).then(url=>{if(live)setArt(a=>({...a,[kind]:url}));}).catch(()=>{});
  return()=>{live=false;};
 },[space.id,space.icon,space.banner]);
 return <article className="space-card"><button className="space-card-open" onClick={open}>
   <div className="space-card-art" style={{background:art.banner?`center / cover url("${art.banner}")`:gradient(space.visual)}}><span>{art.icon?<img src={art.icon} alt=""/>:space.name.slice(0,2).toUpperCase()}</span></div>
   <div className="space-card-copy"><strong>{space.name}</strong><p>{space.description||'Sem descrição.'}</p><small><Users size={13}/> {space.memberCount} membros · {space.privacy==='public'?'Público':space.privacy==='private'?'Privado':'Não listado'}</small></div>
 </button><button className={'space-favorite '+(space.favorite?'selected':'')} onClick={favorite} aria-label={space.favorite?'Remover favorito':'Favoritar Space'}><Heart size={16} fill={space.favorite?'currentColor':'none'}/></button></article>;
}

export default function SpacesExperience({onSocial,onCommunities,onNotice,games,initialSpaceId}:Props){
 const [home,setHome]=useState<SpaceHome>(initialHome),[details,setDetails]=useState<SpaceDetails|null>(null),[selected,setSelected]=useState<string|null>(initialSpaceId??null);
 const [session,setSession]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[tab,setTab]=useState<Tab>('overview');
 const [sort,setSort]=useState('popular'),[search,setSearch]=useState({query:'',category:'',sort:'popular'});
 const [sessionId,setSessionId]=useState('');
 const [dialog,setDialog]=useState<DialogState|null>(null),[friends,setFriends]=useState<SocialUser[]>([]),[members,setMembers]=useState<CommunityMember[]>([]),[roles,setRoles]=useState<CommunityRole[]>([]);
 const [room,setRoom]=useState<SpaceRoom|null>(null),[messages,setMessages]=useState<{id:string;displayName:string;body:string;createdAt:string}[]>([]),[message,setMessage]=useState('');
 const [assets,setAssets]=useState<{icon:string|null;banner:string|null}>({icon:null,banner:null}),[results,setResults]=useState<SpaceResult[]|null>(null),[participants,setParticipants]=useState<SocialUser[]|null>(null);
 const [filter,setFilter]=useState({game:'',date:'',status:'all'}),[calendar,setCalendar]=useState(false),[historyOffset,setHistoryOffset]=useState<number|null>(null);
 const [feed,setFeed]=useState<SpaceDetails[]>([]),[viewMember,setViewMember]=useState<CommunityMember|null>(null);
 const [month,setMonth]=useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1)),[ranking,setRanking]=useState(false);
 const selectedRef=selected;
 const loadHome=useCallback(async(term='',cat='',order='popular')=>{const status=await window.nebula.social.status();setSession(status.tokenReady);setSessionId(status.user?.id??'');if(!status.tokenReady)return;
   setHome(await req<SpaceHome>('GET','/api/spaces?q='+encodeURIComponent(term)+'&category='+encodeURIComponent(cat)+'&sort='+order));},[]);
 const loadDetails=useCallback(async(id:string)=>{const d=await req<SpaceDetails>('GET','/api/spaces/'+id);setDetails(d);
   if(d.space.member){const [m,r]=await Promise.all([req<CommunityMember[]>('GET',`/api/servers/${id}/members`),req<CommunityRole[]>('GET',`/api/servers/${id}/roles`)]);setMembers(m);setRoles(r);}
 },[]);
 const refresh=useCallback(async()=>{try{setError('');await loadHome(search.query,search.category,search.sort);if(selectedRef)await loadDetails(selectedRef);}catch(e){setError(errorText(e));}finally{setLoading(false);}},[loadHome,loadDetails,search,selectedRef]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{let live=true;
   if(!home.joined.length){setFeed([]);return;}
   void Promise.all(home.joined.map(s=>req<SpaceDetails>('GET','/api/spaces/'+s.id).catch(()=>null)))
     .then(rows=>{if(live)setFeed(rows.filter((r):r is SpaceDetails=>r!==null));});
   return()=>{live=false;};
 },[home.joined]);
 useEffect(()=>window.nebula.social.onEvent(({event,data})=>{
   if(event==='spaces:changed'||event==='connection:state'||event==='auth:complete'||(event==='notification:new'&&String((data as {type?:string}).type??'').startsWith('space-')))void refresh();
   if(event==='server:message'&&room){const m=data as typeof messages[number]&{channelId:string};if(m.channelId===room.id)setMessages(old=>old.some(x=>x.id===m.id)?old:[...old,m]);}
 }),[refresh,room]);
 useEffect(()=>{let live=true;setAssets({icon:null,banner:null});
   if(!details)return;
   const s=details.space;
   for(const key of ['icon','banner'] as const)if(s[key])void window.nebula.social.getServerAsset(s.id,s[key]!).then(url=>{if(live)setAssets(a=>({...a,[key]:url}));}).catch(()=>{});
   return()=>{live=false;};
 },[details?.space.id,details?.space.icon,details?.space.banner]);
 const open=async(id:string)=>{setSelected(id);setTab('overview');setRoom(null);setResults(null);setParticipants(null);setError('');setLoading(true);
   try{await loadDetails(id);}catch(e){setError(errorText(e));setSelected(null);}finally{setLoading(false);}};
 const action=async(method:string,path:string,body?:unknown)=>{try{setError('');const out=await req<unknown>(method,path,body);await refresh();return out;}catch(e){setError(errorText(e));throw e;}};
 const run=(fn:()=>Promise<unknown>)=>void fn().catch(()=>{});
 const favorite=(s:Space)=>run(async()=>{await action('PUT',`/api/spaces/${s.id}/favorite`,{favorite:!s.favorite});onNotice(s.favorite?'Favorito removido':'Space favoritado');});
 const openDialog=(title:string,fields:FormField[],values:Record<string,string>,submit:DialogState['submit'])=>setDialog({title,fields,values,submit});
 const editSpace=(s?:Space)=>{
   const fields:FormField[]=[{key:'name',label:'Nome',required:true},{key:'description',label:'Descrição',type:'textarea'},
     {key:'privacy',label:'Visibilidade',type:'select',options:privacyOptions},{key:'category',label:'Categoria'}, {key:'gameTag',label:'Jogo relacionado'},
     {key:'welcome',label:'Mensagem de boas-vindas',type:'textarea'},
     {key:'primary',label:'Cor principal',type:'color'},{key:'secondary',label:'Cor secundária',type:'color'},{key:'accent',label:'Cor de destaque',type:'color'},
     {key:'gradient',label:'Gradiente',type:'select',options:[['linear','Linear'],['radial','Radial']]},
     {key:'rules',label:'Regras e informações',type:'textarea'}];
   openDialog(s?'Editar Space':'Criar Space',fields,{name:s?.name??'',description:s?.description??'',privacy:s?.privacy??'private',category:s?.category??'',welcome:s?.welcome??'',gameTag:s?.gameTag??'',rules:s?.rules??'',primary:s?.visual.primary??'#8B5CF6',secondary:s?.visual.secondary??'#171320',accent:s?.visual.accent??'#C4A0FF',gradient:s?.visual.gradient??'linear'},async v=>{
     const payload={...v,visual:{primary:v.primary,secondary:v.secondary,accent:v.accent,gradient:v.gradient}};
     const out=await req<{id:string}>(s?'PATCH':'POST',s?`/api/spaces/${s.id}`:'/api/spaces',payload);
     onNotice(s?'Space atualizado':'Space criado');if(!s)await open(out.id);else await refresh();
   });
 };
 const linkServer=()=>run(async()=>{const servers=await req<CommunityServer[]>('GET','/api/servers');const options=servers.filter(s=>s.isOwner).map(s=>[s.id,s.name] as [string,string]);
   if(!options.length){onNotice('Você ainda não possui uma comunidade para associar.');return;}
   openDialog('Associar comunidade',[{key:'serverId',label:'Comunidade',type:'select',options},{key:'rules',label:'Regras',type:'textarea'}],{serverId:options[0][0]},async v=>{const out=await req<{id:string}>('POST','/api/spaces',v);onNotice('Comunidade associada');await open(out.id);});
 });
 const editRoom=(r?:SpaceRoom)=>{if(!selected)return;const sid=selected;
   openDialog(r?'Editar sala':'Criar sala',[{key:'name',label:'Nome da sala',required:true},{key:'description',label:'Descrição',type:'textarea'},
     {key:'kind',label:'Tipo',type:'select',options:roomOptions},{key:'position',label:'Ordem',type:'number',min:0,max:1000},
     {key:'visibility',label:'Visibilidade',type:'select',options:[['members','Membros do Space'],['private','Sala privada']]}],
     {name:r?.name??'',description:r?.description??'',kind:r?.kind??'conversation',position:String(r?.position??0),visibility:r?.isPrivate?'private':'members'},async v=>{
       await action(r?'PATCH':'POST',`/api/spaces/${sid}/rooms${r?'/'+r.id:''}`,{...v,categoryId:r?.categoryId??null,topic:r?.topic??'',position:Number(v.position),isPrivate:v.visibility==='private'});
       onNotice('Sala salva');
     });
 };
 const editItem=(item?:SpaceItem)=>{if(!selected)return;const sid=selected;
   const fields:FormField[]=[{key:'kind',label:'Tipo',type:'select',options:kindOptions},{key:'title',label:'Título',required:true},
    {key:'description',label:'Descrição',type:'textarea'},{key:'game',label:'Jogo'},{key:'image',label:'URL da imagem (opcional)'},
    {key:'startsAt',label:'Data e horário local',type:'datetime-local',required:true},{key:'durationMinutes',label:'Duração em minutos',type:'number',min:1,max:10080},
    {key:'capacity',label:'Limite de participantes',type:'number',min:1,max:10000},{key:'requirements',label:'Requisitos',type:'textarea'},
    {key:'status',label:'Status',type:'select',options:statusOptions}];
   openDialog(item?'Editar atividade':'Criar atividade, evento ou competição',fields,{kind:item?.kind??'event',title:item?.title??'',description:item?.description??'',
     game:item?.game??'',image:item?.image??'',startsAt:localDate(item?new Date(item.startsAt):new Date(Date.now()+3600000)),
     durationMinutes:String(item?.durationMinutes??60),capacity:String(item?.capacity??8),requirements:item?.requirements??'',status:item?.status==='full'?'open':item?.status??'open'},async v=>{
       await action(item?'PATCH':'POST',`/api/spaces/${sid}/items${item?'/'+item.id:''}`,{...v,startsAt:new Date(v.startsAt).toISOString(),durationMinutes:Number(v.durationMinutes),capacity:Number(v.capacity),kind:item?.kind??v.kind});
       onNotice('Atividade salva');
     });
 };
 const openRoom=async(r:SpaceRoom)=>{if(!selected)return;setRoom(r);setMessages([]);setError('');
   try{await window.nebula.social.socketEvent('server:channel:join',{serverId:selected,channelId:r.id});
    setMessages(await req('GET',`/api/servers/${selected}/channels/${r.id}/messages`));}catch(e){setError(errorText(e));}
 };
 const send=async()=>{if(!selected||!room||!message.trim())return;
   try{const m=await req<typeof messages[number]>('POST',`/api/servers/${selected}/channels/${room.id}/messages`,{body:message.trim()});
     setMessages(old=>old.some(x=>x.id===m.id)?old:[...old,m]);setMessage('');}catch(e){setError(errorText(e));}};
 const invite=()=>run(async()=>{if(!selected)return;const f=await req<SocialUser[]>('GET','/api/friends');setFriends(f);
   if(!f.length){onNotice('Adicione amigos antes de convidá-los.');return;}
   openDialog('Convidar amigo',[{key:'userId',label:'Amigo',type:'select',options:f.map(u=>[u.id,u.displayName])}],{userId:f[0].id},async v=>{await action('POST',`/api/spaces/${selected}/invitations`,v);onNotice('Convite enviado');});
 });
 const showParticipants=(item:SpaceItem)=>run(async()=>{setParticipants(await req('GET',`/api/spaces/${item.spaceId}/items/${item.id}/participants`));setResults(null);});
 const showResults=(item:SpaceItem)=>run(async()=>{setRanking(false);setResults(await req('GET',`/api/spaces/${item.spaceId}/items/${item.id}/results`));setParticipants(null);});
 const recordResult=(item:SpaceItem)=>run(async()=>{const p=await req<SocialUser[]>('GET',`/api/spaces/${item.spaceId}/items/${item.id}/participants`);
   if(!p.length){onNotice('Inscreva participantes antes de registrar resultados.');return;}
   openDialog('Registrar resultado',[{key:'userId',label:'Participante',type:'select',options:p.map(u=>[u.id,u.displayName])},
     {key:'points',label:'Pontos',type:'number',min:0,max:1000000},{key:'evidence',label:'Referência do resultado',type:'textarea',required:true}],
     {userId:p[0].id,points:'0',evidence:''},async v=>{await action('POST',`/api/spaces/${item.spaceId}/items/${item.id}/results`,{...v,points:Number(v.points)});onNotice('Resultado registrado');await showResults(item);});
 });
 const uploadAsset=(kind:'icon'|'banner')=>run(async()=>{if(!selected)return;const key=await window.nebula.social.uploadServerAsset(selected,kind);
   if(key){await refresh();onNotice(kind==='icon'?'Ícone atualizado':'Banner atualizado');}});
 const transfer=()=>{if(!selected)return;const sid=selected,choices=members.filter(m=>m.id!==sessionId);
   if(!choices.length){onNotice('Convide outro membro antes de transferir a propriedade.');return;}
   openDialog('Transferir propriedade',[{key:'userId',label:'Novo proprietário',type:'select',options:choices.map(m=>[m.id,m.displayName])}],
     {userId:choices[0].id},async v=>{await action('POST',`/api/servers/${sid}/transfer`,v);onNotice('Propriedade transferida');});
 };
 const manageMember=(m:CommunityMember)=>{if(!selected)return;const sid=selected;
   const options=roles.map(r=>[r.id,(m.roles.some(x=>x.id===r.id)?'Remover ':'Atribuir ')+r.name] as [string,string]);
   openDialog('Cargos de '+m.displayName,[{key:'role',label:'Cargo',type:'select',options}],{role:options[0]?.[0]??''},async v=>{
     const current=m.roles.map(r=>r.id),roleIds=current.includes(v.role)?current.filter(id=>id!==v.role):[...current,v.role];
     await action('PUT',`/api/servers/${sid}/members/${m.id}/roles`,{roleIds});onNotice('Cargos atualizados');
   });
 };
 const allItems=details?.items??[];
 const filtered=useMemo(()=>allItems.filter(i=>(!filter.game||i.game.toLowerCase().includes(filter.game.toLowerCase()))&&(!filter.date||localDate(new Date(i.startsAt)).slice(0,10)===filter.date)&&(filter.status==='all'||i.status===filter.status)),[allItems,filter]);
 const back=()=>{setSelected(null);setDetails(null);setRoom(null);setResults(null);setParticipants(null);setTab('overview');};
 const space=details?.space;
 const myPermissions=members.find(m=>m.id===sessionId)?.roles.flatMap(r=>r.permissions)??[];
 const canManage=space?.ownerId===sessionId||myPermissions.includes('manageServer');
 const canRooms=canManage||myPermissions.includes('manageChannels');
 const canInvite=canManage||myPermissions.includes('manageInvites');
 const canRoles=canManage||myPermissions.includes('manageRoles');
 const canMembers=canManage||myPermissions.includes('manageMembers')||myPermissions.includes('kickMembers');
 const showRanking=()=>run(async()=>{if(!selected)return;
   const competitions=filtered.filter(i=>i.kind==='competition');
   const rows=await Promise.all(competitions.map(i=>req<SpaceResult[]>('GET',`/api/spaces/${selected}/items/${i.id}/results`)));
   setRanking(true);setResults(rows.flat().filter(r=>!filter.date||localDate(new Date(r.createdAt)).slice(0,10)===filter.date));setParticipants(null);
 });
 const standings=useMemo(()=>{
   const latest=new Map<string,SpaceResult>();
   for(const r of [...(results??[])].reverse())latest.set(r.itemId+':'+r.userId,r);
   const totals=new Map<string,SpaceResult>();
   for(const r of latest.values()){const old=totals.get(r.userId);totals.set(r.userId,old?{...old,points:old.points+r.points}:r);}
   return [...totals.values()].sort((a,b)=>b.points-a.points);
 },[results]);
 const daysInMonth=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
 const recommended=home.discovery.items.slice().sort((a,b)=>Number(games.some(g=>g.title.toLowerCase()===b.gameTag.toLowerCase()))-Number(games.some(g=>g.title.toLowerCase()===a.gameTag.toLowerCase())));
 const upcoming=feed.flatMap(d=>d.items).filter(i=>i.status!=='cancelled'&&i.status!=='finished'&&Date.parse(i.startsAt)>=Date.now()).sort((a,b)=>a.startsAt.localeCompare(b.startsAt));
 const recent=feed.flatMap(d=>d.history.map(h=>({...h,spaceId:d.space.id,spaceName:d.space.name}))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,5);
 void setRoles;void historyOffset;void setHistoryOffset;
 if(loading)return <div className="spaces-loading"><LoaderCircle className="spin"/> Carregando Nebula Spaces…</div>;
 if(!session)return <div className="spaces-empty"><Radio size={28}/><h2>Entre para acessar Spaces</h2><p>Os Spaces usam sua conta social do Nebula.</p><button className="spaces-primary" onClick={onSocial}>Abrir conta social</button>{error&&<p className="spaces-error">{error}</p>}</div>;
 const card=(s:Space)=><SpaceCard key={s.id} space={s} open={()=>void open(s.id)} favorite={()=>favorite(s)}/>;
 const itemCard=(i:SpaceItem)=><article className="space-item" key={i.id}>
   <div className="space-item-icon">{i.kind==='competition'?<Trophy size={18}/>:<CalendarDays size={18}/>}</div>
   <div className="space-item-body"><small>{kindNames[i.kind]} · {statusNames[i.status]}</small><h3>{i.title}</h3><p>{i.description}</p>
   {(i.image||games.find(g=>g.title.toLowerCase()===i.game.toLowerCase())?.cover)&&<img className="space-item-image" src={i.image||games.find(g=>g.title.toLowerCase()===i.game.toLowerCase())?.cover||''} alt=""/>}
   <div className="space-item-meta"><span><Clock size={13}/> {date(i.startsAt)}</span><span><Users size={13}/> {i.participantCount}/{i.capacity}</span>{i.game&&<span><Gamepad2 size={13}/> {i.game}</span>}</div>
   {i.requirements&&<p>Requisitos: {i.requirements}</p>}
   <div className="spaces-actions">
    {i.participation?<><span>{i.participation==='waiting'?'Na lista de espera':'Inscrição confirmada'}</span><button onClick={()=>run(()=>action('PUT',`/api/spaces/${i.spaceId}/items/${i.id}/participation`,{join:false}))}>Cancelar inscrição</button></>:
     ['planned','open','full'].includes(i.status)&&<><button onClick={()=>run(()=>action('PUT',`/api/spaces/${i.spaceId}/items/${i.id}/participation`,{join:true}))}>Inscrever-se</button>
     <button onClick={()=>openDialog('Inscrição com lembrete',[{key:'minutes',label:'Avisar quantos minutos antes',type:'number',min:1,max:10080}],{minutes:'15'},async v=>{await action('PUT',`/api/spaces/${i.spaceId}/items/${i.id}/participation`,{join:true,reminderMinutes:Number(v.minutes)});})}>Lembrete</button></>}
    <button onClick={()=>showParticipants(i)}>Participantes</button>{(canManage||i.creatorId===sessionId)&&<button onClick={()=>editItem(i)}>Editar</button>}
    {i.kind==='competition'&&<><button onClick={()=>showResults(i)}>Classificação</button>{canManage&&<button onClick={()=>recordResult(i)}>Registrar resultado</button>}</>}
   </div></div></article>;
 return <div className="spaces-page">
  {error&&<div className="spaces-error" role="alert">{error}<button onClick={()=>setError('')} aria-label="Fechar"><X size={15}/></button></div>}
  {!selected||!space?<>
   <header className="spaces-heading"><div><span>COMUNIDADE NEBULA</span><h1>Nebula Spaces</h1><p>Reúna sua comunidade, organize partidas e acompanhe eventos.</p></div>
     <div className="spaces-actions"><button onClick={linkServer}>Associar comunidade</button><button className="spaces-primary" onClick={()=>editSpace()}><Plus size={16}/> Criar Space</button></div></header>
   <form className="spaces-search" onSubmit={e=>{e.preventDefault();setSearch({query,category,sort});}}><Search size={16}/><input placeholder="Buscar Spaces públicos ou jogos" value={query} onChange={e=>setQuery(e.target.value)}/><input aria-label="Filtrar por categoria" placeholder="Categoria" value={category} onChange={e=>setCategory(e.target.value)}/><select aria-label="Ordenar descoberta" value={sort} onChange={e=>setSort(e.target.value)}><option value="popular">Populares</option><option value="recent">Recentes</option></select><button>Buscar</button></form>
   {!!home.invitations.length&&<section><h2>Convites recebidos</h2>{home.invitations.map(i=><div className="space-line" key={i.id}><span>{i.fromName} convidou você para <b>{i.spaceName}</b></span><div className="spaces-actions">
    {(['accept','decline'] as const).map(a=><button key={a} onClick={()=>run(()=>action('POST',`/api/spaces/invitations/${i.id}/${a}`,{}))}>{a==='accept'?'Aceitar':'Recusar'}</button>)}</div></div>)}</section>}
   <section><h2>Seus Spaces</h2>{home.joined.length?<div className="spaces-grid">{home.joined.map(card)}</div>:<div className="spaces-empty"><Users size={24}/><p>Você ainda não participa de um Space. Crie um ou entre em um Space público.</p></div>}</section>
   <section><h2>Atividades em andamento</h2>{feed.flatMap(d=>d.items).filter(i=>i.status==='active').length
     ?feed.flatMap(d=>d.items).filter(i=>i.status==='active').map(i=><button className="space-feed-row" key={i.id} onClick={()=>void open(i.spaceId)}>{i.title} · {kindNames[i.kind]}</button>)
     :<div className="spaces-empty">Nenhuma atividade em andamento nos seus Spaces.</div>}</section>
   <section><h2>Próximos eventos e atividades</h2>{upcoming.length?upcoming.slice(0,5).map(i=><button className="space-feed-row" key={i.id} onClick={()=>void open(i.spaceId)}><CalendarDays size={15}/> {i.title} · {date(i.startsAt)}</button>):<div className="spaces-empty">Nenhuma atividade futura nos seus Spaces.</div>}</section>
   {!!recent.length&&<section><h2>Atividade recente</h2>{recent.map(h=><button className="space-feed-row" key={h.id} onClick={()=>void open(h.spaceId)}><History size={15}/> {h.spaceName} · {h.detail}</button>)}</section>}
   {!![...home.joined,...home.discovery.items].filter(s=>s.favorite).length&&<section><h2><Heart size={17}/> Favoritos</h2><div className="spaces-grid">{[...new Map([...home.joined,...home.discovery.items].filter(s=>s.favorite).map(s=>[s.id,s])).values()].map(card)}</div></section>}
   <section><h2><Compass size={18}/> Descobrir Spaces</h2>{recommended.length?<div className="spaces-grid">{recommended.map(card)}</div>:<div className="spaces-empty"><p>Nenhum Space público encontrado.</p></div>}
    {home.discovery.nextOffset!==null&&<button onClick={()=>run(async()=>{const next=await req<SpaceHome>('GET',`/api/spaces?q=${encodeURIComponent(search.query)}&category=${encodeURIComponent(search.category)}&sort=${search.sort}&offset=${home.discovery.nextOffset}`);setHome(h=>({...h,discovery:{items:[...h.discovery.items,...next.discovery.items],nextOffset:next.discovery.nextOffset}}));})}>Carregar mais</button>}</section>
  </>:<>
   <button className="spaces-back" onClick={back}><ArrowLeft size={15}/> Todos os Spaces</button>
   <div className="space-banner" style={{backgroundImage:assets.banner?`url("${assets.banner}")`:gradient(space.visual)}}/>
   <header className="space-detail-head"><div className="space-avatar">{assets.icon?<img src={assets.icon} alt=""/>:space.name.slice(0,2).toUpperCase()}</div>
    <div><h1>{space.name}</h1><p>{space.description}</p><small><Users size={14}/> {space.memberCount} membros · {space.privacy==='public'?'Público':space.privacy==='private'?'Privado':'Não listado'}</small></div>
    <div className="spaces-actions"><button onClick={()=>favorite(space)}><Heart size={15}/></button>
     {space.member?<>{canInvite&&<button onClick={invite}><UserPlus size={15}/> Convidar</button>}{canManage&&<><button onClick={()=>editSpace(space)}><Settings size={15}/> Editar</button>
      <button onClick={()=>uploadAsset('icon')}>Ícone</button><button onClick={()=>uploadAsset('banner')}>Banner</button></>}
      {space.ownerId===sessionId?<><button onClick={transfer}>Transferir</button><button onClick={()=>{if(confirm(space.linkedServer?'Desassociar este Space? A comunidade será preservada.':'Excluir este Space e sua comunidade? Esta ação é permanente.'))run(async()=>{await action('DELETE',`/api/spaces/${space.id}`);back();});}}>{space.linkedServer?'Desassociar':'Excluir'}</button></>:
      <button onClick={()=>{if(confirm('Sair deste Space?'))run(async()=>{await action('POST',`/api/spaces/${space.id}/leave`,{});back();});}}><LogOut size={15}/> Sair</button>}</>:
      space.privacy==='public'&&<button className="spaces-primary" onClick={()=>run(()=>action('POST',`/api/spaces/${space.id}/join`,{}))}><LogIn size={15}/> Entrar</button>}</div></header>
   {!space.member?<div className="spaces-empty"><p>Entre no Space para acessar salas e atividades.</p></div>:<>
    <nav className="spaces-tabs">{([['overview','Visão geral'],['rooms','Salas'],['schedule','Agenda'],['competitions','Competições'],['members','Membros'],['history','Histórico']] as [Tab,string][]).map(([t,l])=><button className={tab===t?'active':''} key={t} onClick={()=>{setTab(t);setRoom(null);setResults(null);setParticipants(null);}}>{l}</button>)}</nav>
    {tab==='overview'&&<><section><h2>Sobre o Space</h2>{space.welcome&&<p>{space.welcome}</p>}<p>{space.rules||'Nenhuma regra adicional publicada.'}</p><small>Criado em {date(space.createdAt)}</small></section>
     <section><h2>Próximas atividades</h2>{allItems.filter(i=>Date.parse(i.startsAt)>=Date.now()&&i.status!=='cancelled').sort((a,b)=>a.startsAt.localeCompare(b.startsAt)).slice(0,5).map(itemCard)}
      {!allItems.some(i=>Date.parse(i.startsAt)>=Date.now()&&i.status!=='cancelled')&&<div className="spaces-empty">Nenhuma atividade futura agendada.</div>}</section>
     <section><h2>Atividade recente</h2>{details.history.slice(0,5).map(h=><div className="space-line" key={h.id}><History size={15}/><span>{h.actorName} · {h.detail}</span><small>{date(h.createdAt)}</small></div>)}</section></>}
    {tab==='rooms'&&<section><div className="spaces-section-head"><h2>Salas</h2>{canRooms&&<button onClick={()=>editRoom()}><Plus size={15}/> Criar sala</button>}</div>
     <div className="space-room-layout"><aside>{details.rooms.map(r=><button key={r.id} className={room?.id===r.id?'active':''} onClick={()=>void openRoom(r)}><Hash size={14}/> {r.name}<small>{roomNames[r.kind]}</small></button>)}</aside>
      <div className="space-chat">{room?<><header><strong>#{room.name}</strong>{canRooms&&<div className="spaces-actions"><button onClick={()=>editRoom(room)}>Editar</button><button onClick={()=>{if(confirm('Excluir esta sala?'))run(async()=>{await action('DELETE',`/api/spaces/${space.id}/rooms/${room.id}`);setRoom(null);});}}>Excluir</button></div>}</header>
       <div className="space-chat-messages">{messages.map(m=><div key={m.id}><strong>{m.displayName}</strong><small>{date(m.createdAt)}</small><p>{m.body}</p></div>)}</div>
       <form onSubmit={e=>{e.preventDefault();void send();}}><input placeholder="Escreva uma mensagem" value={message} onChange={e=>setMessage(e.target.value)}/><button className="spaces-primary">Enviar</button></form></>:<div className="spaces-empty"><MessageCircle size={22}/> Selecione uma sala para conversar.</div>}</div></div></section>}
    {(tab==='schedule'||tab==='competitions')&&<section><div className="spaces-section-head"><h2>{tab==='schedule'?'Agenda e atividades':'Competições'}</h2><div className="spaces-actions">
     {tab==='schedule'&&<button onClick={()=>setCalendar(c=>!c)}><CalendarDays size={15}/> {calendar?'Lista':'Calendário'}</button>}
     {tab==='competitions'&&<button onClick={showRanking}><Trophy size={15}/> Classificação geral</button>}<button onClick={()=>editItem()}><Plus size={15}/> Criar</button></div></div>
     <div className="space-filters"><input placeholder="Filtrar por jogo" value={filter.game} onChange={e=>setFilter(f=>({...f,game:e.target.value}))}/>
      <input type="date" value={filter.date} onChange={e=>setFilter(f=>({...f,date:e.target.value}))}/><select value={filter.status} onChange={e=>setFilter(f=>({...f,status:e.target.value}))}>
       <option value="all">Todos os status</option>{Object.entries(statusNames).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
     {calendar&&tab==='schedule'&&<div className="space-calendar"><header>
       <button onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1))}>‹</button><strong>{month.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</strong>
       <button onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1))}>›</button></header>
       <div className="space-calendar-grid">{['D','S','T','Q','Q','S','S'].map((d,i)=><small key={'day'+i}>{d}</small>)}
        {Array.from({length:month.getDay()},(_,i)=><span key={'empty'+i}/>)}
        {Array.from({length:daysInMonth},(_,i)=>{const value=localDate(new Date(month.getFullYear(),month.getMonth(),i+1)).slice(0,10);
         const count=allItems.filter(x=>x.kind!=='competition'&&localDate(new Date(x.startsAt)).slice(0,10)===value).length;
         return <button key={value} className={filter.date===value?'active':''} onClick={()=>setFilter(f=>({...f,date:f.date===value?'':value}))}>{i+1}{count>0&&<small>{count} evento(s)</small>}</button>;})}</div></div>}
     {filtered.filter(i=>tab==='competitions'?i.kind==='competition':i.kind!=='competition').sort((a,b)=>a.startsAt.localeCompare(b.startsAt)).map(i=><div key={i.id}>
      {calendar&&tab==='schedule'&&<div className="space-date-label">{new Date(i.startsAt).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})}</div>}{itemCard(i)}</div>)}
     {!filtered.some(i=>tab==='competitions'?i.kind==='competition':i.kind!=='competition')&&<div className="spaces-empty">Nenhum registro com estes filtros.</div>}</section>}
    {tab==='members'&&<section><div className="spaces-section-head"><h2>Membros</h2><button onClick={invite}><UserPlus size={15}/> Convidar</button></div>
      {members.map(m=><div className="space-line" key={m.id}><div className="space-member-avatar">{m.displayName[0]}</div><span><b>{m.displayName}</b> · @{m.username}<small>{m.id===space.ownerId?'Proprietário':m.roles.map(r=>r.name).join(', ')||'Membro'}</small></span>
       <div className="spaces-actions"><button onClick={()=>setViewMember(m)}>Perfil</button><button onClick={()=>run(async()=>{const c=await req<{id:string}>('POST','/api/conversations/direct',{userId:m.id});call(c.id,m.displayName);})}>Ligar</button>
        {m.id!==space.ownerId&&m.id!==sessionId&&canRoles&&<button onClick={()=>manageMember(m)}>Cargos</button>}
        {m.id!==space.ownerId&&m.id!==sessionId&&canMembers&&<button onClick={()=>{if(confirm('Remover este membro do Space?'))run(()=>action('POST',`/api/servers/${space.id}/members/${m.id}/kick`,{reason:'Removido do Space'}));}}>Remover</button>}</div></div>)}
      <button onClick={()=>onCommunities(space.id)}><Settings size={15}/> Administrar cargos e membros em Comunidades</button></section>}
    {tab==='history'&&<section><h2>Histórico do Space</h2>{details.history.map(h=><div className="space-line" key={h.id}><History size={15}/><span>{h.actorName} · {h.detail}</span><small>{date(h.createdAt)}</small></div>)}
     {details.nextHistoryOffset!==null&&<button onClick={()=>run(async()=>{const d=await req<SpaceDetails>('GET',`/api/spaces/${space.id}?historyOffset=${details.nextHistoryOffset}`);setDetails(old=>old?{...old,history:[...old.history,...d.history],nextHistoryOffset:d.nextHistoryOffset}:d);})}>Carregar mais</button>}</section>}
   </>}
  </>}
  {participants&&<div className="spaces-result-panel"><header><h2>Participantes</h2><button onClick={()=>setParticipants(null)}><X size={15}/></button></header>{participants.length?participants.map(p=><div key={p.id}>{p.displayName}</div>):<p>Nenhuma inscrição.</p>}</div>}
  {viewMember&&<div className="spaces-result-panel"><header><h2>{viewMember.displayName}</h2><button onClick={()=>setViewMember(null)}><X size={15}/></button></header><p>@{viewMember.username} · {viewMember.presence??'Offline'}</p><p>{viewMember.roles.map(r=>r.name).join(', ')||'Membro'}</p></div>}
  {results&&<div className="spaces-result-panel"><header><h2>{ranking?'Classificação geral':'Classificação'}</h2><button onClick={()=>setResults(null)}><X size={15}/></button></header>
   {standings.map((r,i)=><div key={r.id}>{i+1}. {r.displayName} · {r.points} pontos <small>{r.evidence} · {date(r.createdAt)}</small></div>)}
   {!results.length&&<p>Nenhum resultado registrado.</p>}</div>}
  {dialog&&<Editor key={dialog.title} dialog={dialog} close={()=>setDialog(null)}/>}
 </div>;
}
