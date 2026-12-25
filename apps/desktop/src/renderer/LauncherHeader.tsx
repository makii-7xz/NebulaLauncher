import {useEffect,useRef,useState} from 'react';
import {Bell,Gamepad2,Maximize2,Minus,Search,Users,X} from 'lucide-react';
import type {CommunityServer,Game,ProfileDocument,ProgressionView,SocialUser} from '../../../../packages/shared/src';
import type {LauncherPage} from './dashboard-types';
import {NubiFace} from './Nubi';

type Notice={id:string;type:string;readAt:string|null;createdAt:string};
const labels:Record<string,string>={message:'Nova mensagem','friend-request':'Solicitação de amizade','friend-accepted':'Amizade aceita','space-invite':'Convite para Space','progress-level':'Novo nível','progress-achievement':'Conquista desbloqueada','progress-mission':'Missão concluída'};
export default function LauncherHeader({profile,games,progress,navigate,openGame,findUser,openServer}:{profile:ProfileDocument;games:Game[];progress:ProgressionView|null;navigate:(p:LauncherPage)=>void;openGame:(g:Game)=>void;findUser:(name:string)=>void;openServer:(id:string)=>void}){
  const [query,setQuery]=useState(''),[people,setPeople]=useState<SocialUser[]>([]),[servers,setServers]=useState<CommunityServer[]>([]);
  const [searchOpen,setSearchOpen]=useState(false),[noticesOpen,setNoticesOpen]=useState(false),[notices,setNotices]=useState<Notice[]>([]),[noticeError,setNoticeError]=useState('');
  const [nubiVisible,setNubiVisible]=useState(true);
  useEffect(()=>{
    const refresh=()=>void window.nebula.ai.preferences().then(p=>setNubiVisible(p.enabled&&p.visible)).catch(()=>setNubiVisible(false));
    refresh();const off=window.nebula.social.onEvent(({event})=>{if(event.startsWith('auth:'))refresh();});
    window.addEventListener('nebula-nubi-preferences',refresh);
    return()=>{off();window.removeEventListener('nebula-nubi-preferences',refresh);};
  },[]);
  const header=useRef<HTMLElement>(null);
  const refreshNotices=async()=>{
    try{const s=await window.nebula.social.status();if(!s.tokenReady){setNotices([]);return;}
      const n=await window.nebula.social.request<{items:Notice[]}>('GET','/api/notifications');setNotices(n.items);setNoticeError('');
    }catch{setNoticeError('Notificações indisponíveis no momento.');}
  };
  useEffect(()=>{void refreshNotices();return window.nebula.social.onEvent(({event})=>{if(event.startsWith('auth:')||event==='notification:new')void refreshNotices();});},[]);
  useEffect(()=>{
    const q=query.trim();setPeople([]);setServers([]);if(q.length<2)return;
    let live=true;const timer=window.setTimeout(()=>{
      void window.nebula.social.request<SocialUser[]>('GET','/api/users/search?q='+encodeURIComponent(q)).then(v=>{if(live)setPeople(v.slice(0,4));}).catch(()=>{});
      void window.nebula.social.request<CommunityServer[]>('GET','/api/discovery/servers').then(v=>{if(live)setServers(v.filter(s=>s.name.toLowerCase().includes(q.toLowerCase())).slice(0,4));}).catch(()=>{});
    },250);return()=>{live=false;clearTimeout(timer);};
  },[query]);
  useEffect(()=>{
    const close=(e:PointerEvent)=>{if(!header.current?.contains(e.target as Node)){setSearchOpen(false);setNoticesOpen(false);}};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setSearchOpen(false);setNoticesOpen(false);}};
    window.addEventListener('pointerdown',close);window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',key);};
  },[]);
  const matches=query.trim()?games.filter(g=>g.title.toLowerCase().includes(query.trim().toLowerCase())).slice(0,5):[];
  const finish=()=>{setSearchOpen(false);setQuery('');};
  const unread=notices.filter(n=>!n.readAt).length;
  const xp=progress?Math.max(0,Math.min(100,100*(progress.totalXp-progress.levelStart)/Math.max(1,progress.nextLevelXp-progress.levelStart))):0;
  return <header className="launcher-header" ref={header}>
    <div className="global-search-wrap"><label className="global-search"><Search size={18}/><input id="global-search" value={query} placeholder="Buscar jogos, amigos e grupos…" onFocus={()=>{setSearchOpen(true);setNoticesOpen(false);}} onChange={e=>{setQuery(e.target.value);setSearchOpen(true);}} onKeyDown={e=>{if(e.key==='Enter'&&matches[0]){openGame(matches[0]);finish();}}}/><kbd>Ctrl K</kbd></label>
      {searchOpen&&query.trim().length>=2&&<div className="header-popover search-results">
        {!!matches.length&&<><small>Jogos</small>{matches.map(g=><button key={g.id} onClick={()=>{openGame(g);finish();}}><Gamepad2 size={16}/>{g.title}</button>)}</>}
        {!!people.length&&<><small>Pessoas</small>{people.map(p=><button key={p.id} onClick={()=>{findUser(p.username);finish();}}><Users size={16}/>{p.displayName} · @{p.username}</button>)}</>}
        {!!servers.length&&<><small>Comunidades</small>{servers.map(s=><button key={s.id} onClick={()=>{openServer(s.id);finish();}}><Users size={16}/>{s.name}</button>)}</>}
        {!matches.length&&!people.length&&!servers.length&&<p>Sem resultados disponíveis. A busca social requer uma conta conectada.</p>}
      </div>}
    </div>
    <div className="header-actions">
      {nubiVisible&&<button className="header-nubi" aria-label="Abrir NebulaIA" title="Abrir Nubi" onClick={()=>window.dispatchEvent(new Event('nebula-nubi-open'))}><NubiFace expression="curious"/></button>}
      <div className="notice-wrap"><button className="header-icon" title="Notificações" aria-label="Notificações" onClick={()=>{setNoticesOpen(!noticesOpen);setSearchOpen(false);if(!noticesOpen)void refreshNotices();}}><Bell size={19}/>{unread>0&&<i>{unread>99?'99+':unread}</i>}</button>
      {noticesOpen&&<div className="header-popover notice-popover"><strong>Notificações</strong>{noticeError&&<p role="alert">{noticeError}</p>}
        {notices.length?notices.slice(0,8).map(n=><button key={n.id} className={n.readAt?'read':''} onClick={async()=>{
          try{if(!n.readAt)await window.nebula.social.request('POST','/api/notifications/'+n.id+'/read',{});await refreshNotices();setNoticesOpen(false);navigate(n.type==='message'?'messages':n.type.startsWith('progress-')?'achievements':'friends');}catch{setNoticeError('Não foi possível marcar a notificação.');}
        }}>{labels[n.type]??'Atualização da comunidade'}<small>{new Date(n.createdAt).toLocaleDateString('pt-BR')}</small></button>):<p>Nenhuma notificação disponível.</p>}
      </div>}</div>
      <button className="header-icon" title="Amigos" aria-label="Amigos" onClick={()=>navigate('friends')}><Users size={20}/></button>
      <button className="header-profile" onClick={()=>navigate('profile')}><span className="header-avatar">{profile.avatarUrl?<img src={profile.avatarUrl} alt=""/>:profile.displayName[0]}</span><span><strong>{profile.displayName}</strong><small>{progress?'Nível '+progress.level:'Perfil local'}</small></span>{progress&&<i className="header-xp"><b style={{width:xp+'%'}}/></i>}</button>
      <div className="header-window"><button onClick={()=>window.nebula.window.minimize()} aria-label="Minimizar"><Minus size={15}/></button><button onClick={()=>window.nebula.window.toggleMaximize()} aria-label="Maximizar"><Maximize2 size={14}/></button><button className="close" onClick={()=>window.nebula.window.close()} aria-label="Fechar"><X size={16}/></button></div>
    </div>
  </header>;
}
