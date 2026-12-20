import { afterEach, describe, expect, it } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectImageFormat, ProfileService } from './profile-service';

const workspaces: string[] = [];
afterEach(() => { for (const directory of workspaces.splice(0)) rmSync(directory,{recursive:true,force:true}); });
async function setup(legacy = true) {
  const SQL=await initSqlJs(); const db:Database=new SQL.Database();
  db.exec('CREATE TABLE profile (id INTEGER PRIMARY KEY,username TEXT,biography TEXT,avatar TEXT,status TEXT);');
  if(legacy) db.run("INSERT INTO profile VALUES (1,'Jogador Nebula','Minha jornada','N','Disponível')");
  const dir=mkdtempSync(path.join(os.tmpdir(),'nebula-profile-')); workspaces.push(dir); let snapshot=Buffer.from(db.export());
  const service=new ProfileService(db,()=>{snapshot=Buffer.from(db.export());},path.join(dir,'media')); service.initialize();
  return { db, service, snapshot:()=>snapshot, dir };
}
const png = () => new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/SuoAAAAASUVORK5CYII=','base64'));
const twoFrameGif = () => new Uint8Array([...'GIF89a'].map(c=>c.charCodeAt(0)).concat([1,0,1,0,0x80,0,0,0,0,0,255,255,255,0x21,0xf9,4,0,8,0,0,0,0x2c,0,0,0,0,1,0,1,0,0,2,1,0x4c,0,0x21,0xf9,4,0,8,0,0,0,0x2c,0,0,0,0,1,0,1,0,0,2,1,0x4c,0,0x3b]));

describe('ProfileService',()=>{
  it('migra o perfil da Fase 1 e cria um ID estável',async()=>{
    const {service}=await setup(); const first=service.load();
    expect(first.userId).toMatch(/^nebula_[\da-f-]{36}$/i); expect(first.displayName).toBe('Jogador Nebula'); expect(first.username).toBe('jogador-nebula');
    const saved=service.save({...first,displayName:'Rafa Nebula',status:'busy'}); expect(saved.userId).toBe(first.userId); expect(service.load().displayName).toBe('Rafa Nebula'); expect(service.load().status).toBe('busy');
  });
  it('persiste cores, privacidade, ordem e estilo individual de widget no snapshot SQLite',async()=>{
    const {service,snapshot}=await setup(); const p=service.load(); const widget={...p.widgets[0],order:5,opacity:53,background:'gradient' as const,backgroundColor:'#143A5C',effect:'glow' as const};
    const saved=service.save({...p,appearance:{...p.appearance,primary:'#E054AF',angle:236},privacy:{...p.privacy,showPlaytime:false},widgets:[widget]});
    expect(saved.appearance.primary).toBe('#E054AF'); expect(saved.appearance.angle).toBe(236); expect(saved.privacy.showPlaytime).toBe(false); expect(saved.widgets[0]).toMatchObject({order:5,opacity:53,background:'gradient',effect:'glow'});
    const reopened=new (await initSqlJs()).Database(new Uint8Array(snapshot())); const afterRestart=new ProfileService(reopened,()=>{},path.join(os.tmpdir(),'nebula-reopened-media')).load();
    expect(afterRestart.userId).toBe(p.userId); expect(afterRestart.widgets[0].backgroundColor).toBe('#143A5C'); expect(afterRestart.privacy.showPlaytime).toBe(false); reopened.close(); rmSync(path.join(os.tmpdir(),'nebula-reopened-media'),{recursive:true,force:true});
  });
  it('persiste fundo GIF e opacidade da arte, e preenche opções ausentes de perfis antigos',async()=>{
    const {service,dir,snapshot}=await setup();
    const source=path.join(dir,'profile-background.gif');writeFileSync(source,Buffer.from(twoFrameGif()));
    const asset=service.storeMedia('profile-background',source,1024);const profile=service.load();
    const artwork={...profile.widgets[0],mediaOpacity:61,mediaKeyColor:'#F2F0FF',mediaKeyTolerance:37};
    const saved=service.save({...profile,appearance:{...profile.appearance,backgroundImagePath:asset!.path,backgroundImageUrl:asset!.url,backgroundImageOpacity:42},widgets:[artwork]});
    expect(saved.appearance.backgroundImageUrl).toBe(asset!.url);expect(saved.appearance.backgroundImageOpacity).toBe(42);expect(saved.widgets[0]).toMatchObject({mediaOpacity:61,mediaKeyColor:'#F2F0FF',mediaKeyTolerance:37});
    const reopened=new (await initSqlJs()).Database(new Uint8Array(snapshot()));const afterRestart=new ProfileService(reopened,()=>{},path.join(dir,'media')).load();
    expect(afterRestart.appearance.backgroundImageUrl).toBe(asset!.url);expect(afterRestart.widgets[0]).toMatchObject({mediaOpacity:61,mediaKeyColor:'#F2F0FF',mediaKeyTolerance:37});reopened.close();
  });
  it('valida usernames antes de salvar a identidade',async()=>{const {service}=await setup(); const p=service.load(); expect(()=>service.save({...p,username:'bad name'})).toThrow('Username');});
  it('reconhece assinaturas reais de PNG e GIF e rejeita extensão com conteúdo diferente',async()=>{
    const gif=twoFrameGif(); expect(detectImageFormat(png())).toBe('png'); expect(detectImageFormat(gif)).toBe('gif');
    const {service,dir}=await setup(false); const source=path.join(dir,'avatar.gif'); writeFileSync(source,gif); const asset=service.storeMedia('avatar',source,1024); expect(asset?.animated).toBe(true); expect(readFileSync(asset!.path)).toEqual(Buffer.from(gif));
    const wrong=path.join(dir,'wrong.gif'); writeFileSync(wrong,png()); expect(()=>service.storeMedia('avatar',wrong,1024)).toThrow('não corresponde');
  });
});

