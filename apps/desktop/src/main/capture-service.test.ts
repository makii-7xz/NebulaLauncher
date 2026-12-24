import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {CaptureService} from './capture-service';

class Store{
 rows=new Map<string,Record<string,unknown>>();
 all(sql:string,...args:unknown[]){
  if(sql.startsWith('SELECT * FROM captures ORDER'))return [...this.rows.values()].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
  if(sql.startsWith('SELECT * FROM captures WHERE id=')){const r=this.rows.get(String(args[0]));return r?[r]:[];}
  if(sql.startsWith('SELECT path FROM captures')){const r=this.rows.get(String(args[0]));return r?[{path:r.path}]:[];}
  return [];
 }
 run(sql:string,...args:unknown[]){
  if(sql.startsWith('INSERT INTO captures')){const [id,kind,title,file,game,created,favorite,mime,size]=args;this.rows.set(String(id),{id,kind,title,path:file,game,created_at:created,favorite,mime,size});}
  else if(sql.startsWith('UPDATE captures SET path=')){const r=this.rows.get(String(args[1]));if(r)r.path=args[0];}
  else if(sql.startsWith('UPDATE captures SET title=')){const r=this.rows.get(String(args[1]));if(r)r.title=args[0];}
  else if(sql.startsWith('UPDATE captures SET favorite=')){const r=this.rows.get(String(args[1]));if(r)r.favorite=args[0];}
  else if(sql.startsWith('DELETE FROM captures'))this.rows.delete(String(args[0]));
 }
}
let folder:string,db:Store,service:CaptureService;
beforeEach(async()=>{folder=await mkdtemp(path.join(os.tmpdir(),'nebula-captures-'));db=new Store();service=new CaptureService(folder,db,()=> 'Jogo local');await service.initialize();});
afterEach(async()=>{await service.close();await rm(folder,{recursive:true,force:true});});
describe('CaptureService',()=>{
 it('grava imagem local, associa jogo e entrega URL sem expor o caminho',async()=>{
  const item=await service.saveImage('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aX8AAAAASUVORK5CYII=');expect(item.kind).toBe('image');expect(item.game).toBe('Jogo local');expect(item.url).toContain(item.id);expect('path' in item).toBe(false);expect((await readFile(service.pathFor(item.id)!)).subarray(1,4).toString()).toBe('PNG');
 });
 it('renomeia, favorita, abre via ID e exclui apenas item registrado',async()=>{
  const item=await service.saveImage('data:image/webp;base64,UklGRgQAAABXRUJQ');const renamed=await service.rename(item.id,'Minha captura');expect(renamed.title).toBe('Minha captura');expect(path.basename(service.pathFor(item.id)!)).toContain('Minha_captura');service.favorite(item.id,true);expect(service.list()[0].favorite).toBe(true);await service.delete(item.id);expect(service.list()).toHaveLength(0);
 });
 it('salva gravação em chunks e rejeita IDs ou trechos fora do limite',async()=>{
  const id=await service.begin();await service.append(id,Buffer.from('webm').toString('base64'));const item=await service.finish(id,true);expect(item?.kind).toBe('video');expect((await stat(service.pathFor(id)!)).size).toBe(4);await expect(service.append('../other','AA==')).rejects.toThrow();
 });
 it('rejeita conteúdo de screenshot malformado e remove gravação cancelada',async()=>{
  await expect(service.saveImage('data:image/png;base64,???')).rejects.toThrow();await expect(service.saveImage('data:image/png;base64,aGVsbG8=')).rejects.toThrow();const id=await service.begin();await service.append(id,'AA==');expect(await service.finish(id,false)).toBeNull();expect(service.list()).toHaveLength(0);
 });
});
