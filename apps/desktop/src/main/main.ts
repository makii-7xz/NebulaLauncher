import { artwork, steamPath, discover, type Installation } from './discovery';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, desktopCapturer, globalShortcut, Menu, nativeImage, net, protocol, screen, shell, utilityProcess, safeStorage } from 'electron';
import { autoUpdater } from 'electron-updater';
import initSqlJs, { type Database as SqlDatabase } from 'sql.js';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import type { Game, Profile, RuntimePrefs, Settings } from '../../../../packages/shared/src/index';
import { ProfileService } from './profile-service';
import { AIConversationService } from './ai-conversation-service';
import { PersonalAIProvider } from './personal-ai-provider';
import { SocialService, setLocalServiceAvailable } from './social-service';
import { MonitorService } from './monitor-service';
import { CaptureService } from './capture-service';
import { updateMustWait } from './update-policy';
import { verifyDownloadedUpdate } from './update-verification';
import {sendWindowEvent} from './window-events';
import { openDatabaseFile, writeDatabaseFile, migrateDatabase } from '../../../../packages/shared/src/database-file';

protocol.registerSchemesAsPrivileged([{scheme:'nebula-media',privileges:{standard:true,secure:true}}]);
const here = __dirname;
const instance=process.argv.find(a=>a.startsWith('--nebula-instance='))?.slice('--nebula-instance='.length);
if(instance&&/^[a-z0-9_-]{1,32}$/i.test(instance))app.setPath('userData',path.join(app.getPath('appData'),`Nebula Launcher ${instance}`));
const hasSingleInstanceLock=app.isPackaged?app.requestSingleInstanceLock():true;
if(!hasSingleInstanceLock)app.quit();
let win: BrowserWindow;
let db: SqlDatabase;
let databasePath = '';
let profileService: ProfileService;
let aiService: AIConversationService;
let personalAI: PersonalAIProvider;
let socialService: SocialService;
let currentGame: string | null = null;
let currentGameSince=0;
let overlayWin:BrowserWindow|undefined;
let monitorService:MonitorService;
let captureService:CaptureService;
declare const __NEBULA_API_URL__:string;
declare const __NEBULA_LOCAL_DISCORD_ID__:string;
let localSocial:Electron.UtilityProcess|undefined;
function federationVault(){
  if(!safeStorage.isEncryptionAvailable())return undefined;
  const file=path.join(app.getPath('userData'),'federation-vault.bin');
  try{
    if(existsSync(file))return safeStorage.decryptString(readFileSync(file));
    const key=randomBytes(32).toString('base64');
    writeFileSync(file,safeStorage.encryptString(key),{flag:'wx',mode:0o600});return key;
  }catch{return undefined;}
}
async function startLocalSocial(){
  if(!app.isPackaged||__NEBULA_API_URL__)return;
  setLocalServiceAvailable(false);
  try{
    const child=localSocial=utilityProcess.fork(path.join(here,'../services/local-service.cjs'),[
      app.getPath('userData'),__NEBULA_LOCAL_DISCORD_ID__,path.join(process.resourcesPath,'app.asar.unpacked/node_modules/sql.js/dist/sql-wasm.wasm')
    ],{serviceName:'Nebula Social Local',stdio:'pipe',env:{...process.env,NEBULA_FEDERATION_KEY:federationVault()??''}});
    child.stdout?.resume();child.stderr?.resume();
    await new Promise<void>((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Tempo esgotado ao iniciar o serviço social local.')),20000);
      child.on('message',(message:{type?:string})=>{if(message.type==='ready'){clearTimeout(timeout);setLocalServiceAvailable(true);resolve();}else if(message.type==='failed'){clearTimeout(timeout);reject(Error('Falha ao iniciar o serviço social local.'));}});
      child.once('exit',()=>{clearTimeout(timeout);setLocalServiceAvailable(false);reject(Error('Serviço social local encerrado.'));});
    });
  }catch(error){localSocial?.kill();localSocial=undefined;logFailure('local-social-start',error);}
}
let updateDownloaded=false;
let lastUpdateCheck=0;
let downloadedVersion:string|undefined;
let installTimer:NodeJS.Timeout|undefined;
let idleSince=0;
let installing=false;
let updateCheck:Promise<void>|undefined;
const activeVoice=new Set<string>();
let federatedCallActive=false;
const appIcon=()=>app.isPackaged?path.join(here,'../renderer/brand/nebula.png'):path.join(process.cwd(),'apps/desktop/public/brand/nebula.png');
function logFailure(code:string,error:unknown){
  const kind=error instanceof Error?error.name:'UnknownError';
  console.error(JSON.stringify({component:'nebula',code,kind,at:new Date().toISOString()}));
}
const runtimeDefaults:RuntimePrefs={refreshMs:2000,overlayHotkey:'Shift+Tab',overlayMode:'complete',overlayOpacity:92,overlayPosition:'top-right',cpuAlert:90,memoryAlert:90};
const validId = (id: unknown): id is number => Number.isInteger(id) && Number(id) > 0;

