import {useCallback,useEffect,useState} from 'react';
import {Award,BarChart3,Check,ChevronRight,Clock,Flag,Gamepad2,Gift,Layers,Link,LoaderCircle,Search,Shield,Star,Trophy,Unlink} from 'lucide-react';
import type {Game,PlatformStatus,ProgressEvent,ProgressionView,RankingPage,SteamPublicView} from '../../../../packages/shared/src';
import './progression.css';

type Tab='overview'|'levels'|'achievements'|'missions'|'rankings'|'seasons'|'shop'|'inventory'|'platforms';
const tabs:[Tab,string][]=[['overview','Visão geral'],['levels','Níveis'],['achievements','Conquistas'],['missions','Missões'],['rankings','Rankings'],['seasons','Temporadas'],['shop','Loja'],['inventory','Inventário'],['platforms','Contas conectadas']];
const category:Record<string,string>={social:'Social',library:'Biblioteca',activity:'Atividade',community:'Comunidade',event:'Eventos',exploration:'Exploração',progression:'Progressão',special:'Especial',theme:'Temas',frame:'Molduras',effect:'Efeitos',avatar:'Avatares',banner:'Banners',decoration:'Decorações'};
const rarity:Record<string,string>={common:'Comum',rare:'Rara',epic:'Épica',legendary:'Lendária'};
const missionType:Record<string,string>={daily:'Diária',weekly:'Semanal',special:'Especial',permanent:'Permanente'};
const req=<T,>(method:string,path:string,body?:unknown)=>window.nebula.social.request<T>(method,path,body);
const date=(s:string)=>new Date(s).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
const errorText=(e:unknown)=>e instanceof Error?e.message:'Não foi possível concluir a operação.';

