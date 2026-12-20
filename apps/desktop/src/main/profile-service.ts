import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const mediaUrl=(file:string)=>'nebula-media://profile/'+path.basename(file);
import type { Database } from 'sql.js';
import type { PlayerStatus, ProfileAssetResult, ProfileDocument, ProfileWidget, WidgetType } from '../../../../packages/shared/src/index';

const widgetCatalog: Array<{ type: WidgetType; title: string; size: ProfileWidget['size']; content: string }> = [
  { type: 'about', title: 'Sobre mim', size: 'medium', content: '' }, { type: 'favorites', title: 'Jogos favoritos', size: 'medium', content: '' },
  { type: 'stats', title: 'Estatísticas', size: 'medium', content: '' }, { type: 'total-time', title: 'Tempo jogado', size: 'small', content: '' },
  { type: 'achievements', title: 'Conquistas', size: 'small', content: '' }, { type: 'level', title: 'Nível e XP', size: 'small', content: '' },
  { type: 'status', title: 'Status atual', size: 'small', content: '' }, { type: 'recent', title: 'Jogado recentemente', size: 'medium', content: '' },
  { type: 'current', title: 'Jogando agora', size: 'small', content: '' }, { type: 'links', title: 'Links', size: 'small', content: '' },
  { type: 'custom', title: 'Cartão personalizado', size: 'medium', content: '' },
];
const color = (v: unknown, fallback: string) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
const bounded = (v: unknown, fallback: number, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
const validStatus = (s: unknown): s is PlayerStatus => ['online','away','busy','invisible'].includes(String(s));

export function defaultProfile(username = 'Jogador Nebula', biography = 'Explorando novos universos.', oldAvatar = 'N', oldStatus = 'online'): ProfileDocument {
  const userId = `nebula_${randomUUID()}`;
  const displayName = username;
  username = /^[\p{L}\p{N}_.-]{3,24}$/u.test(username) ? username : 'jogador-nebula';
  return {
    userId, username, displayName, biography: biography.slice(0, 500), avatarPath: null, bannerPath: null, avatarUrl: null, bannerUrl: null,
    avatarPosition: 50, bannerPosition: 50, createdAt: new Date().toISOString(), status: validStatus(oldStatus.toLowerCase()) ? oldStatus.toLowerCase() as PlayerStatus : 'online',
    appearance: { primary: '#8B5CF6', secondary: '#21152F', accent: '#C4A0FF', background: 'linear', angle: 115, intensity: 72, opacity: 88, avatarBorder: '#C4A0FF', avatarRadius: 23, avatarGlow: false, backgroundImagePath:null,backgroundImageUrl:null,backgroundImageOpacity:30 },
    widgets: widgetCatalog.map((w, order) => ({ id: `${w.type}-${order + 1}`, ...w, enabled: ['about','favorites','stats','total-time','status','recent','current'].includes(w.type) || w.type === 'custom', order, background: 'solid', backgroundColor: '#171320', opacity: 94, borderColor: '#3A2A4B', borderRadius: 10, effect: 'none',mediaOpacity:100,mediaKeyColor:'#FFFFFF',mediaKeyTolerance:22 })),
    privacy: { isPublic: true, showLibrary: true, showPlaytime: true, showAchievements: true, showStatus: true }, nowPlaying: null,
  };
}

export function detectImageFormat(bytes: Uint8Array): 'png' | 'jpg' | 'webp' | 'gif' | null {
  if (bytes.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i)=>bytes[i]===v)) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP') return 'webp';
  if (bytes.length >= 6 && ['GIF87a','GIF89a'].includes(String.fromCharCode(...bytes.slice(0,6)))) return 'gif';
  return null;
}