function persistDatabase() {
  if (!db || !databasePath) return;
  const bytes = db.export();
  db.run('PRAGMA foreign_keys=ON');
  writeDatabaseFile(databasePath, bytes);
}
function prepare(sql: string) {
  return {
    all: (...args: unknown[]) => { const statement = db.prepare(sql); statement.bind(args as (string | number | null | Uint8Array)[]); const rows: Record<string, unknown>[] = []; while (statement.step()) rows.push(statement.getAsObject()); statement.free(); return rows; },
    get: (...args: unknown[]) => { const statement = db.prepare(sql); statement.bind(args as (string | number | null | Uint8Array)[]); const value = statement.step() ? statement.getAsObject() : undefined; statement.free(); return value; },
    run: (...args: unknown[]) => { db.run(sql, args as (string | number | null | Uint8Array)[]); persistDatabase(); const row = db.exec('SELECT last_insert_rowid() AS id')[0]?.values[0]?.[0]; return { lastInsertRowid: Number(row ?? 0) }; },
  };
}
async function initializeDatabase() {
  mkdirSync(app.getPath("userData"),{recursive:true});
  databasePath = path.join(app.getPath('userData'), 'nebula.sqlite');
  const SQL = await initSqlJs({ locateFile: () => app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked/node_modules/sql.js/dist/sql-wasm.wasm') : path.join(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm') });
  db = openDatabaseFile(SQL, databasePath);
  db.exec(`CREATE TABLE IF NOT EXISTS ignored_games(source TEXT PRIMARY KEY); CREATE TABLE IF NOT EXISTS games (id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT NOT NULL,executable_path TEXT NOT NULL,arguments TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT 'Sem categoria',favorite INTEGER NOT NULL DEFAULT 0,cover TEXT,description TEXT NOT NULL DEFAULT '',playtime_seconds INTEGER NOT NULL DEFAULT 0,last_played_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY CHECK(id=1),username TEXT NOT NULL,biography TEXT NOT NULL,avatar TEXT NOT NULL,status TEXT NOT NULL);
    INSERT OR IGNORE INTO profile VALUES (1,'Jogador Nebula','Explorando novos universos.','N','Disponível');
    CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1),accent TEXT NOT NULL,compact_library INTEGER NOT NULL,notifications INTEGER NOT NULL,minimize_to_tray INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS captures(id TEXT PRIMARY KEY,kind TEXT NOT NULL,title TEXT NOT NULL,path TEXT NOT NULL,game TEXT,created_at TEXT NOT NULL,favorite INTEGER NOT NULL DEFAULT 0,mime TEXT NOT NULL,size INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS runtime_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    INSERT OR IGNORE INTO settings VALUES (1,'#A855F7',0,1,0);`);
  migrateDatabase(db, 'desktop', [database => {
    database.run('CREATE INDEX IF NOT EXISTS captures_created_at ON captures(created_at)');
  }]);
  persistDatabase();
  profileService = new ProfileService(db, persistDatabase, path.join(app.getPath('userData'), 'profile-media'));
  profileService.initialize();
  personalAI=new PersonalAIProvider(app.getPath('userData'));
  aiService=new AIConversationService(db,persistDatabase,personalAI.transport({
    status:()=>socialService.request('GET','/api/ai/status'),
    respond:async({messages,section,signal})=>{
      const result=await socialService.request<{content:string}>('POST','/api/ai/respond',{messages,section,consent:true},signal);
      return result.content;
    }
  }));
  aiService.initialize();
  persistDatabase();
}

const assets=new Map<string,string>();
let installs=new Map<string,Installation>();
const extraArt=new Map<string,{cover?:string;hero?:string;icon?:string}>();
const icons=new Map<string,string>();
function localArt(file?:string){
  if(!file)return undefined;
  if(file.toLowerCase().endsWith('.exe'))return icons.get(file);
  const key=Buffer.from(file).toString('base64url');
  assets.set(key,file);
  return 'nebula-media://game/'+key;
}
function serveMedia(){
  protocol.handle('nebula-media',req=>{
    const url=new URL(req.url),key=url.pathname.slice(1);
    const file=url.host==='game'?assets.get(key):url.host==='profile'&&/^(avatar|banner|widget)-[a-f0-9-]{36}\.(gif|jpg|webp|png)$/i.test(key)?path.join(app.getPath('userData'),'profile-media',key):url.host==='capture'?captureService.pathFor(key):null;
    if(!file||!existsSync(file))return new Response(null,{status:404});
    return net.fetch(pathToFileURL(file).href);
  });
}
function installation(file:string){
  return [...installs.values()].find(i=>i.launch===file||file.toLowerCase().startsWith(path.resolve(i.folder).toLowerCase()+path.sep));
}
async function refreshGames(){
  const next=await discover();
  const existing=allGames();
  const cache=path.join(await steamPath(),'appcache','librarycache');
  for(const g of existing){
    if(/(^|[\\/])RocketLeague\.exe$/i.test(g.executablePath))extraArt.set(g.executablePath,await artwork(path.join(cache,'252950')));
  }
  const hidden=new Set(prepare('SELECT source FROM ignored_games').all().map(r=>r.source));
  installs=next;
  for(const item of next.values()){
    if(hidden.has(item.key)||existing.some(g=>installation(g.executablePath)?.key===item.key))continue;
    db.run('INSERT INTO games(title,executable_path,category) VALUES(?,?,?)',[item.title,item.launch,item.key.startsWith('steam:')?'Steam':'Epic Games']);
  }
  persistDatabase();
  const files=allGames().map(g=>installation(g.executablePath)?.icon||g.executablePath);
  for(const file of files)if(file.toLowerCase().endsWith('.exe')&&!icons.has(file)&&existsSync(file)){
    try{icons.set(file,(await app.getFileIcon(file,{size:'large'})).toDataURL());}catch{}
  }
  return allGames();
}
let scanning:ReturnType<typeof refreshGames>|undefined;
function scanGames(){return scanning??=refreshGames().finally(()=>{scanning=undefined;});}
const mapGame = (g: Record<string, unknown>): Game => {
  const file=String(g.executable_path),item=installation(file);
  const art=item||extraArt.get(file);
  const custom=typeof g.cover==='string'&&profileService.isOwnedMedia(g.cover)&&existsSync(g.cover)?'nebula-media://profile/'+path.basename(g.cover):null;
  return { source:item?.key,installed:item&&item.launch===file?existsSync(item.folder):existsSync(file),icon:localArt(art?.icon||file),hero:localArt(art?.hero), id: Number(g.id), title: String(g.title), executablePath: String(g.executable_path), arguments: String(g.arguments), category: String(g.category), favorite: Boolean(g.favorite), cover: custom||localArt(art?.cover)||null, description: String(g.description), playtimeSeconds: Number(g.playtime_seconds), lastPlayedAt: g.last_played_at ? String(g.last_played_at) : null, createdAt: String(g.created_at) }; };
