import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Keep the outgoing screen mounted briefly so navigation has a visible exit. */
export default function PageTransition({screenKey,children}:{screenKey:string;children:ReactNode}) {
  const [shown,setShown]=useState(screenKey);
  const [leaving,setLeaving]=useState(false);
  const previous=useRef(children);
  if(shown===screenKey) previous.current=children;
  useEffect(()=>{
    if(shown===screenKey){setLeaving(false);return;}
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setShown(screenKey);return;}
    setLeaving(true);
    const timer=window.setTimeout(()=>{setShown(screenKey);setLeaving(false);},110);
    return ()=>window.clearTimeout(timer);
  },[screenKey,shown]);
  return <div key={shown} className={`screen-transition${leaving?' is-leaving':''}`}>
    {shown===screenKey?children:previous.current}
  </div>;
}