export function imageDimensions(bytes: Uint8Array, format: string): { width: number; height: number } {
  if (format === 'png' && bytes.length >= 24 && String.fromCharCode(...bytes.slice(12,16)) === 'IHDR') { const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); return { width: view.getUint32(16), height: view.getUint32(20) }; }
  if (format === 'gif' && bytes.length >= 10) { const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); return { width: view.getUint16(6, true), height: view.getUint16(8, true) }; }
  if (format === 'webp' && bytes.length >= 30 && String.fromCharCode(...bytes.slice(12,16)) === 'VP8X') return { width: 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16), height: 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16) };
  if (format === 'webp' && bytes.length >= 25 && String.fromCharCode(...bytes.slice(12,16)) === 'VP8L' && bytes[20]===0x2f) return { width:1+bytes[21]+((bytes[22]&0x3f)<<8), height:1+((bytes[22]>>6)&3)+(bytes[23]<<2)+((bytes[24]&0x0f)<<10) };
  if (format === 'webp' && bytes.length >= 30 && String.fromCharCode(...bytes.slice(12,16)) === 'VP8 ' && bytes[23]===0x9d && bytes[24]===0x01 && bytes[25]===0x2a) return { width:((bytes[26]|bytes[27]<<8)&0x3fff),height:((bytes[28]|bytes[29]<<8)&0x3fff) };
  if (format === 'jpg') {
    let offset=2; while(offset+9<bytes.length){ if(bytes[offset]!==0xff){offset++;continue;} const marker=bytes[offset+1]; const length=(bytes[offset+2]<<8)+bytes[offset+3]; if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) return {height:(bytes[offset+5]<<8)+bytes[offset+6],width:(bytes[offset+7]<<8)+bytes[offset+8]}; if(length<2)break; offset+=2+length; }
  }
  return { width: 0, height: 0 };
}
export function isCompleteImage(bytes: Uint8Array, format: string): boolean {
  if (format==='png') return bytes.length>=45 && String.fromCharCode(...bytes.slice(-8,-4))==='IEND' && [0xae,0x42,0x60,0x82].every((v,i)=>bytes[bytes.length-4+i]===v);
  if (format==='jpg') return bytes.length>=12 && bytes[bytes.length-2]===0xff && bytes[bytes.length-1]===0xd9;
  if (format==='gif') return bytes.length>=15 && bytes[bytes.length-1]===0x3b;
  if (format==='webp') return bytes.length>=25 && new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(4,true)+8<=bytes.length;
  return false;
}

