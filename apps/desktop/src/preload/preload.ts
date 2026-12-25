import { contextBridge, ipcRenderer } from 'electron';
import type { NebulaApi } from '../../../../packages/shared/src/index';

const api: NebulaApi = {
  ai:{
    configurePersonalKey:key=>ipcRenderer.invoke('ai:request','configurePersonalKey',[key]),
    preferences:()=>ipcRenderer.invoke('ai:request','preferences',[]),
    savePreferences:value=>ipcRenderer.invoke('ai:request','savePreferences',[value]),
    integration:()=>ipcRenderer.invoke('ai:request','integration',[]),
    conversations:offset=>ipcRenderer.invoke('ai:request','conversations',[offset??0]),
    create:()=>ipcRenderer.invoke('ai:request','create',[]),
    rename:(id,title)=>ipcRenderer.invoke('ai:request','rename',[id,title]),
    delete:id=>ipcRenderer.invoke('ai:request','delete',[id]),
    clear:()=>ipcRenderer.invoke('ai:request','clear',[]),
    messages:(id,offset)=>ipcRenderer.invoke('ai:request','messages',[id,offset??0]),
    send:(id,text,section,consent)=>ipcRenderer.invoke('ai:request','send',[id,text,section,consent]),
    cancel:id=>ipcRenderer.invoke('ai:request','cancel',[id]),
  },
  games: {
    cover: id => ipcRenderer.invoke('games:cover',id),
    scan: () => ipcRenderer.invoke('games:scan'),
    list: () => ipcRenderer.invoke('games:list'),
    session: () => ipcRenderer.invoke('games:session'),
    add: () => ipcRenderer.invoke('games:add'),
    update: (id, patch) => ipcRenderer.invoke('games:update', id, patch),
    remove: (id) => ipcRenderer.invoke('games:remove', id),
    launch: (id) => ipcRenderer.invoke('games:launch', id),
  },
  profile: { get: () => ipcRenderer.invoke('profile:get'), save: (value) => ipcRenderer.invoke('profile:save', value), upload: (kind) => ipcRenderer.invoke('profile:upload', kind), saveProcessedWidget:dataUrl=>ipcRenderer.invoke('profile:save-processed-widget',dataUrl), removeMedia: (kind) => ipcRenderer.invoke('profile:remove-media', kind) },
  settings: { get: () => ipcRenderer.invoke('settings:get'), save: (value) => ipcRenderer.invoke('settings:save', value) },
  monitor:{snapshot:()=>ipcRenderer.invoke('monitor:snapshot')},
  runtime:{get:()=>ipcRenderer.invoke('runtime:get'),save:value=>ipcRenderer.invoke('runtime:save',value),openOverlay:()=>ipcRenderer.send('runtime:open-overlay')},
  capture:{list:()=>ipcRenderer.invoke('capture:list'),saveImage:data=>ipcRenderer.invoke('capture:save-image',data),rename:(id,title)=>ipcRenderer.invoke('capture:rename',id,title),favorite:(id,value)=>ipcRenderer.invoke('capture:favorite',id,value),delete:id=>ipcRenderer.invoke('capture:delete',id),open:id=>ipcRenderer.invoke('capture:open',id),copyImage:id=>ipcRenderer.invoke('capture:copy-image',id),folder:()=>ipcRenderer.invoke('capture:folder'),beginRecord:()=>ipcRenderer.invoke('capture:record:begin'),appendRecord:(id,data)=>ipcRenderer.invoke('capture:record:append',id,data),finishRecord:(id,commit)=>ipcRenderer.invoke('capture:record:finish',id,commit)},
  overlay:{close:()=>ipcRenderer.send('overlay:close'),passthrough:value=>ipcRenderer.send('overlay:passthrough',value),openSpotify:()=>ipcRenderer.send('overlay:open-spotify')},
  voice:{request:data=>ipcRenderer.invoke('voice:request',data)},
  social: {
    federatedActivity:active=>ipcRenderer.send('federation:activity',active),
    status: () => ipcRenderer.invoke('social:status'), accounts: () => ipcRenderer.invoke('social:accounts'), login: (userId) => ipcRenderer.invoke('social:login', userId), cancelDiscord:()=>ipcRenderer.invoke('social:cancel-discord'), loginDiscord: () => ipcRenderer.invoke('social:login-discord'), logout: () => ipcRenderer.invoke('social:logout'),
    request: (method, route, body) => ipcRenderer.invoke('social:request', method, route, body), upload: (conversationId, replyTo) => ipcRenderer.invoke('social:upload', conversationId, replyTo), download: (conversationId,key) => ipcRenderer.invoke('social:download',conversationId,key), uploadServer:(serverId,channelId,threadId)=>ipcRenderer.invoke('social:upload-server',serverId,channelId,threadId),downloadServer:(serverId,channelId,key)=>ipcRenderer.invoke('social:download-server',serverId,channelId,key),uploadServerAsset:(serverId,kind)=>ipcRenderer.invoke('social:upload-server-asset',serverId,kind),getServerAsset:(serverId,key)=>ipcRenderer.invoke('social:get-server-asset',serverId,key),
    connect: () => ipcRenderer.invoke('social:connect'), disconnect: () => ipcRenderer.invoke('social:disconnect'), socketEvent: (event,data) => ipcRenderer.invoke('social:socket-event',event,data),
    onEvent: (callback) => { const listener = (_event: Electron.IpcRendererEvent, value: import('../../../../packages/shared/src/index').SocialEvent) => callback(value); ipcRenderer.on('social:event', listener); return () => ipcRenderer.removeListener('social:event', listener); },
  },
  window: { minimize: () => ipcRenderer.send('window:minimize'), toggleMaximize: () => ipcRenderer.send('window:maximize'), close: () => ipcRenderer.send('window:close') },
  updates: { onStatus: callback => { const listener=(_event:Electron.IpcRendererEvent,status:import('../../../../packages/shared/src/index').UpdateStatus)=>callback(status);ipcRenderer.on('updates:status',listener);return()=>ipcRenderer.removeListener('updates:status',listener); },check:()=>ipcRenderer.send('updates:check'),install:()=>ipcRenderer.send('updates:install') },
};
contextBridge.exposeInMainWorld('nebula', api);
