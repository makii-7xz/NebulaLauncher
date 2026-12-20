import {useState,useEffect,useRef} from 'react';
import {settings,microphone,level,type Prefs} from './media';
import './voice.css';

export function AudioSettings(){
 const [p,set]=useState(settings),[devices,list]=useState<MediaDeviceInfo[]>([]),[error,fail]=useState(''),[meter,show]=useState(-1);
 const stop=useRef<()=>void>(()=>{});
 function save(change:Partial<Prefs>){
  const next={...p,...change};
  localStorage.setItem('voice.v1',JSON.stringify(next));set(next);window.dispatchEvent(new Event('voice-settings'));
 }
 useEffect(()=>{
  const load=()=>navigator.mediaDevices.enumerateDevices().then(list).catch(()=>fail('Dispositivos indisponíveis.'));
  void load();navigator.mediaDevices.addEventListener('devicechange',load);
  return ()=>{stop.current();navigator.mediaDevices.removeEventListener('devicechange',load);};
 },[]);
 async function test(){
  if(meter>=0){stop.current();show(-1);return;}
  fail('');show(0);
  let cancelled=false;
  stop.current=()=>{cancelled=true;};
  try{
   const track=await microphone(p);
   if(cancelled){track.stop();return;}
   const session=level(track,v=>show(Math.min(100,v*p.gain/20)),p);
   stop.current=()=>{track.stop();session.close();};
   track.onended=()=>{stop.current();show(-1);};
   list(await navigator.mediaDevices.enumerateDevices());
  }catch{stop.current();show(-1);fail('Verifique a permissão do microfone e o dispositivo selecionado.');}
 }
 return <section className="settings-group audio-settings"><h2>Voz e áudio</h2>
 <p>As chamadas começam com o microfone desligado. As mudanças de entrada valem na próxima ativação.</p>
 {(['input','output'] as const).map(k=><label key={k}>{k==='input'?'Microfone':'Saída de áudio'}
 <select value={p[k]} onChange={e=>save({[k]:e.target.value})}><option value="">Padrão do Windows</option>
 {devices.filter(d=>d.kind==='audio'+k&&d.deviceId&&d.deviceId!=='default').map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Dispositivo '+(i+1)}</option>)}</select></label>)}
 <button className="secondary-button" onClick={test}>{meter>=0?'Parar teste · microfone ativo':'Ativar microfone para testar'}</button>
 {meter>=0&&<meter max={100} value={meter}/>}
 {(['gain','volume','threshold'] as const).map(k=><label key={k}>{{gain:'Volume de entrada',volume:'Volume de saída',threshold:'Limiar de voz'}[k]} · {p[k]}%
 <input type="range" min="0" max={k==='gain'?200:k==='volume'?100:20} value={p[k]} onChange={e=>save({[k]:Number(e.target.value)})}/></label>)}
 {(['noise','echo','ptt'] as const).map(k=><label key={k}>{{noise:'Supressão de ruído',echo:'Cancelar eco',ptt:'Segurar para falar com o launcher em foco'}[k]}<input type="checkbox" checked={p[k]} onChange={e=>save({[k]:e.target.checked})}/></label>)}
 {p.ptt&&<label>Atalho<input readOnly value={p.key} onKeyDown={e=>{if(/^(Space|Key[A-Z]|Digit[0-9]|ControlLeft|AltLeft|ShiftLeft)$/.test(e.code)){e.preventDefault();save({key:e.code});}}}/></label>}
 {error&&<p role="alert">{error}</p>}</section>;
}