export class ProfileService {
  constructor(private readonly db: Database, private readonly persist: () => void, private readonly mediaDirectory: string) { mkdirSync(mediaDirectory, { recursive: true }); }
  initialize() {
    this.db.exec(`CREATE TABLE IF NOT EXISTS profile_identity (user_id TEXT PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, display_name TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'online');
      CREATE TABLE IF NOT EXISTS profile_details (user_id TEXT PRIMARY KEY REFERENCES profile_identity(user_id) ON DELETE CASCADE, biography TEXT NOT NULL DEFAULT '', avatar_path TEXT, banner_path TEXT, avatar_position INTEGER NOT NULL DEFAULT 50, banner_position INTEGER NOT NULL DEFAULT 50);
      CREATE TABLE IF NOT EXISTS profile_appearance (user_id TEXT PRIMARY KEY REFERENCES profile_identity(user_id) ON DELETE CASCADE, config_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS profile_widgets (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES profile_identity(user_id) ON DELETE CASCADE, widget_type TEXT NOT NULL, enabled INTEGER NOT NULL, sort_order INTEGER NOT NULL, config_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS profile_privacy (user_id TEXT PRIMARY KEY REFERENCES profile_identity(user_id) ON DELETE CASCADE, config_json TEXT NOT NULL);`);
    const existing = this.getRow('SELECT user_id FROM profile_identity LIMIT 1');
    if (!existing) {
      const legacy = this.getRow('SELECT username,biography,avatar,status FROM profile WHERE id=1');
      const p = defaultProfile(String(legacy?.username ?? 'Jogador Nebula'), String(legacy?.biography ?? ''), String(legacy?.avatar ?? 'N'), String(legacy?.status ?? 'online'));
      this.save(p, true);
    }
    this.persist();
  }
  load(nowPlaying: string | null = null): ProfileDocument {
    const i = this.getRow('SELECT * FROM profile_identity LIMIT 1');
    if (!i) throw new Error('A identidade local não foi inicializada.');
    const d = this.getRow('SELECT * FROM profile_details WHERE user_id=?', String(i.user_id));
    const a = this.getRow('SELECT config_json FROM profile_appearance WHERE user_id=?', String(i.user_id));
    const privacy = this.getRow('SELECT config_json FROM profile_privacy WHERE user_id=?', String(i.user_id));
    const widgetRows = this.getRows('SELECT * FROM profile_widgets WHERE user_id=? ORDER BY sort_order', String(i.user_id));
    const appearance = this.parseJson(a?.config_json, defaultProfile().appearance);
    const backgroundImagePath=this.safeStoredPath(appearance.backgroundImagePath);
    const privacyConfig = this.parseJson(privacy?.config_json, defaultProfile().privacy);
    const widgets = widgetRows.map(row => {
      const saved=this.parseJson(row.config_json, {} as ProfileWidget);
      return { ...saved, id: String(row.id), type: String(row.widget_type) as WidgetType, enabled: Boolean(row.enabled), order: Number(row.sort_order), mediaOpacity:bounded(saved.mediaOpacity,100,0,100),mediaKeyColor:color(saved.mediaKeyColor,'#FFFFFF'),mediaKeyTolerance:bounded(saved.mediaKeyTolerance,22,0,100) };
    });
    for(const w of widgets){
      const file=this.safeStoredPath(w.mediaPath);
      w.mediaUrl=file?mediaUrl(file):undefined;
      w.mediaAnimated=Boolean(file&&path.extname(file).toLowerCase()==='.gif');
    }
    const avatarPath = this.safeStoredPath(d?.avatar_path); const bannerPath = this.safeStoredPath(d?.banner_path);
    return { userId: String(i.user_id), username: String(i.username), displayName: String(i.display_name), createdAt: String(i.created_at), status: validStatus(i.status) ? i.status : 'online', biography: String(d?.biography ?? ''), avatarPath, bannerPath, avatarUrl: avatarPath ? mediaUrl(avatarPath) : null, bannerUrl: bannerPath ? mediaUrl(bannerPath) : null, avatarPosition: Number(d?.avatar_position ?? 50), bannerPosition: Number(d?.banner_position ?? 50), appearance: { ...defaultProfile().appearance, ...appearance,backgroundImagePath,backgroundImageUrl:backgroundImagePath?mediaUrl(backgroundImagePath):null,backgroundImageOpacity:bounded(appearance.backgroundImageOpacity,30,0,100) }, widgets, privacy: { ...defaultProfile().privacy, ...privacyConfig }, nowPlaying };
  }
  save(value: ProfileDocument, initializing = false): ProfileDocument {
    this.validate(value);
    const old = this.getRow('SELECT user_id FROM profile_identity LIMIT 1');
    const userId = old ? String(old.user_id) : value.userId;
    const createdAt = old ? String(this.getRow('SELECT created_at FROM profile_identity WHERE user_id=?', userId)?.created_at) : value.createdAt;
    this.db.run('INSERT INTO profile_identity (user_id,username,display_name,created_at,status) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,display_name=excluded.display_name,status=excluded.status', [userId,value.username.trim(),value.displayName.trim(),createdAt,value.status]);
    this.db.run('INSERT INTO profile_details (user_id,biography,avatar_path,banner_path,avatar_position,banner_position) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET biography=excluded.biography,avatar_path=excluded.avatar_path,banner_path=excluded.banner_path,avatar_position=excluded.avatar_position,banner_position=excluded.banner_position', [userId,value.biography,value.avatarPath,value.bannerPath,value.avatarPosition,value.bannerPosition]);
    this.db.run('INSERT INTO profile_appearance (user_id,config_json) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET config_json=excluded.config_json', [userId,JSON.stringify(value.appearance)]);
    this.db.run('INSERT INTO profile_privacy (user_id,config_json) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET config_json=excluded.config_json', [userId,JSON.stringify(value.privacy)]);
    this.db.run('DELETE FROM profile_widgets WHERE user_id=?', [userId]);
    for (const widget of value.widgets) this.db.run('INSERT INTO profile_widgets (id,user_id,widget_type,enabled,sort_order,config_json) VALUES (?,?,?,?,?,?)', [widget.id,userId,widget.type,Number(widget.enabled),widget.order,JSON.stringify(widget)]);
    this.persist();
    return initializing ? value : this.load(value.nowPlaying);
  }
  storeMedia(kind: 'avatar' | 'banner' | 'widget' | 'profile-background', source: string, maxBytes: number): ProfileAssetResult {
    const bytes = readFileSync(source);
    if (bytes.byteLength > maxBytes) throw new Error(`A imagem excede o limite de ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
    const format = detectImageFormat(bytes);
    if (!format || path.extname(source).toLowerCase() !== `.${format}` && !(format === 'jpg' && path.extname(source).toLowerCase() === '.jpeg')) throw new Error('O arquivo não corresponde a PNG, JPG, WEBP ou GIF válido.');
    const { width, height } = imageDimensions(bytes, format);
    if (!isCompleteImage(bytes,format) || width < 1 || height < 1 || width > 8192 || height > 8192) throw new Error('A imagem está incompleta ou tem dimensões inválidas (máximo 8192 × 8192).');
    return this.writeMedia(kind,bytes,format,width,height);
  }
  storeProcessedWidget(dataUrl:unknown):ProfileAssetResult {
    if(typeof dataUrl!=='string'||dataUrl.length>22*1024*1024)throw new Error('Imagem processada inválida ou muito grande.');
    const match=dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/);if(!match)throw new Error('A arte processada precisa ser PNG.');
    const bytes=Buffer.from(match[1],'base64');if(bytes.length>15*1024*1024||bytes.toString('base64')!==match[1])throw new Error('Imagem processada inválida ou acima de 15 MB.');
    const format=detectImageFormat(bytes),{width,height}=imageDimensions(bytes,'png');if(format!=='png'||!isCompleteImage(bytes,'png')||width<1||height<1||width>8192||height>8192)throw new Error('PNG processado inválido ou com dimensões acima de 8192 × 8192.');
    return this.writeMedia('widget',bytes,'png',width,height);
  }
  private writeMedia(kind:'avatar'|'banner'|'widget'|'profile-background',bytes:Uint8Array,format:'png'|'jpg'|'webp'|'gif',width:number,height:number):ProfileAssetResult {
    const dest=path.join(this.mediaDirectory,`${kind}-${randomUUID()}.${format}`);writeFileSync(dest,bytes,{flag:'wx'});return {path:dest,url:mediaUrl(dest),width,height,animated:format==='gif'};
  }
  isOwnedMedia(filePath: string) { return path.dirname(path.resolve(filePath)) === path.resolve(this.mediaDirectory) && /^(avatar|banner|widget|profile-background)-[\da-f-]+\.(png|jpg|webp|gif)$/i.test(path.basename(filePath)); }
  private validate(p: ProfileDocument) {
    if (!p || typeof p !== 'object' || !/^nebula_[\da-f-]{36}$/i.test(p.userId)) throw new Error('ID local inválido.');
    if (typeof p.username !== 'string' || !/^[\p{L}\p{N}_.-]{3,24}$/u.test(p.username.trim())) throw new Error('Username: use 3 a 24 letras, números, ponto, hífen ou sublinhado.');
    if (typeof p.displayName !== 'string' || p.displayName.trim().length < 1 || p.displayName.length > 32 || typeof p.biography !== 'string' || p.biography.length > 500 || !validStatus(p.status)) throw new Error('Revise nome, biografia e status.');
    if (p.avatarPath && !this.isOwnedMedia(p.avatarPath) || p.bannerPath && !this.isOwnedMedia(p.bannerPath)) throw new Error('O caminho de mídia não pertence ao perfil Nebula.');
    if (!p.appearance || !['solid','linear','radial'].includes(p.appearance.background) || ![p.appearance.primary,p.appearance.secondary,p.appearance.accent].every(v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)) || !Array.isArray(p.widgets) || p.widgets.length > 30 || p.widgets.some(w => !w || typeof w.id!=='string' || w.id.length>80 || w.type!=="media" && !widgetCatalog.some(x => x.type === w.type) || typeof w.title!=='string' || w.title.length>40 || typeof w.content!=='string' || w.content.length>500 || !['small','medium','large'].includes(w.size) || !['transparent','solid','gradient'].includes(w.background) || !['none','glow'].includes(w.effect) || !/^#[0-9a-f]{6}$/i.test(w.backgroundColor) || !/^#[0-9a-f]{6}$/i.test(w.borderColor) || !/^#[0-9a-f]{6}$/i.test(w.mediaKeyColor) || typeof w.enabled!=='boolean' || !Number.isInteger(w.order))) throw new Error('Personalização de perfil inválida.');
    if(p.appearance.backgroundImagePath!==null&&p.appearance.backgroundImagePath!==undefined&&!this.isOwnedMedia(p.appearance.backgroundImagePath))throw new Error('O fundo de perfil não pertence ao armazenamento Nebula.');
    p.appearance.backgroundImageUrl=null;
    if (!p.privacy || ![p.privacy.isPublic,p.privacy.showLibrary,p.privacy.showPlaytime,p.privacy.showAchievements,p.privacy.showStatus].every(v => typeof v === 'boolean')) throw new Error('Preferências de privacidade inválidas.');
    p.avatarPosition = bounded(p.avatarPosition,50,0,100); p.bannerPosition = bounded(p.bannerPosition,50,0,100);
    p.appearance.angle = bounded(p.appearance.angle,115,0,360); p.appearance.intensity = bounded(p.appearance.intensity,72,0,100); p.appearance.opacity = bounded(p.appearance.opacity,88,20,100);
    p.appearance.avatarBorder = color(p.appearance.avatarBorder,'#C4A0FF'); p.appearance.avatarRadius = bounded(p.appearance.avatarRadius,23,0,45); p.appearance.avatarGlow = Boolean(p.appearance.avatarGlow);p.appearance.backgroundImageOpacity=bounded(p.appearance.backgroundImageOpacity,30,0,100);
    if(new Set(p.widgets.map(w=>w.id)).size!==p.widgets.length)throw Error('Widgets duplicados.');
    for (const w of p.widgets) {
      if(w.mediaPath&&!this.safeStoredPath(w.mediaPath))throw Error('Imagem inválida.');
      delete w.mediaUrl;delete w.mediaAnimated;
 w.opacity = bounded(w.opacity,94,20,100);w.mediaOpacity=bounded(w.mediaOpacity,100,0,100);w.mediaKeyTolerance=bounded(w.mediaKeyTolerance,22,0,100); w.borderRadius = bounded(w.borderRadius,10,0,28); }
  }
  private safeStoredPath(v: unknown): string | null { const p = typeof v === 'string' ? v : ''; return p && this.isOwnedMedia(p) ? p : null; }
  private parseJson<T>(v: unknown, fallback: T): T { try { return typeof v === 'string' ? JSON.parse(v) as T : fallback; } catch { return fallback; } }
  private getRow(sql: string, ...args: (string | number | null)[]) { return this.getRows(sql, ...args)[0]; }
  private getRows(sql: string, ...args: (string | number | null)[]) { const s = this.db.prepare(sql); s.bind(args); const rows: Array<Record<string, unknown>> = []; while (s.step()) rows.push(s.getAsObject()); s.free(); return rows; }
}