const allGames = () => (prepare('SELECT * FROM games ORDER BY favorite DESC, title COLLATE NOCASE').all() as Record<string, unknown>[]).map(mapGame);

const tracking=new Set<number>();
function trackSteam(id:number,appId:string,title:string){
  if(tracking.has(id))return;
  tracking.add(id);
  const requested=Date.now();
  let started=0;
  function poll(){
    execFile(path.join(process.env.SystemRoot||'C:\\Windows','System32','reg.exe'),['query','HKCU\\Software\\Valve\\Steam\\Apps\\'+appId,'/v','Running'],{windowsHide:true,timeout:3000},(err,out)=>{
      if(!err&&/REG_DWORD\s+0x1\b/i.test(out)){
        if(!started){started=Date.now();currentGame=title;currentGameSince=started;void socialService.setActivity(title);}
      }else if(started||Date.now()-requested>120000){
        if(started){
          prepare('UPDATE games SET playtime_seconds=playtime_seconds+? WHERE id=?').run(Math.floor((Date.now()-started)/1000),id);
          if(currentGame===title){currentGame=null;currentGameSince=0;void socialService.setActivity(null);}
        }
        tracking.delete(id);
        return;
      }
      setTimeout(poll,5000).unref();
    });
  }
  poll();
}
function registerIpc() {
  ipcMain.on('federation:activity',(event,active)=>{if(event.sender===win?.webContents&&event.senderFrame===win.webContents.mainFrame&&typeof active==='boolean')federatedCallActive=active;});
  ipcMain.on('updates:check',event=>{if(event.sender!==win?.webContents||event.senderFrame!==win.webContents.mainFrame)return;void checkUpdates(true);});
  ipcMain.on('updates:install',event=>{
    if(event.sender!==win?.webContents||event.senderFrame!==win.webContents.mainFrame||!updateDownloaded)return;
    installUpdateWhenIdle(true);
  });
  const validCaptureSender=(sender:Electron.WebContents)=>sender===win.webContents||sender===overlayWin?.webContents;
  ipcMain.handle('ai:request',async(event,operation:unknown,args:unknown)=>{
    if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||typeof operation!=='string'||!Array.isArray(args)||args.length>4)throw Error('Solicitação inválida.');
    const owner=socialService.currentIdentityId()??profileService.load().userId;
    switch(operation){
      case 'preferences':return aiService.preferences(owner);
      case 'savePreferences':return aiService.savePreferences(owner,args[0]);
      case 'integration':return aiService.integration(owner);
      case 'configurePersonalKey':personalAI.configure(owner,args[0]);return aiService.integration(owner);
      case 'conversations':return aiService.conversations(owner,args[0]);
      case 'create':return aiService.create(owner);
      case 'rename':return aiService.rename(owner,args[0],args[1]);
      case 'delete':return aiService.delete(owner,args[0]);
      case 'clear':return aiService.clear(owner);
      case 'messages':return aiService.messages(owner,args[0],args[1]);
      case 'send':return aiService.send(owner,args[0],args[1],args[2],args[3]);
      case 'cancel':return aiService.cancel(owner,args[0]);
      default:throw Error('Operação inválida.');
    }
  });
  ipcMain.handle('monitor:snapshot',async(event)=>{if(!validCaptureSender(event.sender))throw Error('Origem inválida.');return monitorService.snapshot();});
  ipcMain.on('runtime:open-overlay',event=>{if(event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame&&!overlayWin)toggleOverlay();});
  ipcMain.handle('runtime:get',event=>{if(!validCaptureSender(event.sender))throw Error('Origem inválida.');
    const rows=prepare('SELECT key,value FROM runtime_settings').all();const values=Object.fromEntries(rows.map(r=>[String(r.key),String(r.value)]));
    return {refreshMs:Math.max(1000,Math.min(10000,Number(values.refreshMs)||runtimeDefaults.refreshMs)),overlayHotkey:values.overlayHotkey||runtimeDefaults.overlayHotkey,overlayMode:values.overlayMode||runtimeDefaults.overlayMode,overlayOpacity:Math.max(35,Math.min(100,Number(values.overlayOpacity)||runtimeDefaults.overlayOpacity)),overlayPosition:['top-left','top-right','bottom-left','bottom-right'].includes(values.overlayPosition||'')?(values.overlayPosition as RuntimePrefs['overlayPosition']):runtimeDefaults.overlayPosition,cpuAlert:Math.max(50,Math.min(100,Number(values.cpuAlert)||90)),memoryAlert:Math.max(50,Math.min(100,Number(values.memoryAlert)||90))};
  });
  ipcMain.handle('runtime:save',(event,value)=>{
    if(!validCaptureSender(event.sender))throw Error('Origem inválida.');
    if(!value||typeof value!=='object')throw Error('Preferências inválidas.');const p=value as RuntimePrefs;
    if(!Number.isInteger(p.refreshMs)||p.refreshMs<1000||p.refreshMs>10000||!['Shift+Tab','Alt+Shift+O','Ctrl+Shift+O','Ctrl+Alt+O'].includes(p.overlayHotkey)||!['minimal','performance','social','complete'].includes(p.overlayMode)||!Number.isInteger(p.overlayOpacity)||p.overlayOpacity<35||p.overlayOpacity>100||!['top-left','top-right','bottom-left','bottom-right'].includes(p.overlayPosition)||!Number.isInteger(p.cpuAlert)||p.cpuAlert<50||p.cpuAlert>100||!Number.isInteger(p.memoryAlert)||p.memoryAlert<50||p.memoryAlert>100)throw Error('Revise as preferências de desempenho.');
    for(const [key,val] of Object.entries(p))prepare('INSERT OR REPLACE INTO runtime_settings VALUES(?,?)').run(key,String(val));
    globalShortcut.unregisterAll();if(!globalShortcut.register(p.overlayHotkey,toggleOverlay))throw Error('Este atalho global já está em uso.');
    if(overlayWin)positionOverlay();
    return p;
  });
  ipcMain.on('overlay:close',event=>{if(event.sender===overlayWin?.webContents)overlayWin.close();});
  ipcMain.on('overlay:passthrough', (event,value)=>{if(event.sender===overlayWin?.webContents&&typeof value==='boolean')overlayWin.setIgnoreMouseEvents(value,{forward:true});});
  ipcMain.on('overlay:open-spotify',event=>{if(event.sender===overlayWin?.webContents)void shell.openExternal('https://open.spotify.com');});
  ipcMain.handle('games:session',event=>{if(!validCaptureSender(event.sender))throw Error('Origem inválida.');return {title:currentGame,since:currentGameSince};});
  ipcMain.handle('capture:list',event=>{if(event.sender!==win.webContents&&event.sender!==overlayWin?.webContents)throw Error('Origem inválida.');return captureService.list();});
  ipcMain.handle('capture:save-image',async(event,data)=>{if(!validCaptureSender(event.sender)||typeof data!=='string'||data.length>44*1024*1024)throw Error('Captura inválida.');return captureService.saveImage(data);});
  ipcMain.handle('capture:rename',(event,id,title)=>{if(!validCaptureSender(event.sender)||typeof id!=='string'||typeof title!=='string')throw Error('Pedido inválido.');return captureService.rename(id,title);});
  ipcMain.handle('capture:favorite',(event,id,value)=>{if(!validCaptureSender(event.sender)||typeof id!=='string'||typeof value!=='boolean')throw Error('Favorito inválido.');captureService.favorite(id,value);});
  ipcMain.handle('capture:delete',(event,id)=>{if(!validCaptureSender(event.sender)||typeof id!=='string')throw Error('Pedido inválido.');return captureService.delete(id);});
  ipcMain.handle('capture:open',(event,id)=>{if(!validCaptureSender(event.sender)||typeof id!=='string')throw Error('Pedido inválido.');const file=captureService.pathFor(id);if(!file)throw Error('Captura não encontrada.');return shell.openPath(file);});
  ipcMain.handle('capture:copy-image',async(event,id)=>{if(!validCaptureSender(event.sender)||typeof id!=='string')throw Error('Pedido inválido.');const item=captureService.list().find(x=>x.id===id),file=captureService.pathFor(id);if(item?.kind!=='image'||!file)throw Error('Imagem não encontrada.');const image=nativeImage.createFromPath(file);if(image.isEmpty())throw Error('Imagem inválida.');await clipboard.write([new ClipboardItem({'image/png':new Blob([new Uint8Array(image.toPNG())],{type:'image/png'})})]);});
  ipcMain.handle('capture:folder',event=>{if(!validCaptureSender(event.sender))throw Error('Origem inválida.');return shell.openPath(path.join(app.getPath('userData'),'Nebula Captures'));});
  ipcMain.handle('capture:record:begin',event=>{if(!validCaptureSender(event.sender))throw Error('Origem inválida.');return captureService.begin();});
  ipcMain.handle('capture:record:append',(event,id,data)=>{if(!validCaptureSender(event.sender))throw Error('Origem inválida.');return captureService.append(String(id),String(data));});
  ipcMain.handle('capture:record:finish',(event,id,commit)=>{if(!validCaptureSender(event.sender)||typeof commit!=='boolean')throw Error('Gravação inválida.');return captureService.finish(String(id),commit);});
  ipcMain.handle('voice:request',async(event,d)=>{
    if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||!d||typeof d!=='object'||typeof d.id!=='string'||!/^[a-f0-9]{24}$/.test(d.id)||!['join','resume','decline','leave','mute','kick','invite','transport','connect','publish','stop','consume','play','unwatch','roster'].includes(d.op)||JSON.stringify(d).length>64000)throw Error('Solicitação de voz inválida.');
    const result=await socialService.voice(d);
    if(d.op==='join'||d.op==='resume')activeVoice.add(d.id);
    if(d.op==='leave'||d.op==='decline')activeVoice.delete(d.id);
    return result;
  });
  ipcMain.handle('social:status', () => socialService.status());
  ipcMain.handle('social:accounts', () => socialService.accounts());
  ipcMain.handle('social:login', (_e, userId: unknown) => { if (typeof userId !== 'string') throw new Error('Conta inválida.'); return socialService.login(userId); });
  ipcMain.handle('social:login-discord', async () => {const result=await socialService.loginDiscord();win.webContents.send('social:event',{event:'auth:changed',data:{}});return result;});
  ipcMain.handle('social:cancel-discord', () => socialService.cancelDiscord());
  ipcMain.handle('social:logout', async () => {
    await socialService.logout();
    win.webContents.send('social:event',{event:'auth:logout',data:{}});
  });
  ipcMain.handle('social:request', (_e, method: unknown, route: unknown, body: unknown) => { if (typeof method !== 'string' || typeof route !== 'string' || route.length > 300) throw new Error('Pedido social inválido.'); return socialService.request(method, route, body); });
  ipcMain.handle('social:upload', (_e, conversationId: unknown, replyTo: unknown) => { if (typeof conversationId !== 'string' || conversationId.length > 80) throw new Error('Conversa inválida.'); return socialService.upload(conversationId, typeof replyTo === 'string' ? replyTo : null); });
  ipcMain.handle('social:download', (_e, conversationId: unknown, key: unknown) => { if (typeof conversationId !== 'string' || conversationId.length > 80 || typeof key !== 'string' || key.length > 40) throw new Error('Anexo inválido.'); return socialService.download(conversationId,key); });
  ipcMain.handle('social:upload-server', (_e, serverId: unknown, channelId: unknown, threadId: unknown) => { if (typeof serverId !== 'string' || typeof channelId !== 'string') throw new Error('Canal inválido.'); return socialService.uploadServer(serverId,channelId,typeof threadId==='string'?threadId:null); });
  ipcMain.handle('social:download-server', (_e, serverId: unknown, channelId: unknown, key: unknown) => { if (typeof serverId !== 'string' || typeof channelId !== 'string' || typeof key !== 'string') throw new Error('Anexo inválido.'); return socialService.downloadServer(serverId,channelId,key); });
  ipcMain.handle('social:upload-server-asset', (_e, serverId: unknown, kind: unknown) => { if (typeof serverId !== 'string' || (kind !== 'icon' && kind !== 'banner')) throw new Error('Imagem inválida.'); return socialService.uploadServerAsset(serverId,kind); });
  ipcMain.handle('social:get-server-asset', (_e, serverId: unknown, key: unknown) => { if (typeof serverId !== 'string' || typeof key !== 'string') throw new Error('Imagem inválida.'); return socialService.getServerAsset(serverId,key); });
  ipcMain.handle('social:connect', () => socialService.connect());
  ipcMain.handle('social:disconnect', () => socialService.disconnect());
  ipcMain.handle('social:socket-event', (_e, event: unknown, data: unknown) => { if (event !== 'typing' && event !== 'conversation:join' && event !== 'server:channel:join' && event !== 'server:channel:typing') throw new Error('Evento social inválido.'); if (!data || typeof data !== 'object') throw new Error('Dados sociais inválidos.'); return socialService.socketEvent(event, data); });
  ipcMain.handle('games:scan',scanGames);
  ipcMain.handle('games:list', () => allGames());
  ipcMain.handle('games:cover',async(_e,id:unknown)=>{
    if(!validId(id)||!prepare('SELECT id FROM games WHERE id=?').get(id))throw Error('Jogo inválido.');
    const pick=await dialog.showOpenDialog(win,{title:'Escolher capa',properties:['openFile'],filters:[{name:'Imagens',extensions:['png','jpeg','jpg','gif','webp']}]});
    if(!pick.canceled&&pick.filePaths[0]){
      const image=profileService.storeMedia('widget',pick.filePaths[0],15*1024*1024);
      if(image)prepare('UPDATE games SET cover=? WHERE id=?').run(image.path,id);
    }
    return allGames();
  });
  ipcMain.handle('games:add', async () => {
    const result = await dialog.showOpenDialog(win, { title: 'Adicionar jogo à biblioteca', properties: ['openFile'], filters: [{ name: 'Executável do Windows', extensions: ['exe'] }] });
    if (result.canceled || !result.filePaths[0]) return null;
    const executablePath = result.filePaths[0];
    if (path.extname(executablePath).toLowerCase() !== '.exe') throw new Error('Selecione um arquivo executável .exe.');
    const item=installation(executablePath);
    const existing=allGames().find(g=>g.executablePath.toLowerCase()===executablePath.toLowerCase()||item&&g.source===item.key);
    if(existing)return existing;
    if(item)db.run('DELETE FROM ignored_games WHERE source=?',[item.key]);
    try{icons.set(executablePath,(await app.getFileIcon(executablePath,{size:'large'})).toDataURL());}catch{}
    const title = path.basename(executablePath, path.extname(executablePath));
    const info = prepare('INSERT INTO games (title,executable_path) VALUES (?,?)').run(title, executablePath);
    const inserted = prepare('SELECT * FROM games WHERE id=?').get(info.lastInsertRowid) as Record<string, unknown> | undefined; return inserted ? mapGame(inserted) : null;
  });
  ipcMain.handle('games:update', (_e, id: unknown, patch: unknown) => {
    if (!validId(id) || !patch || typeof patch !== 'object') throw new Error('Dados inválidos.');
    const allowed = ['title','arguments','category','favorite','description'] as const;
    const values = patch as Record<string, unknown>;
    const sets: string[] = []; const args: unknown[] = [];
    for (const key of allowed) if (key in values) { const v = values[key]; if (key === 'favorite' ? typeof v !== 'boolean' : typeof v !== 'string' || v.length > (key === 'description' ? 2000 : 500)) throw new Error('Campo inválido.'); sets.push(`${key === 'favorite' ? 'favorite' : key}=?`); args.push(key === 'favorite' ? Number(v) : v); }
    if (sets.length) prepare(`UPDATE games SET ${sets.join(',')} WHERE id=?`).run(...args, id);
    return allGames();
  });
  ipcMain.handle('games:remove', (_e, id: unknown) => { if (!validId(id)) throw new Error('Jogo inválido.'); const source=allGames().find(g=>g.id===id)?.source;
    if(source)db.run('INSERT OR IGNORE INTO ignored_games VALUES(?)',[source]);
    prepare('DELETE FROM games WHERE id=?').run(id); return allGames(); });
  ipcMain.handle('games:launch', async (_e, id: unknown) => {
    if (!validId(id)) return { ok: false, error: 'Jogo inválido.' };
    const game = prepare('SELECT * FROM games WHERE id=?').get(id) as Record<string, unknown> | undefined;
    if (!game) return { ok: false, error: 'Este jogo não está na biblioteca.' };
    const executable = String(game.executable_path);
    const item=installation(executable);
    if(item&&item.launch===executable&&existsSync(item.folder)){
      try{
        await shell.openExternal(item.launch);
        if(!win.isDestroyed())win.minimize();
        prepare('UPDATE games SET last_played_at=? WHERE id=?').run(new Date().toISOString(),id);
        if(item.key.startsWith('steam:'))trackSteam(id,item.key.slice(6),item.title);
        return {ok:true};
      }catch{return {ok:false,error:'Não foi possível abrir o cliente do jogo.'};}
    }
    if (!existsSync(executable)) return { ok: false, error: 'Executável não encontrado. Edite ou remova esta entrada da biblioteca.' };
    if (path.extname(executable).toLowerCase() !== '.exe') return { ok: false, error: 'O caminho configurado não é um executável do Windows.' };
    try {
      const args = String(game.arguments).trim() ? String(game.arguments).match(/(?:[^\s"]+|"[^"]*")+/g)?.map(s => s.replace(/^"|"$/g, '')) ?? [] : [];
      const child = spawn(executable, args, { cwd: path.dirname(executable), windowsHide: false, stdio: 'ignore' });
      return await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        const started = Date.now(); const stamp = new Date().toISOString(); let launched = false;
        child.once('spawn', () => { launched = true; currentGame = String(game.title); currentGameSince=started;void socialService.setActivity(currentGame); prepare('UPDATE games SET last_played_at=? WHERE id=?').run(stamp, id);if(!win.isDestroyed())win.minimize(); resolve({ ok: true }); });
        child.once('error', (error) => resolve({ ok: false, error: `O Windows não conseguiu iniciar este jogo: ${error.message}` }));
        child.once('close', () => { if (launched) { prepare('UPDATE games SET playtime_seconds=playtime_seconds+? WHERE id=?').run(Math.max(0, Math.floor((Date.now() - started) / 1000)), id); if (currentGame === String(game.title)) { currentGame = null;currentGameSince=0; void socialService.setActivity(null); } } });
      });
    } catch (error) { return { ok: false, error: error instanceof Error ? error.message : 'Não foi possível iniciar o jogo.' }; }
  });
  ipcMain.handle('profile:get', () => profileService.load(currentGame));
  ipcMain.handle('profile:save', (_e, value: unknown) => profileService.save(value as import('../../../../packages/shared/src/index').ProfileDocument));
  ipcMain.handle('profile:upload', async (event, kind: unknown) => {
    if (event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||kind !== 'avatar' && kind !== 'banner' && kind !== 'widget' && kind!=='profile-background') throw new Error('Tipo de imagem inválido.');
    const result = await dialog.showOpenDialog(win, { title: kind === 'avatar' ? 'Escolher avatar' : kind==='widget'?'Imagem da vitrine':kind==='profile-background'?'Fundo do perfil':'Escolher banner', properties: ['openFile'], filters: [{ name: 'Imagens PNG, JPG, WEBP ou GIF', extensions: ['png','jpg','jpeg','webp','gif'] }] });
    if (result.canceled || !result.filePaths[0]) return null;
    return profileService.storeMedia(kind, result.filePaths[0], kind === 'avatar' ? 5 * 1024 * 1024 : 15 * 1024 * 1024);
  });
  ipcMain.handle('profile:save-processed-widget',(event,dataUrl:unknown)=>{if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame)throw new Error('Origem de imagem inválida.');return profileService.storeProcessedWidget(dataUrl);});
  ipcMain.handle('profile:remove-media', (_e, value: unknown) => {
    if (value !== 'avatar' && value !== 'banner') throw new Error('Tipo de imagem inválido.');
    const p = profileService.load(currentGame); return profileService.save({ ...p, [value === 'avatar' ? 'avatarPath' : 'bannerPath']: null });
  });
  ipcMain.handle('settings:get', () => { const s = prepare('SELECT * FROM settings WHERE id=1').get() as Record<string, unknown>; return { accent: s.accent, compactLibrary: Boolean(s.compact_library), notifications: Boolean(s.notifications) }; });
  ipcMain.handle('settings:save', (_e, value: unknown) => {
    if (!value || typeof value !== 'object') throw new Error('Preferências inválidas.'); const s = value as Settings;
    if (!/^#[0-9a-f]{6}$/i.test(s.accent) || ![s.compactLibrary,s.notifications].every(v => typeof v === 'boolean')) throw new Error('Revise as preferências.');
    prepare('UPDATE settings SET accent=?,compact_library=?,notifications=? WHERE id=1').run(s.accent,Number(s.compactLibrary),Number(s.notifications)); return s;
  });
}
function updateStatus(status:import('../../../../packages/shared/src/index').UpdateStatus){sendWindowEvent(win,'updates:status',status);}
function installUpdateWhenIdle(now=false){
  if(!updateDownloaded||installing)return;
  const busy=updateMustWait({game:!!currentGame||tracking.size>0,recording:captureService.hasActiveRecording(),voice:activeVoice.size>0||federatedCallActive});
  if(busy){
    idleSince=0;
    updateStatus({state:'deferred',version:downloadedVersion,message:'Atualização pronta. A instalação aguardará o fim do jogo, da gravação ou da chamada.'});
    return;
  }
  if(!idleSince){idleSince=Date.now();updateStatus({state:'downloaded',version:downloadedVersion,message:'O Nebula reiniciará automaticamente em 30 segundos.'});}
  if(!now&&Date.now()-idleSince<30000)return;
  installing=true;
  if(installTimer){clearInterval(installTimer);installTimer=undefined;}
  updateStatus({state:'installing',version:downloadedVersion,message:'Instalando atualização e reiniciando o Nebula.'});
  try{autoUpdater.quitAndInstall(true,true);}catch(error){
    installing=false;logFailure('update-install',error);
    updateStatus({state:'error',message:'Não foi possível instalar a atualização. Tente novamente.'});
  }
}
async function checkUpdates(manual=false){
  if(!app.isPackaged){if(manual)updateStatus({state:'unconfigured',message:'Atualizações automáticas ficam disponíveis na versão instalada.'});return;}
  if(updateDownloaded){installUpdateWhenIdle();return;}
  if(updateCheck)return updateCheck;
  const now=Date.now();if(!manual&&now-lastUpdateCheck<4*60*60*1000)return;lastUpdateCheck=now;
  updateCheck=(async()=>{try{updateStatus({state:'checking'});await autoUpdater.checkForUpdates();}catch(error){logFailure('update-check',error);updateStatus({state:'error',message:'Não foi possível verificar atualizações. Confira sua conexão e tente novamente.'});}})();
  try{await updateCheck;}finally{updateCheck=undefined;}
}
function configureUpdates(){
  // Pin the official feed even if the generated app-update.yml is missing.
  // The downloaded installer must still pass our signed-manifest verification.
  if(app.isPackaged)autoUpdater.setFeedURL({provider:'github',owner:'makii-7xz',repo:'NebulaLauncher',releaseType:'release'});
  autoUpdater.autoDownload=true;autoUpdater.autoInstallOnAppQuit=false;autoUpdater.allowPrerelease=false;autoUpdater.disableWebInstaller=true;
  autoUpdater.on('checking-for-update',()=>updateStatus({state:'checking'}));
  autoUpdater.on('update-available',info=>updateStatus({state:'available',version:info.version}));
  autoUpdater.on('update-not-available',info=>updateStatus({state:'not-available',version:info.version}));
  autoUpdater.on('download-progress',progress=>updateStatus({state:'downloading',percent:Math.round(progress.percent)}));
  autoUpdater.on('update-downloaded',info=>{void (async()=>{
    try{
      await verifyDownloadedUpdate(info.version,info.downloadedFile);
      updateDownloaded=true;downloadedVersion=info.version;idleSince=0;installUpdateWhenIdle();
      if(!installTimer&&!installing)installTimer=setInterval(()=>installUpdateWhenIdle(),5000);
    }catch(error){logFailure('update-signature',error);updateStatus({state:'error',message:'A atualização não passou na verificação de assinatura. A instalação foi bloqueada.'});}
  })();});
  autoUpdater.on('error',error=>{logFailure('updater',error);updateStatus({state:'error',message:'A atualização falhou. Verifique a conexão e tente novamente.'});});
  setTimeout(()=>void checkUpdates(),10000);
  app.on('browser-window-focus',()=>void checkUpdates());
}
function createOverlay(){
  if(overlayWin&&!overlayWin.isDestroyed())return;
  overlayWin=new BrowserWindow({width:800,height:600,show:false,frame:false,transparent:true,hasShadow:false,resizable:false,skipTaskbar:true,alwaysOnTop:true,backgroundColor:'#00000000',webPreferences:{preload:path.join(here,'../preload/preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});positionOverlay();
  overlayWin.setAlwaysOnTop(true,'screen-saver');overlayWin.setIgnoreMouseEvents(false);
  if(!app.isPackaged)void overlayWin.loadURL('http://localhost:5173/?overlay=1');else void overlayWin.loadFile(path.join(here,'../renderer/index.html'),{query:{overlay:'1'}});
  const created=overlayWin;
  created.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  created.webContents.on('will-navigate',event=>event.preventDefault());
  created.once('ready-to-show',()=>{if(!created.isDestroyed()){created.show();created.focus();}});
  created.on('closed',()=>{if(overlayWin===created)overlayWin=undefined;});
}
function positionOverlay(){
  if(!overlayWin)return;const d=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds;overlayWin.setBounds(d);
}
function toggleOverlay(){
  if(!overlayWin||overlayWin.isDestroyed()){
    if(win&&!win.isDestroyed()&&win.isFocused())win.minimize();
    createOverlay();return;
  }
  overlayWin.close();
}
function createWindow() {
  win = new BrowserWindow({ width: 1440, height: 920, minWidth: 1040, minHeight: 700, backgroundColor: '#0A0A0F', frame: false, title: 'Nebula Launcher', icon:appIcon(), webPreferences: { preload: path.join(here, '../preload/preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.on('closed',()=>{overlayWin?.close();overlayWin=undefined;if(process.platform!=='darwin')app.quit();});
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.webContents.session.setDisplayMediaRequestHandler(async(req,done)=>{
    if((req.frame!==win.webContents.mainFrame&&req.frame!==overlayWin?.webContents.mainFrame)||req.frame!==req.frame?.top||!req.userGesture||!req.videoRequested)return done({});
    try{
        const items=await desktopCapturer.getSources({types:['screen','window'],thumbnailSize:{width:320,height:180},fetchWindowIcons:true});
      const owner=req.frame===overlayWin?.webContents.mainFrame?overlayWin:win;
      let selected=false;
      const menu=Menu.buildFromTemplate([
        {label:req.audioRequested?'Compartilhar com áudio do sistema':'Escolha o que compartilhar',enabled:false},
        ...items.map(src=>({label:(src.id.startsWith('screen:')?'Tela inteira · ':'Janela · ')+src.name.replaceAll('&','&&').slice(0,95),click:()=>{
          selected=true;done(req.audioRequested&&process.platform==='win32'?{video:src,audio:'loopback'}:{video:src});
        }})),{label:'Cancelar'}
      ]);
      menu.popup({window:owner,callback:()=>setTimeout(()=>{if(!selected)done({});},200)});
    }catch{done({});}
  });
  if (app.isPackaged) win.webContents.session.webRequest.onHeadersReceived((details, callback) => callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': ["default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' nebula-media: data: blob:; media-src 'self' nebula-media: blob:; connect-src 'self'"] } }));
  win.webContents.on('preload-error', (_event, preloadPath, error) => console.error('Nebula preload error', preloadPath, error));
  win.webContents.on('render-process-gone', (_event, details) => console.error('Nebula renderer exited', details));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (!app.isPackaged) void win.loadURL('http://localhost:5173'); else void win.loadFile(path.join(here, '../renderer/index.html'));
}
app.whenReady().then(async () => { await initializeDatabase(); monitorService=new MonitorService();captureService=new CaptureService(app.getPath('userData'),{all:(sql,...args)=>prepare(sql).all(...args),run:(sql,...args)=>prepare(sql).run(...args)},()=>currentGame);await captureService.initialize();await startLocalSocial();socialService=new SocialService(()=>win); serveMedia(); registerIpc(); createWindow();configureUpdates();const p=Object.fromEntries(prepare('SELECT key,value FROM runtime_settings').all().map(r=>[String(r.key),String(r.value)]));const key=p.overlayHotkey||runtimeDefaults.overlayHotkey;if(!globalShortcut.register(key,toggleOverlay))console.warn('Atalho global do overlay indisponível:',key); app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); }); }).catch(error=>{logFailure('startup',error);dialog.showErrorBox('Nebula Launcher','Nao foi possivel iniciar o aplicativo. Seus dados foram preservados. Consulte a documentacao de recuperacao.');app.quit();});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('will-quit',()=>{if(installTimer)clearInterval(installTimer);void socialService?.disconnect();globalShortcut.unregisterAll();localSocial?.kill();void captureService?.close();});
ipcMain.on('window:minimize', () => win?.minimize()); ipcMain.on('window:maximize', () => win && (win.isMaximized() ? win.unmaximize() : win.maximize())); ipcMain.on('window:close', () => win?.close());
