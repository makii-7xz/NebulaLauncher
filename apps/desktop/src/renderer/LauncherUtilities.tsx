import {ArrowRight,MonitorUp,Palette,Video} from 'lucide-react';
import type {Settings} from '../../../../packages/shared/src';
import type {LauncherPage} from './dashboard-types';

export const launcherThemes:Record<string,string>={'#A855F7':'Roxo neon','#EF4444':'Vermelho','#17376B':'Azul escuro','#22D3EE':'Ciano','#FFFFFF':'Branco'};
export function LauncherUtilities({page,settings,save,navigate}:{page:'themes'|'streaming';settings:Settings;save:(s:Settings)=>void;navigate:(p:LauncherPage)=>void}){
  if(page==='themes')return <div className="page utility-page"><header><Palette size={24}/><div><h1>Temas</h1><p>Escolha a cor de destaque do launcher.</p></div></header>
    <section className="dash-panel"><h2>Paleta da interface</h2><div className="theme-options">{Object.entries(launcherThemes).map(([color,label])=><button key={color} aria-pressed={settings.accent.toUpperCase()===color} onClick={()=>save({...settings,accent:color})}><i style={{background:color}}/>{label}</button>)}</div></section></div>;
  return <div className="page utility-page"><header><Video size={24}/><div><h1>Streaming</h1><p>Compartilhe uma janela em uma chamada ou gerencie suas gravações.</p></div></header>
    <section className="dash-panel"><h2><MonitorUp size={19}/> Compartilhamento de tela</h2><p>Abra uma conversa, inicie uma chamada e selecione Compartilhar tela. Você escolhe a fonte antes de transmitir.</p><button className="primary-button" onClick={()=>navigate('messages')}>Abrir mensagens <ArrowRight size={16}/></button></section>
    <section className="dash-panel"><h2>Gravações locais</h2><p>Selecione uma fonte na biblioteca de capturas para iniciar uma gravação.</p><button className="secondary-button" onClick={()=>navigate('captures')}>Abrir capturas <ArrowRight size={16}/></button></section>
  </div>;
}
