import {useEffect,useState} from 'react';
import {Activity,ArrowRight,ChevronLeft,ChevronRight,Gamepad2,Headphones,Image,Layers,Monitor,Play,Radio,Settings,Shield,Sparkles,Trophy,Users,Video} from 'lucide-react';
import type {Game,MonitorSnapshot,ProfileDocument,SocialUser,ProgressionView} from '../../../../packages/shared/src';
import type {LauncherPage} from './dashboard-types';
import {NubiFace} from './Nubi';

export function useDashboardData(active:boolean){
  const [friends,setFriends]=useState<SocialUser[]>([]),[progress,setProgress]=useState<ProgressionView|null>(null);
  const [monitor,setMonitor]=useState<MonitorSnapshot|null>(null),[socialState,setSocialState]=useState<'loading'|'signed-out'|'ready'|'error'>('loading');
  const [cpuHistory,setCpuHistory]=useState<number[]>([]);
  useEffect(()=>{
    let live=true;
    const refresh=async()=>{
      try{
        const session=await window.nebula.social.status();
        if(!live)return;
        if(!session.tokenReady){setFriends([]);setProgress(null);setSocialState('signed-out');return;}
        const [f,p]=await Promise.allSettled([
          window.nebula.social.request<SocialUser[]>('GET','/api/friends'),
          window.nebula.social.request<ProgressionView>('GET','/api/progression')
        ]);
        if(!live)return;
        setFriends(f.status==='fulfilled'?f.value:[]);setProgress(p.status==='fulfilled'?p.value:null);
        setSocialState(f.status==='fulfilled'?'ready':'error');
      }catch{if(live)setSocialState('error');}
    };
    void refresh();
    const off=window.nebula.social.onEvent(({event})=>{if(event.startsWith('auth:')||event.startsWith('friend')||event==='connection:state'||event==='progress:changed')void refresh();});
    return()=>{live=false;off();};
  },[]);
  useEffect(()=>{
    if(!active)return;
    let live=true,inflight=false;
    const tick=async()=>{if(inflight)return;inflight=true;try{const s=await window.nebula.monitor.snapshot();if(live){setMonitor(s);if(s.cpu.usage!=null)setCpuHistory(h=>[...h.slice(-23),s.cpu.usage!]);}}catch{if(live)setMonitor(null);}finally{inflight=false;}};
    void tick();const timer=window.setInterval(()=>void tick(),5000);
    return()=>{live=false;clearInterval(timer);};
  },[active]);
  return {friends,progress,monitor,socialState,cpuHistory};
}

