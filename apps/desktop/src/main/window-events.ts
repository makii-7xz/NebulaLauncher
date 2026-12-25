import type {BrowserWindow} from 'electron';

/** Socket callbacks may outlive the window during shutdown. */
export function sendWindowEvent(window:BrowserWindow|undefined,channel:string,data:unknown):boolean{
  if(!window||window.isDestroyed())return false;
  const contents=window.webContents;
  if(contents.isDestroyed())return false;
  try{contents.send(channel,data);return true;}
  catch(error){if(window.isDestroyed()||contents.isDestroyed())return false;throw error;}
}