export default function ProgressionExperience({onSocial,onNotice,games,initialTab='overview'}:{onSocial:()=>void;onNotice:(s:string)=>void;games:Game[];initialTab?:Tab}){
 const [tab,setTab]=useState<Tab>(initialTab),[data,setData]=useState<ProgressionView|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[signedIn,setSignedIn]=useState(false);
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[rarityFilter,setRarityFilter]=useState('all'),[detail,setDetail]=useState<string|null>(null);
 const [metric,setMetric]=useState('xp'),[scope,setScope]=useState('global'),[season,setSeason]=useState(''),[period,setPeriod]=useState('all'),[ranking,setRanking]=useState<RankingPage|null>(null);
 const [platform,setPlatform]=useState<PlatformStatus|null>(null),[steamId,setSteamId]=useState(''),[steam,setSteam]=useState<SteamPublicView|null>(null);
 const [extraEvents,setExtraEvents]=useState<ProgressEvent[]>([]),[eventOffset,setEventOffset]=useState<number|null>(100);
 const moreEvents=async()=>{if(eventOffset===null)return;try{
   const page=await req<{items:ProgressEvent[];nextOffset:number|null}>('GET','/api/progression/history?offset='+eventOffset);
   setExtraEvents(old=>[...old,...page.items]);setEventOffset(page.nextOffset);
  }catch(e){setError(errorText(e));}};
 const refresh=useCallback(async()=>{try{
   const s=await window.nebula.social.status();setSignedIn(s.tokenReady);
   if(!s.tokenReady){setData(null);return;}
   const [p,accounts]=await Promise.all([req<ProgressionView>('GET','/api/progression'),req<PlatformStatus>('GET','/api/progression/platforms')]);
   setData(p);setPlatform(accounts);
   if(accounts.steamReference){const cached=await req<SteamPublicView|null>('GET','/api/progression/platforms/steam');setSteam(cached);setSteamId(accounts.steamReference);}
  }catch(e){setError(errorText(e));}finally{setLoading(false);}
 },[]);
 useEffect(()=>{void refresh();return window.nebula.social.onEvent(({event})=>{if(event==='progress:changed'||event==='connection:state')void refresh();});},[refresh]);
 useEffect(()=>{setSearch('');setFilter('all');setRarityFilter('all');setDetail(null);setError('');},[tab]);
 const loadRanking=useCallback(async(offset=0)=>{try{
   const r=await req<RankingPage>('GET','/api/progression/rankings?'+new URLSearchParams({metric,scope,season,period,q:search,offset:String(offset)}));
   setRanking(old=>offset&&old?{...r,rows:[...old.rows,...r.rows]}:r);
  }catch(e){setError(errorText(e));}
 },[metric,scope,season,period,search]);
 useEffect(()=>{if(tab==='rankings'||tab==='seasons')void loadRanking();},[tab,loadRanking]);
 const update=async(path:string,body:unknown)=>{try{setError('');const p=await req<ProgressionView>('PUT',path,body);setData(p);}catch(e){setError(errorText(e));}};
 const lookup=async(id?:string)=>{try{setError('');const p=await req<SteamPublicView>('POST','/api/progression/platforms/steam',id?{steamId:id}:{});
   setSteam(p);setSteamId(p.steamId);setPlatform(v=>v?{...v,steamReference:p.steamId}:v);onNotice('Consulta Steam atualizada');
  }catch(e){setError(errorText(e));}};
 if(loading)return <div className="progress-empty"><LoaderCircle className="spin"/> Carregando progressão…</div>;
 if(!signedIn)return <div className="progress-empty"><Shield size={26}/><h2>Entre na sua conta Nebula</h2><p>A progressão está associada à sua conta social.</p><button onClick={onSocial}>Abrir conta social</button>{error&&<p role="alert">{error}</p>}</div>;
 if(!data)return <div className="progress-empty"><p role="alert">{error||'Progressão indisponível.'}</p><button onClick={()=>void refresh()}>Tentar novamente</button></div>;
 const percent=Math.min(100,(data.totalXp-data.levelStart)/(data.nextLevelXp-data.levelStart)*100);
 const selectedItem=data.cosmetics.find(c=>c.id===detail);
 const xpBar=<div className="progress-bar"><i style={{width:percent+'%'}}/></div>;
 const missionCards=(history=false)=>(history?data.missionHistory:data.missions).map(m=><article className="progress-card" key={m.id+':'+m.periodId}>
   <div className="progress-card-head"><Flag size={18}/><small>{missionType[m.type]} · {m.xp} XP</small></div>
   <h3>{m.name}</h3><p>{m.description}</p><div className="progress-bar"><i style={{width:(m.progress/m.goal*100)+'%'}}/></div>
   <small>{m.progress}/{m.goal} {m.completedAt?'· Concluída':''}{m.endsAt?' · Até '+date(m.endsAt):''}</small>
 </article>);
 return <div className="progress-page">
   <header className="progress-heading"><div><span>NEBULA · PROGRESSÃO</span><h1>Progressão</h1><p>Conquistas, missões e personalização da sua conta.</p></div><Trophy size={34}/></header>
   <nav className="progress-tabs">{tabs.map(([id,label])=><button key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}>{label}</button>)}</nav>
   {error&&<div className="progress-error" role="alert">{error}<button onClick={()=>setError('')}>Fechar</button></div>}
   {(tab==='overview'||tab==='levels')&&<>
    <section className="progress-level"><div className="level-mark" key={data.level}><Award size={26}/><b>{data.level}</b></div><div><small>NÍVEL ATUAL</small><h2>Nível {data.level}</h2>{xpBar}<p>{data.totalXp} XP total · {data.nextLevelXp-data.totalXp} XP para o próximo nível</p></div></section>
    {tab==='overview'?<><section><h2>Missões atuais</h2><div className="progress-grid">{missionCards()}</div></section>
     <section><h2>Conquistas recentes</h2><div className="progress-grid">{data.achievements.filter(a=>a.unlockedAt).sort((a,b)=>b.unlockedAt!.localeCompare(a.unlockedAt!)).slice(0,3).map(a=><article className="progress-card" key={a.id}><Award size={18}/><h3>{a.name}</h3><p>{a.description}</p></article>)}</div>
      {!data.achievements.some(a=>a.unlockedAt)&&<p className="progress-muted">Nenhuma conquista desbloqueada ainda.</p>}</section></>:
     <><section><h2>Níveis alcançados</h2>{data.levelHistory.map(l=><div className="progress-line" key={l.level}><Award size={16}/> Nível {l.level}<small>{date(l.createdAt)}</small></div>)}</section>
      <section><h2>Histórico de XP</h2>{data.events.length?[...data.events,...extraEvents].map(e=><div className="progress-line" key={e.id}>{e.label}<b>+{e.xp} XP</b><small>{date(e.occurredAt)}</small></div>):<p className="progress-muted">Nenhum ganho registrado.</p>}
       {data.events.length===100&&eventOffset!==null&&<button onClick={()=>void moreEvents()}>Carregar mais</button>}</section></>}
   </>}
   {tab==='achievements'&&<><div className="progress-filters"><label><Search size={15}/><input placeholder="Buscar conquistas" value={search} onChange={e=>setSearch(e.target.value)}/></label>
     <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todas as categorias</option>{Object.entries(category).filter(([k])=>!['theme','frame','effect','avatar','banner','decoration'].includes(k)).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
     <select value={rarityFilter} onChange={e=>setRarityFilter(e.target.value)}><option value="all">Todas as raridades</option>{Object.entries(rarity).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
    <div className="progress-grid">{data.achievements.filter(a=>a.name.toLowerCase().includes(search.toLowerCase())&&(filter==='all'||a.category===filter)&&(rarityFilter==='all'||a.rarity===rarityFilter)).map(a=><article className="progress-card" key={a.id}>
      <div className="progress-card-head"><Award size={20}/><small>{rarity[a.rarity]} · {category[a.category]}</small></div><h3>{a.name}</h3><p>{a.description}</p>
      <small>{a.unlockedAt?'Desbloqueada em '+date(a.unlockedAt):a.goal?a.progress+'/'+a.goal:'Oculta'}</small>
      {a.unlockedAt&&<div className="progress-actions"><button onClick={()=>void update('/api/progression/achievements',{id:a.id,favorite:!a.favorite,selected:a.selected})}><Star size={14} fill={a.favorite?'currentColor':'none'}/> Favorita</button>
       <button onClick={()=>void update('/api/progression/achievements',{id:a.id,favorite:a.favorite,selected:!a.selected})}>{a.selected?'Retirar do perfil':'Exibir no perfil'}</button></div>}
    </article>)}</div></>}
   {tab==='missions'&&<><section><h2>Missões atuais</h2><div className="progress-grid">{missionCards()}</div></section>
    <section><h2>Histórico de concluídas</h2>{data.missionHistory.length?<div className="progress-grid">{missionCards(true)}</div>:<p className="progress-muted">Nenhuma missão concluída.</p>}</section></>}
   {(tab==='rankings'||tab==='seasons')&&<>
    {tab==='seasons'&&<section><h2>Temporadas</h2>{data.seasons.length?data.seasons.map(s=><article className="progress-card" key={s.id}><h3>{s.name}</h3><p>{s.description}</p><small>{date(s.startsAt)} — {date(s.endsAt)}</small><p>{s.rules}</p><button onClick={()=>setSeason(s.id)}>Ver classificação</button></article>):<p className="progress-muted">Nenhuma temporada configurada.</p>}</section>}
    {(tab==='rankings'||season)&&<section><h2>Classificação</h2><div className="progress-filters">
     <select value={metric} onChange={e=>setMetric(e.target.value)}><option value="xp">XP</option><option value="level">Nível</option><option value="achievements">Conquistas</option><option value="activity">Atividades</option></select>
     <select value={scope} onChange={e=>setScope(e.target.value)}><option value="global">Global</option><option value="friends">Amigos</option></select>
     <select value={season} onChange={e=>setSeason(e.target.value)}><option value="">Todo período</option>{data.seasons.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
     <select value={period} disabled={!!season} onChange={e=>setPeriod(e.target.value)}><option value="all">Desde o início</option><option value="day">Hoje</option><option value="week">Esta semana</option><option value="month">Este mês</option></select>
     <label><Search size={15}/><input placeholder="Buscar usuário" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
     <label className="progress-pref"><input type="checkbox" checked={data.rankingPublic} onChange={e=>void update('/api/progression/preferences',{rankingPublic:e.target.checked})}/> Participar dos rankings públicos e de amigos</label>
     {ranking?.self&&<p>Sua posição · #{ranking.self.position} · {ranking.self.value}</p>}
     {ranking?.rows.map(r=><div className={'progress-line '+(r.position<=3?'top':'')} key={r.userId}><b>#{r.position}</b> {r.displayName}<small>@{r.username}</small><b>{r.value}</b></div>)}
     {ranking?.nextOffset!=null&&<button onClick={()=>void loadRanking(ranking.nextOffset!)}>Carregar mais</button>}
     {!!ranking?.history.length&&<><h3>Seu histórico de posições</h3>{ranking.history.map(h=><div className="progress-line" key={h.date}>{h.date}<small>#{h.position} · {h.value}</small></div>)}</>}
    </section>}
   </>}
   {(tab==='shop'||tab==='inventory')&&<><div className="progress-filters"><label><Search size={15}/><input placeholder="Buscar cosméticos" value={search} onChange={e=>setSearch(e.target.value)}/></label>
     <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todas as categorias</option>{['theme','frame','effect','avatar','banner','decoration'].map(k=><option key={k} value={k}>{category[k]}</option>)}</select></div>
     <div className="progress-grid">{data.cosmetics.filter(c=>(tab==='shop'||c.ownedAt)&&(filter==='all'||c.category===filter)&&c.name.toLowerCase().includes(search.toLowerCase())).map(c=><article className="progress-card" key={c.id}>
      <div className="cosmetic-swatch" style={{background:'linear-gradient(120deg,'+c.colors.join(',')+(c.colors.length===1?','+c.colors[0]:'')+')'}}/>
      <small>{category[c.category]}</small><h3>{c.name}</h3><p>{c.description}</p><button onClick={()=>setDetail(c.id)}>Detalhes <ChevronRight size={14}/></button>
      {c.ownedAt&&<button onClick={()=>void update('/api/progression/cosmetics',{id:c.id,equipped:!c.equipped})}>{c.equipped?'Desequipar':'Equipar'}</button>}
     </article>)}</div>
     {tab==='inventory'&&!data.cosmetics.some(c=>c.ownedAt)&&<p className="progress-muted">Seu inventário está vazio. Desbloqueie itens pela progressão.</p>}
     {selectedItem&&<section className="progress-detail"><button onClick={()=>setDetail(null)}>Fechar</button><h2>{selectedItem.name}</h2><p>{selectedItem.description}</p><p>Requisito · {selectedItem.requirement}</p>
       <div className="cosmetic-swatch" style={{background:'linear-gradient(120deg,'+[...selectedItem.colors,...(selectedItem.colors.length===1?selectedItem.colors:[])].join(',')+')'}}/>
       <small>{selectedItem.ownedAt?'Desbloqueado em '+date(selectedItem.ownedAt):'Ainda bloqueado'}</small></section>}</>}
   {tab==='platforms'&&<><section className="progress-card"><div className="progress-card-head"><Link size={19}/><small>STEAM</small></div><h3>Consulta pública Steam</h3>
     <p>Consulte um SteamID64 público. A referência não comprova vínculo de propriedade da conta.</p>
     {!platform?.steamAvailable?<p className="progress-muted">O servidor precisa da chave da Steam Web API para habilitar consultas.</p>:<>
      <div className="progress-filters"><input placeholder="SteamID64" value={steamId} onChange={e=>setSteamId(e.target.value)}/><button onClick={()=>void lookup(steamId)}>Consultar e salvar referência</button>
       {platform.steamReference&&<><button onClick={()=>void lookup()}>Atualizar</button><button onClick={()=>void req('DELETE','/api/progression/platforms/steam').then(()=>{setSteam(null);setSteamId('');setPlatform(p=>p?{...p,steamReference:null}:p);}).catch(e=>setError(errorText(e)))}><Unlink size={14}/> Remover</button></>}</div></>}
     {platform?.steamReference&&!steam&&<p>Referência salva · {platform.steamReference}</p>}
     {steam&&<><h3>{steam.name}</h3><small>Atualizado em {date(steam.updatedAt)}</small>{steam.games===null?<p>Biblioteca privada ou indisponível.</p>:<div className="platform-games">{steam.games.map(g=><div key={g.appId}><Gamepad2 size={14}/>{g.name}<small>{g.minutes} min</small></div>)}</div>}</>}
    </section><section className="progress-card"><div className="progress-card-head"><Layers size={19}/><small>EPIC GAMES</small></div><h3>Instalações locais</h3>
     <p>A biblioteca detecta instalações pelos manifestos locais. Vinculação de biblioteca Epic depende de acesso oficial ao produto.</p>
     {games.filter(g=>g.category==='Epic Games').map(g=><div className="progress-line" key={g.id}><Gamepad2 size={15}/>{g.title}<Check size={14}/></div>)}</section></>}
 </div>;
}
