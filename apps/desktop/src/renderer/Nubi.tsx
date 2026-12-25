import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Clipboard, History, MoreHorizontal, Plus, RotateCcw, Settings, Sparkles, Square, Trash2, X } from 'lucide-react';
import { defaultNubiPreferences, type AIConversation, type AIIntegration, type AIMessage, type KnowledgeEntry, type NubiExpression, type NubiPreferences } from '../../../../packages/shared/src/nebula-ai';
import './nubi.css';

const tips:Record<string,string>={library:'Use Adicionar jogo para selecionar um executável.',profile:'Abra Editar perfil para mudar banner, fundo e widgets.',communities:'Em Comunidades você pode criar servidores e organizar canais.',spaces:'Use Criar Space para organizar seu espaço.',achievements:'Consulte suas missões e conquistas em Progressão.'};

export function NubiFace({expression='idle',animated=true}:{expression?:NubiExpression;animated?:boolean}){
  const id=useId().replace(/:/g,'');
  const curved=expression==='happy'||expression==='excited';
  const sleepy=expression==='sleepy';
  const surprised=expression==='surprised'||expression==='loading';
  return <svg className={`nubi-face nubi-${expression} ${animated?'nubi-motion':''}`} viewBox="0 0 120 120" aria-hidden="true">
    <defs>
      <linearGradient id={id+'shell'} x1="0" x2=".8" y1="0" y2="1"><stop stopColor="#fff"/><stop offset=".48" stopColor="#eee9ff"/><stop offset="1" stopColor="#a99acb"/></linearGradient>
      <linearGradient id={id+'arm'} x2="1" y2="1"><stop stopColor="#ac79ff"/><stop offset="1" stopColor="#5933a7"/></linearGradient>
      <linearGradient id={id+'visor'} x2="0" y2="1"><stop stopColor="#382350"/><stop offset=".45" stopColor="#160e26"/><stop offset="1" stopColor="#100c1c"/></linearGradient>
      <radialGradient id={id+'light'}><stop stopColor="#ff9aff"/><stop offset=".65" stopColor="#ec36ff"/><stop offset="1" stopColor="#9b1fe6"/></radialGradient>
      <filter id={id+'glow'} x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="3"/></filter>
    </defs>
    <g className="nubi-body">
      <ellipse cx="60" cy="109" rx="27" ry="5" fill="#110b20" opacity=".4"/>
      <ellipse cx="29" cy="91" rx="8" ry="17" transform="rotate(22 29 91)" fill={`url(#${id}arm)`}/>
      <ellipse cx="91" cy="91" rx="8" ry="17" transform="rotate(-22 91 91)" fill={`url(#${id}arm)`}/>
      <path d="M37 78 Q60 70 83 78 L79 100 Q75 110 60 110 Q43 110 40 100Z" fill={`url(#${id}shell)`}/>
      <ellipse cx="60" cy="76" rx="13" ry="5" fill="#594276"/>
      <circle cx="60" cy="94" r="8" fill="#7847bd"/><circle cx="60" cy="93" r="5.5" fill={`url(#${id}light)`}/>
      <path d="M16 42 Q17 10 58 9 Q100 8 104 42 Q109 72 83 79 Q60 86 36 78 Q13 71 16 42Z" fill={`url(#${id}shell)`} stroke="#dcd2f5"/>
      <path d="M25 43 Q26 22 59 22 Q93 22 96 43 Q99 65 77 71 Q59 75 39 70 Q23 65 25 43Z" fill={`url(#${id}visor)`} stroke="#82729f" strokeWidth="1.6"/>
      <g className="nubi-eyes" fill="#ed43ff" stroke="#ed43ff">
        {[43,77].map((x,i)=><g key={x} transform={`translate(${x} 48)`}>
          {curved?<><path d="M-7 3 Q0 -9 7 3" fill="none" strokeWidth="4" strokeLinecap="round" filter={`url(#${id}glow)`}/><path d="M-7 3 Q0 -9 7 3" fill="none" strokeWidth="3.8" strokeLinecap="round"/></>:
          <g transform={`rotate(${expression==='confused'?(i?18:-18):expression==='error'?(i?25:-25):expression==='curious'?(i?0:-12):0})`}>
            <ellipse rx={surprised?6:7} ry={sleepy?2:surprised?10:8} filter={`url(#${id}glow)`}/>
            <ellipse rx={surprised?5.5:7} ry={sleepy?2:surprised?10:8} fill={`url(#${id}light)`} stroke="none"/>
          </g>}
        </g>)}
      </g>
    </g>
  </svg>;
}

