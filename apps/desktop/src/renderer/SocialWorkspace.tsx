import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Activity,Compass,Hash,MessageCircle,Plus,Search,Users,MessagesSquare} from 'lucide-react';
import type {CommunityServer,SocialConversation,SocialStatus,SocialUser} from '../../../../packages/shared/src/index';
import './social-workspace.css';

type Section='friends'|'messages'|'communities'|'spaces';
type Props={section?:Section;conversation?:string;server?:string|null;onSection:(s:Section)=>void;onConversation:(id:string)=>void;onServer:(id:string)=>void;children:ReactNode};

export default function SocialWorkspace({section,conversation,server,onSection,onConversation,onServer,children}:Props){
 if(!section)return <>{children}</>;
 return <SocialWorkspaceContent section={section} conversation={conversation} server={server} onSection={onSection} onConversation={onConversation} onServer={onServer}>{children}</SocialWorkspaceContent>;
}
function SocialWorkspaceContent({section,conversation,server,onSection,onConversation,onServer,children}:Props&{section:Section}){
 const [session,setSession]=useState<SocialStatus|null>(null),[friends,setFriends]=useState<SocialUser[]>([]),[chats,setChats]=useState<SocialConversation[]>([]),[servers,setServers]=useState<CommunityServer[]>([]),[query,setQuery]=useState(''),[showSearch,setShowSearch]=useState(false),[unavailable,setUnavailable]=useState(false);
 const seq=useRef(0);
 useEffect(()=>{
  let alive=true;let timer:ReturnType<typeof setTimeout>|undefined;
  const load=async()=>{
   const n=++seq.current;
   try{
    const s=await window.nebula.social.status();if(!alive||n!==seq.current)return;
    setSession(s);if(!s.tokenReady){setFriends([]);setChats([]);setServers([]);setUnavailable(false);return;}
    const results=await Promise.allSettled([
     window.nebula.social.request<SocialUser[]>('GET','/api/friends'),
     window.nebula.social.request<SocialConversation[]>('GET','/api/conversations'),
     window.nebula.social.request<CommunityServer[]>('GET','/api/servers')]);
    if(!alive||n!==seq.current)return;
    if(results[0].status==='fulfilled')setFriends(results[0].value);
    if(results[1].status==='fulfilled')setChats(results[1].value);
    if(results[2].status==='fulfilled')setServers(results[2].value);
    setUnavailable(results.some(r=>r.status==='rejected'));
   }catch{if(alive)setUnavailable(true);}
  };
  void load();
  const off=window.nebula.social.onEvent(({event})=>{
   if(['auth:complete','connection:state','conversation:message','notification:new','friend:accepted','friend:request','presence:changed','server:updated','server:created'].includes(event)){
    clearTimeout(timer);timer=setTimeout(()=>void load(),350);
   }
  });
  const interval=setInterval(()=>void load(),60000);
  return()=>{alive=false;clearTimeout(timer);clearInterval(interval);off();};
 },[]);
 const self=session?.user?.id;
 const chatName=(c:SocialConversation)=>c.name||c.members.filter(m=>m.id!==self).map(m=>m.displayName).join(', ')||'Conversa';
 const visible=chats.filter(c=>chatName(c).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 const active=friends.filter(f=>f.presence&&f.presence!=='offline'&&f.presence!=='invisible');
 return <div className={`sw-workspace sw-section-${section}`}>
  <aside className="sw-rail" aria-label="Servidores">
   <button className={'sw-rail-button '+(section==='friends'||section==='messages'?'selected':'')} title="Social Nebula" onClick={()=>onSection('friends')}><MessagesSquare size={21}/></button>
   <span className="sw-divider"/>
   {servers.map(s=><button key={s.id} title={s.name} aria-label={s.name} className={'sw-rail-button '+(section==='communities'&&server===s.id?'selected':'')} onClick={()=>onServer(s.id)}>{s.name.slice(0,2).toUpperCase()}</button>)}
   <button className={'sw-rail-button '+(section==='communities'&&!server?'selected':'')} title="Explorar e criar servidores" onClick={()=>onSection('communities')}><Plus size={21}/></button>
   <button className={'sw-rail-button '+(section==='spaces'?'selected':'')} title="Nebula Spaces" onClick={()=>onSection('spaces')}><Compass size={20}/></button>
  </aside>
  <aside className="sw-sidebar">
   <div className="sw-sidebar-title"><strong>Social</strong><span>NEBULA</span></div>
   <div className="sw-search"><Search size={16}/><input aria-label="Buscar conversas" placeholder="Buscar conversas" value={query} onChange={e=>{setQuery(e.target.value);setShowSearch(true);}}/>{showSearch&&query&&<button onClick={()=>{setQuery('');setShowSearch(false);}}>×</button>}</div>
   <button className={'sw-nav '+(section==='friends'?'selected':'')} onClick={()=>onSection('friends')}><Users size={18}/> Amigos <em>{friends.length}</em></button>
   <button className={'sw-nav '+(section==='messages'&&!conversation?'selected':'')} onClick={()=>onSection('messages')}><MessageCircle size={18}/> Mensagens diretas</button>
   <div className="sw-label">CONVERSAS DIRETAS</div>
   <div className="sw-chat-links">{visible.map(c=><button key={c.id} className={'sw-chat-link '+(section==='messages'&&conversation===c.id?'selected':'')} onClick={()=>onConversation(c.id)}>
    <span className="sw-avatar">{chatName(c)[0]}</span><span><strong>{chatName(c)}</strong><small>{c.lastMessage||'Abrir conversa'}</small></span>
   </button>)}{!visible.length&&<p className="sw-muted">{query?'Nenhuma conversa encontrada.':'Suas conversas aparecerão aqui.'}</p>}</div>
   {unavailable&&<p className="sw-muted" role="status">Serviço social indisponível no momento.</p>}
  </aside>
  <div className="sw-content">{children}</div>
  {section==='messages'&&<aside className="sw-activity"><div className="sw-activity-title"><Activity size={17}/> Atividade dos amigos</div>
   {active.length?active.map(f=><div className="sw-activity-row" key={f.id}><span className="sw-avatar">{f.displayName[0]}<i className={'presence-dot '+f.presence}/></span><span><strong>{f.displayName}</strong><small>{f.game?'Jogando '+f.game:f.presence==='busy'?'Ocupado':f.presence==='away'?'Ausente':'Online'}</small></span></div>):<p className="sw-muted">Nenhum amigo online agora.</p>}
   <button className="sw-see-all" onClick={()=>onSection('friends')}><Hash size={14}/> Ver amigos</button>
  </aside>}
 </div>;
}
