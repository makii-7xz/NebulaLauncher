import {useEffect,useState} from 'react';
import type {Game,SocialUser} from '../../../../packages/shared/src';

async function gameKey(game:Game){
  const name=game.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const bytes=new TextEncoder().encode(name||game.source||game.title);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}

export function useLibrarySharing(games:Game[],visible:boolean,ready:boolean){
  const [user,setUser]=useState<SocialUser|null>(null);
  const [sharing,setSharing]=useState(false);
  const [problem,setProblem]=useState('');
  const [version,refresh]=useState(0);
  useEffect(()=>window.nebula.social.onEvent(({event})=>{
    if(event==='auth:logout'||event==='auth:complete'||event==='connection:state')refresh(x=>x+1);
  }),[]);
  useEffect(()=>{
    if(!ready)return;
    let stale=false;
    async function sync(){
      const {user}=await window.nebula.social.status();
      if(stale)return;
      setUser(user);
      setSharing(false);
      setProblem('');
      if(!user){setSharing(false);return;}
      const info=await window.nebula.social.request<{sharing:boolean}>('GET','/api/library');
      if(stale)return;
      setSharing(info.sharing);
      if(info.sharing){
        const keys=visible?await Promise.all(games.map(gameKey)):null;
        if(stale)return;
        await window.nebula.social.request('PUT','/api/library',{owner:user.id,keys});
        if(!stale)setSharing(visible);
      }
    }
    void sync().catch(()=>{if(!stale)setProblem('A sincronização falhou. A lista anterior pode continuar visível.');});
    return ()=>{stale=true;};
  },[ready,version,games,visible]);
  async function toggle(){
    if(!user)return;
    try{
      const keys=sharing?null:await Promise.all(games.map(gameKey));
      await window.nebula.social.request('PUT','/api/library',{owner:user.id,keys});
      setSharing(!sharing);setProblem('');
    }catch{setProblem('Não foi possível alterar o compartilhamento. Tente novamente.');}
  }
  return {user,sharing,toggle,problem};
}
export function LibraryFriends({game}:{game:Game}){
  const [names,setNames]=useState<SocialUser[]>([]);
  const [hint,setHint]=useState('Consultando amigos…');
  useEffect(()=>{
    let active=true;
    async function load(){
      const {user}=await window.nebula.social.status();
      if(!user)return 'Entre pela aba Amigos para ver jogos em comum.';
      const users=await window.nebula.social.request<SocialUser[]>('GET','/api/library/friends?key='+await gameKey(game));
      if(active)setNames(users);
      return users.length?'':'Nenhum amigo compartilhou este jogo.';
    }
    void load().catch(()=>'Serviço social indisponível.').then(s=>{if(active)setHint(s);});
    return ()=>{active=false;};
  },[game.title]);
  return <section className="detail-panel shared-games"><h3>Amigos com este jogo</h3>
    {hint||names.map(u=><span key={u.id}>{u.displayName} · @{u.username}</span>)}
  </section>;
}
