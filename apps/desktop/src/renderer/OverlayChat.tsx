import {useEffect,useState} from 'react';
import type {SocialConversation,SocialMessage} from '../../../../packages/shared/src';

export function OverlayChat({conversations,onError,initialId}:{conversations:SocialConversation[];onError:(message:string)=>void;initialId?:string}){
 const [selected,select]=useState<string|undefined>(initialId),[messages,setMessages]=useState<SocialMessage[]>([]),[draft,setDraft]=useState('');
 useEffect(()=>{
  if(!selected)return;
  let active=true;
  const load=()=>window.nebula.social.request<SocialMessage[]>('GET',`/api/conversations/${selected}/messages`).then(ms=>{if(active)setMessages(ms);}).catch(e=>{if(active)onError((e as Error).message);});
  void window.nebula.social.socketEvent('conversation:join',{conversationId:selected}).catch(()=>{});
  void load();const timer=setInterval(()=>void load(),5000);
  return()=>{active=false;clearInterval(timer);};
 },[selected,onError]);
 async function send(){if(!selected||!draft.trim())return;try{
  const message=await window.nebula.social.request<SocialMessage>('POST',`/api/conversations/${selected}/messages`,{body:draft.trim()});
  setMessages(old=>[...old.filter(m=>m.id!==message.id),message]);setDraft('');
 }catch(e){onError((e as Error).message);}}
 return <section className="overlay-panel overlay-tab-panel overlay-chat"><div className="overlay-panel-title"><div><small>SOCIAL NEBULA</small><h2>Mensagens</h2></div>{selected&&<button onClick={()=>{select(undefined);setMessages([]);}}>Voltar</button>}</div>
  {selected?<><div className="overlay-chat-messages">{messages.map(m=><article key={m.id}><strong>{m.displayName}</strong> <time>{new Date(m.createdAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}</time><p>{m.deleted?'Mensagem excluída':m.body||m.attachment?.name}</p></article>)}</div><form onSubmit={e=>{e.preventDefault();void send();}}><input value={draft} maxLength={2000} onChange={e=>setDraft(e.target.value)} placeholder="Escreva uma mensagem…"/><button disabled={!draft.trim()}>Enviar</button></form></>:<div className="overlay-large-list">{conversations.map(c=><button key={c.id} onClick={()=>{setMessages([]);select(c.id);}}><span><strong>{c.name||c.members.map(m=>m.displayName).join(', ')}</strong><small>{c.lastMessage||'Abrir conversa'}</small></span></button>)}{!conversations.length&&<p className="overlay-empty">Nenhuma conversa disponível.</p>}</div>}
 </section>;
}