type Props={
  games:Game[];profile:ProfileDocument;data:ReturnType<typeof useDashboardData>;
  navigate:(page:LauncherPage)=>void;launch:(g:Game)=>void;openGame:(g:Game)=>void;addGame:()=>void;
};
const percent=(v:number|null|undefined)=>v==null?'Indisponível':Math.round(v)+'%';
const gb=(v:number|null|undefined)=>v==null?'Indisponível':(v/1024**3).toFixed(1)+' GB';
const presence:Record<string,string>={online:'Online',away:'Ausente',busy:'Ocupado',invisible:'Offline',offline:'Offline'};
function Gauge({label,value}:{label:string;value:number|null|undefined}){
  const n=value==null?0:Math.max(0,Math.min(100,value));
  return <div className="dash-gauge"><div className="gauge-ring" title={percent(value)} style={{'--gauge':n+'%'} as React.CSSProperties}><span>{value==null?'—':percent(value)}</span></div><small>{label}</small></div>;
}
function CpuChart({values}:{values:number[]}){
  if(values.length<2)return null;
  const points=values.map((v,i)=>`${i*100/(values.length-1)},${38-Math.max(0,Math.min(100,v))*.34}`).join(' ');
  return <svg className="dash-cpu-chart" viewBox="0 0 100 42" preserveAspectRatio="none" role="img" aria-label="Histórico recente de CPU"><polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></svg>;
}
export default function Dashboard({games,profile,data,navigate,launch,openGame,addGame}:Props){
  const [slide,setSlide]=useState(0),[nubiEnabled,setNubiEnabled]=useState(true);
  useEffect(()=>{const refresh=()=>void window.nebula.ai.preferences().then(p=>setNubiEnabled(p.enabled&&p.visible)).catch(()=>setNubiEnabled(false));
    refresh();window.addEventListener('nebula-nubi-preferences',refresh);return()=>window.removeEventListener('nebula-nubi-preferences',refresh);},[]);
  const slides=[
    {tag:'Seu espaço de jogo',title:'Bem-vindo ao',accent:'Nebula Launcher',description:'Sua central para jogar, conectar e acompanhar seu universo.',action:'Explorar biblioteca',page:'library' as LauncherPage},
    {tag:'Sua comunidade',title:'Conecte seu',accent:'universo',description:'Encontre amigos, converse e participe de comunidades.',action:'Abrir social',page:'friends' as LauncherPage},
    {tag:'Desempenho',title:'Seu PC em',accent:'tempo real',description:'Acompanhe os sensores disponíveis durante suas sessões.',action:'Abrir monitor',page:'monitor' as LauncherPage}
  ];
  const current=slides[slide],gpu=data.monitor?.gpus[0],ram=data.monitor?.memory;
  const unlocked=data.progress?.achievements.filter(a=>a.unlockedAt).sort((a,b)=>b.unlockedAt!.localeCompare(a.unlockedAt!)).slice(0,3)??[];
  const shown=[...games].sort((a,b)=>(b.lastPlayedAt??'').localeCompare(a.lastPlayedAt??'')||Number(b.favorite)-Number(a.favorite)).slice(0,6);
  const friends=data.friends.filter(f=>f.presence&&f.presence!=='offline'&&f.presence!=='invisible').slice(0,5);
  return <div className="nebula-dashboard">
    <div className="dash-top">
      <div className="dash-main">
        <section className="dash-hero">
          <div className="hero-orbit" aria-hidden="true"/>{nubiEnabled&&<div className="hero-nubi" aria-hidden="true"><NubiFace expression={slide===0?'happy':slide===1?'curious':'thinking'}/></div>}
          <button className="hero-arrow prev" aria-label="Destaque anterior" onClick={()=>setSlide((slide+slides.length-1)%slides.length)}><ChevronLeft size={23}/></button>
          <div className="hero-copy"><span className="dash-tag"><Sparkles size={14}/>{current.tag}</span>
            <h1>{current.title}<br/><em>{current.accent}</em></h1><p>{current.description}</p>
            <button className="primary-button" onClick={()=>navigate(current.page)}><Play size={15} fill="currentColor"/>{current.action}</button>
          </div>
          <button className="hero-arrow next" aria-label="Próximo destaque" onClick={()=>setSlide((slide+1)%slides.length)}><ChevronRight size={23}/></button>
          <div className="hero-dots">{slides.map((s,i)=><button key={s.tag} aria-label={'Destaque: '+s.tag} aria-current={slide===i?'true':undefined} onClick={()=>setSlide(i)}/>)}</div>
        </section>
        <section className="dash-games">
          <header className="dash-section-heading"><h2><Gamepad2 size={19}/> Seus jogos</h2><button onClick={()=>navigate('library')}>Ver biblioteca <ArrowRight size={15}/></button></header>
          {shown.length?<div className="dash-game-grid">{shown.map(g=><article className="dash-game" key={g.id}>
            <button className="dash-cover" onClick={()=>openGame(g)} aria-label={'Detalhes de '+g.title}>
              {g.cover||g.hero?<img src={g.cover||g.hero} alt="" loading="lazy"/>:<span>{g.icon?<img className="cover-icon" src={g.icon} alt=""/>:g.title.slice(0,1)}</span>}
            </button><button className="dash-launch" disabled={g.installed===false} onClick={()=>launch(g)} aria-label={'Iniciar '+g.title}><Play size={15} fill="currentColor"/></button>
            <div className="dash-game-label"><strong title={g.title}>{g.title}</strong><small>{g.installed===false?'Instalação ausente':g.playtimeSeconds>=60?Math.floor(g.playtimeSeconds/3600)+' h '+Math.floor(g.playtimeSeconds%3600/60)+' min':g.installed===true?'Instalado':'Na biblioteca'}</small></div>
          </article>)}</div>:<div className="dash-empty"><Gamepad2 size={21}/><span>Sua biblioteca está vazia.</span><button onClick={addGame}>Adicionar jogo</button></div>}
        </section>
      </div>
      <aside className="dash-rail">
        <section className="dash-panel friends-panel"><header><h2><Users size={18}/> Seus amigos</h2><span>{data.friends.length}</span></header>
          {friends.length?<div className="dash-friends">{friends.map(f=><button key={f.id} onClick={()=>navigate('friends')}><span className="dash-avatar">{f.displayName[0]}<i className={'presence-dot '+(f.presence??'offline')}/></span><span><strong>{f.displayName}</strong><small>{f.game?'Jogando '+f.game:presence[f.presence??'offline']}</small></span></button>)}</div>:
            <p className="dash-muted">{data.socialState==='signed-out'?'Entre na conta para ver seus amigos.':data.socialState==='error'?'Serviço social indisponível.':'Nenhum amigo online agora.'}</p>}
          <button className="dash-outline" onClick={()=>navigate('friends')}>Ver amigos <ArrowRight size={14}/></button>
        </section>
        <section className="dash-panel nubi-card"><header><h2>Nubi <i className="neon-dot"/></h2></header>
          <div className="nubi-card-body"><p>{nubiEnabled?'Seu assistente do Nebula.':'O mascote está desativado.'}</p>
            {nubiEnabled&&<NubiFace expression="happy"/>}</div>
          <button className="dash-outline" onClick={()=>window.dispatchEvent(new Event(nubiEnabled?'nebula-nubi-open':'nebula-ai-settings'))}>{nubiEnabled?'Conversar com Nubi':'Configurar Nubi'} <ArrowRight size={14}/></button>
        </section>
      </aside>
    </div>
    <div className="dash-bottom">
      <section className="dash-panel performance-panel"><header><h2><Monitor size={18}/> Seu PC</h2><button onClick={()=>navigate('monitor')} aria-label="Abrir monitor"><ChevronRight size={17}/></button></header>
        <div className="gauge-row"><Gauge label="CPU" value={data.monitor?.cpu.usage}/><Gauge label="GPU" value={gpu?.usage}/><Gauge label="RAM" value={ram?.total&&ram.used!=null?ram.used/ram.total*100:null}/></div>
        <CpuChart values={data.cpuHistory}/>
        <div className="monitor-summary"><span>GPU <b>{gpu?.temperature==null?'Sem sensor':gpu.temperature+' °C'}</b></span><span>RAM livre <b>{gb(ram?.free)}</b></span></div>
      </section>
      <section className="dash-panel achievement-panel"><header><h2><Trophy size={18}/> Conquistas recentes</h2><button onClick={()=>navigate('achievements')} aria-label="Ver conquistas"><ChevronRight size={17}/></button></header>
        {unlocked.length?unlocked.map(a=><div className="dash-achievement" key={a.id}><Trophy size={18}/><span><strong>{a.name}</strong><small>{a.description}</small></span><b>+{a.xp} XP</b></div>):<p className="dash-muted">Nenhuma conquista desbloqueada ainda.</p>}
      </section>
      <section className="dash-panel shortcuts-panel"><header><h2><Sparkles size={18}/> Atalhos rápidos</h2></header>
        <div className="dash-shortcuts">
          <button onClick={()=>window.nebula.runtime.openOverlay()}><Layers size={21}/>Overlay</button>
          <button onClick={()=>navigate('captures')}><Image size={21}/>Capturas</button>
          <button onClick={()=>navigate('streaming')}><Video size={21}/>Streaming</button>
          <button onClick={()=>navigate('themes')}><Settings size={21}/>Temas</button>
        </div>
      </section>
    </div>
  </div>;
}
