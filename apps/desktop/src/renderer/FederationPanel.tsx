import {useEffect,useState} from 'react';

export function FederationPanel({onConnected}:{onConnected:()=>void}){
 const [open,setOpen]=useState(false),[endpoint,setEndpoint]=useState(''),[invite,setInvite]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [status,setStatus]=useState<{listening:boolean;pending:number;retrying:number}>();
 useEffect(()=>{if(!open)return;let live=true;const load=()=>window.nebula.social.request<NonNullable<typeof status>>('GET','/api/federation/status').then(s=>{if(live)setStatus(s);}).catch(e=>{if(live)setNotice(e.message);});void load();const timer=setInterval(()=>void load(),10000);return()=>{live=false;clearInterval(timer);};},[open]);
 async function action(fn:()=>Promise<void>){setBusy(true);setNotice('');try{await fn();}catch(e){setNotice((e as Error).message);}finally{setBusy(false);}}
 return <div className="federation-panel"><button className="social-quiet" onClick={()=>setOpen(!open)}>{open?'Fechar rede entre computadores':'Rede entre computadores'}</button>
  {open&&<section className="social-panel"><h3>Conexão entre launchers</h3><p>Configure o endereço HTTPS público que encaminha a rota de federação para a porta local 4318. Cada pessoa precisa de um endereço alcançável.</p>
   {status&&<p>{status.listening?'Entrada local ativa':'Porta local 4318 indisponível'} · {status.pending} envios pendentes{status.retrying>0?` · ${status.retrying} conexões em nova tentativa`:''}</p>}
   <form onSubmit={e=>{e.preventDefault();void action(async()=>{await window.nebula.social.request('PUT','/api/federation/settings',{endpoint});setNotice('Endereço salvo.');});}}><input type="url" required placeholder="https://seu-endereco.example" value={endpoint} onChange={e=>setEndpoint(e.target.value)}/><button disabled={busy}>Salvar endereço</button></form>
   <button disabled={busy} onClick={()=>void action(async()=>{const r=await window.nebula.social.request<{invite:string}>('GET','/api/federation/invite');await navigator.clipboard.writeText(r.invite);setNotice('Convite copiado. Compartilhe com seu amigo.');})}>Copiar meu convite</button>
   <form onSubmit={e=>{e.preventDefault();void action(async()=>{await window.nebula.social.request('POST','/api/federation/connect',{invite:invite.trim()});setInvite('');setNotice('Solicitação registrada. Será enviada quando o servidor remoto estiver acessível.');onConnected();});}}><input required maxLength={18000} placeholder="Cole o convite do amigo" value={invite} onChange={e=>setInvite(e.target.value)}/><button disabled={busy}>Adicionar por convite</button></form>
   {notice&&<p role="status">{notice}</p>}
  </section>}
 </div>;
}