export default function Nubi({section,dock=true}:{section:string;dock?:boolean}){
  const [prefs,setPrefs]=useState<NubiPreferences>(defaultNubiPreferences);
  const [integration,setIntegration]=useState<AIIntegration>({state:'unconfigured',provider:null,model:null});
  const [open,setOpen]=useState(false),[menu,setMenu]=useState(false),[config,setConfig]=useState(false),[history,setHistory]=useState(false);
  const [expression,setExpression]=useState<NubiExpression>('idle'),[tip,setTip]=useState('');
  const [conversations,setConversations]=useState<AIConversation[]>([]),[selected,setSelected]=useState<string|null>(null);
  const [messages,setMessages]=useState<AIMessage[]>([]),[matches,setMatches]=useState<KnowledgeEntry[]>([]);
  const [input,setInput]=useState(''),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [rename,setRename]=useState(''),[renaming,setRenaming]=useState(false);
  const [personalKey,setPersonalKey]=useState(''),[keyBusy,setKeyBusy]=useState(false),[keyNotice,setKeyNotice]=useState('');
  const [hidden,setHidden]=useState(false);
  const [closing,setClosing]=useState(false);
  const closeTimer=useRef<number|undefined>(undefined);
  const closePanel=()=>{
    if(closeTimer.current!==undefined)return;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setOpen(false);return;}
    setClosing(true);closeTimer.current=window.setTimeout(()=>{setOpen(false);setClosing(false);closeTimer.current=undefined;},120);
  };
  useEffect(()=>()=>{if(closeTimer.current!==undefined)window.clearTimeout(closeTimer.current);},[]);
  const seen=useRef(new Set<string>()),end=useRef<HTMLDivElement>(null),active=useRef<string|null>(null),generation=useRef(0);
  const reload=async()=>{setConversations(await window.nebula.ai.conversations());};
  useEffect(()=>{let live=true;
    void window.nebula.ai.preferences().then(p=>{if(live){setPrefs(p);setExpression('happy');}}).catch(()=>{});
    void window.nebula.ai.integration().then(i=>{if(live)setIntegration(i);}).catch(()=>{});
    return()=>{live=false;};
  },[]);
  useEffect(()=>{if(expression==='idle'||expression==='thinking'||expression==='loading')return;const t=setTimeout(()=>setExpression('idle'),1800);return()=>clearTimeout(t);},[expression]);
  useEffect(()=>{if(!open&&!menu)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenu(false);closePanel();}};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[open,menu]);
  useEffect(()=>{setTip('');if(prefs.enabled&&prefs.visible&&prefs.tips&&tips[section]&&!seen.current.has(section)){seen.current.add(section);setTip(tips[section]);}},[section,prefs.enabled,prefs.visible,prefs.tips]);
  useEffect(()=>{const handler=()=>{setHidden(false);setOpen(true);setConfig(true);setMenu(false);void reload().catch(e=>setError(String(e.message)));};window.addEventListener('nebula-ai-settings',handler);return()=>window.removeEventListener('nebula-ai-settings',handler);},[]);
  useEffect(()=>window.nebula.social.onEvent(({event})=>{
    if(event!=='auth:changed'&&event!=='auth:logout')return;
    generation.current++;setOpen(false);setSelected(null);setMessages([]);setMatches([]);setConversations([]);setInput('');setPersonalKey('');setKeyNotice('');setConsent(false);setBusy(false);setError('');setHidden(false);seen.current.clear();
    void window.nebula.ai.preferences().then(setPrefs).catch(()=>{});
    void window.nebula.ai.integration().then(setIntegration).catch(()=>setIntegration({state:'unconfigured',provider:null,model:null}));
  }),[]);
  useEffect(()=>{end.current?.scrollIntoView({block:'nearest'});},[messages,matches,busy]);
  const save=async(p:NubiPreferences)=>{try{setPrefs(await window.nebula.ai.savePreferences(p));window.dispatchEvent(new Event('nebula-nubi-preferences'));setError('');}catch(e){setError(String((e as Error).message));}};
  const show=()=>{setMenu(false);setOpen(true);setExpression('happy');setConfig(false);setTip('');void reload().catch(e=>setError(String(e.message)));};
  useEffect(()=>{
    const openPanel=()=>{setHidden(false);show();};
    window.addEventListener('nebula-nubi-open',openPanel);
    return()=>window.removeEventListener('nebula-nubi-open',openPanel);
  });
  const select=async(id:string)=>{try{setMessages(await window.nebula.ai.messages(id));setSelected(id);setMatches([]);setHistory(false);setConfig(false);setError('');}catch(e){setError(String((e as Error).message));}};
  const create=async()=>{try{const c=await window.nebula.ai.create();setSelected(c.id);setMessages([]);setMatches([]);setHistory(false);setConfig(false);setInput('');await reload();}catch(e){setError(String((e as Error).message));}};
  const send=async()=>{if(!input.trim()||busy)return;const text=input.trim(),version=generation.current;setError('');setBusy(true);setExpression('thinking');
    try{let id=selected;if(!id){const c=await window.nebula.ai.create();id=c.id;setSelected(id);setMessages([]);}active.current=id;
      const r=await window.nebula.ai.send(id,text,section,consent&&integration.state==='configured');
      if(version!==generation.current)return;
      setInput('');setMessages(await window.nebula.ai.messages(id));setMatches(r.reply?[]:r.matches);setExpression(r.error?'error':'happy');
      if(r.error)setError(r.error);await reload();
    }catch(e){if(version===generation.current){setError(String((e as Error).message));setExpression('error');}}finally{if(version===generation.current){active.current=null;setBusy(false);}}};
  const remove=async(id:string)=>{if(!window.confirm('Excluir esta conversa e suas mensagens?'))return;try{await window.nebula.ai.delete(id);if(selected===id){setSelected(null);setMessages([]);setMatches([]);}await reload();}catch(e){setError(String((e as Error).message));}};
  const copy=async(text:string)=>{try{await navigator.clipboard.writeText(text);}catch{setError('Não foi possível copiar.');}};
  const configureKey=async(remove=false)=>{
    setKeyBusy(true);setKeyNotice('');setError('');
    try{setIntegration(await window.nebula.ai.configurePersonalKey(remove?null:personalKey));setKeyNotice(remove?'Chave pessoal removida.':'Chave protegida neste dispositivo.');setConsent(false);}
    catch(e){setError((e as Error).message);}
    finally{setPersonalKey('');setKeyBusy(false);}
  };
  return <>
    {dock&&prefs.enabled&&prefs.visible&&!hidden&&<div className="nubi-anchor">
      <button className="nubi-trigger" title="Abrir NebulaIA" aria-label="Abrir NebulaIA" aria-expanded={open} onContextMenu={e=>{e.preventDefault();setMenu(!menu);}} onClick={()=>{if(prefs.opening==='menu')setMenu(!menu);else if(open)closePanel();else show();}} onMouseEnter={()=>setExpression('curious')}>
        <NubiFace expression={expression} animated={prefs.animations&&!prefs.reducedMotion}/><span><strong>Nubi</strong><small>Assistente Nebula</small></span>
      </button>
      <button className="nubi-options" aria-label="Opções do Nubi" aria-expanded={menu} onClick={()=>setMenu(!menu)}><MoreHorizontal size={17}/></button>
      {menu&&<div className="nubi-menu"><button onClick={show}>Abrir conversa</button><button onClick={()=>{setHidden(true);setMenu(false);}}>Ocultar até reiniciar</button><button onClick={()=>{void save({...prefs,visible:false});setMenu(false);}}>Ocultar Nubi</button></div>}
      {tip&&<div className="nubi-tip"><span>{tip}</span><button aria-label="Dispensar dica" onClick={()=>setTip('')}><X size={14}/></button></div>}
    </div>}
    {!dock&&prefs.enabled&&prefs.visible&&!hidden&&tip&&!open&&<div className="nubi-floating-tip" role="status">
      <button onClick={show}>{tip}</button><button aria-label="Dispensar dica" onClick={()=>setTip('')}><X size={14}/></button>
    </div>}
    {open&&<section className={`nubi-panel${closing?' is-closing':''}`} aria-label="NebulaIA">
      <header><NubiFace expression={expression} animated={prefs.animations&&!prefs.reducedMotion}/><div><strong>NebulaIA</strong><small>{integration.state==='configured'?'Gemini configurado':'Documentação local'}</small></div>
        <button title="Histórico" onClick={()=>{setHistory(!history);setConfig(false);}}><History size={17}/></button>
        <button title="Nova conversa" disabled={busy} onClick={()=>void create()}><Plus size={17}/></button>
        <button title="Configurações" onClick={()=>{setConfig(!config);setHistory(false);}}><Settings size={17}/></button>
        <button title="Minimizar" onClick={closePanel}><ChevronDown size={17}/></button>
        <button title="Fechar painel" onClick={()=>{closePanel();if(active.current)void window.nebula.ai.cancel(active.current);}}><X size={17}/></button>
      </header>
      {error&&<div className="nubi-error" role="alert">{error}<button onClick={()=>setError('')} aria-label="Fechar erro"><X size={14}/></button></div>}
      {config?<div className="nubi-config">
        <h3>Configurações do Nubi</h3>
        {([['enabled','Ativar Nubi'],['visible','Exibir mascote'],['animations','Animações'],['reducedMotion','Reduzir movimento'],['tips','Dicas contextuais'],['useContext','Usar seção atual como contexto']] as const).map(([key,label])=><label key={key}><span>{label}</span><input type="checkbox" checked={prefs[key]} onChange={e=>void save({...prefs,[key]:e.target.checked})}/></label>)}
        <label>Ao clicar<select value={prefs.opening} onChange={e=>void save({...prefs,opening:e.target.value as NubiPreferences['opening']})}><option value="panel">Abrir painel</option><option value="menu">Mostrar menu</option></select></label>
        <p>Integração · {integration.provider??'Não configurada'} {integration.model&&' · '+integration.model}</p>
        <form className="nubi-key-form" onSubmit={e=>{e.preventDefault();void configureKey();}}>
          <label htmlFor="nubi-personal-key">Chave pessoal do Gemini</label>
          <input id="nubi-personal-key" type="password" autoComplete="off" value={personalKey} maxLength={200} onChange={e=>setPersonalKey(e.target.value)} placeholder="Insira sua chave"/>
          <div><button disabled={keyBusy||!personalKey.trim()} type="submit">Guardar chave</button><button disabled={keyBusy} type="button" onClick={()=>void configureKey(true)}>Remover chave</button></div>
          <small>Protegida pelo Windows nesta conta. Cada envio ao Google exige consentimento. Uma chave pessoal tem prioridade sobre o serviço compartilhado.</small>
          {keyNotice&&<span role="status">{keyNotice}</span>}
        </form>
        <p>O histórico fica neste dispositivo, separado por identidade. Ao enviar ao Gemini com consentimento, até 12 mensagens recentes e trechos relevantes da documentação podem ser enviados.</p>
        <button onClick={()=>{if(window.confirm('Apagar todo o histórico desta conta neste dispositivo?'))void window.nebula.ai.clear().then(()=>{setSelected(null);setMessages([]);setMatches([]);return reload();}).catch(e=>setError(String(e.message)));}}><Trash2 size={15}/> Limpar histórico</button>
        <button onClick={()=>void save(defaultNubiPreferences)}><RotateCcw size={15}/> Restaurar preferências</button>
      </div>:history?<div className="nubi-history"><h3>Conversas</h3>{conversations.length?conversations.map(c=><div key={c.id}>
        <button onClick={()=>void select(c.id)}>{c.title}</button>
        <button title="Renomear" disabled={busy} onClick={()=>{setSelected(c.id);setRename(c.title);setRenaming(true);}}>Editar</button>
        <button title="Excluir" onClick={()=>void remove(c.id)}><Trash2 size={15}/></button>
      </div>):<p>Nenhuma conversa salva.</p>}
      {conversations.length>=50&&conversations.length%50===0&&<button onClick={()=>void window.nebula.ai.conversations(conversations.length).then(next=>setConversations(current=>[...current,...next])).catch(e=>setError(String(e.message)))}>Carregar mais conversas</button>}
      {renaming&&<form onSubmit={e=>{e.preventDefault();if(selected)void window.nebula.ai.rename(selected,rename).then(()=>{setRenaming(false);return reload();}).catch(err=>setError(String(err.message)));}}><input value={rename} maxLength={80} onChange={e=>setRename(e.target.value)}/><button>Salvar nome</button><button type="button" onClick={()=>setRenaming(false)}>Cancelar</button></form>}</div>:
      <div className="nubi-messages">
        {messages.length>=100&&<button onClick={()=>{if(selected)void window.nebula.ai.messages(selected,messages.length).then(older=>setMessages(current=>[...older,...current])).catch(e=>setError(String(e.message)));}}>Carregar mensagens anteriores</button>}
        {!messages.length&&<div className="nubi-welcome"><Sparkles size={20}/><strong>Como posso ajudar?</strong><span>{integration.state==='configured'?'Escolha se deseja enviar ao Gemini.':'A IA ainda não está conectada. Você pode pesquisar a documentação local.'}</span></div>}
        {messages.map(m=><article key={m.id} className={'nubi-message '+m.role}><small>{m.role==='user'?'Você':'Nubi'} · {new Date(m.createdAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</small><p>{m.content}</p><button title="Copiar mensagem" onClick={()=>void copy(m.content)}><Clipboard size={13}/></button></article>)}
        {!!matches.length&&<div className="nubi-results"><small>DOCUMENTAÇÃO LOCAL</small>{matches.map(m=><article key={m.id}><strong>{m.title}</strong><p>{m.text}</p></article>)}</div>}
        {busy&&<span className="nubi-processing">Consultando…</span>}<div ref={end}/>
      </div>}
      {!config&&!history&&<form className="nubi-compose" onSubmit={e=>{e.preventDefault();void send();}}>
        {integration.state==='configured'&&<label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> Enviar mensagem e histórico recente ao Google Gemini</label>}
        <textarea value={input} onChange={e=>setInput(e.target.value)} maxLength={4000} placeholder="Pergunte sobre o Nebula…" aria-label="Mensagem para Nubi"/>
        <div>{busy?<button type="button" onClick={()=>{if(active.current)void window.nebula.ai.cancel(active.current);}}><Square size={15}/> Cancelar</button>:<button type="submit" disabled={!input.trim()}><Check size={15}/> Enviar</button>}</div>
      </form>}
    </section>}
  </>;
}
