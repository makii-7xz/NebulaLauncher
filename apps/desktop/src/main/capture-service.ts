import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { CaptureItem } from '../../../../packages/shared/src/index';

type Row={id:string;kind:'image'|'video';title:string;path:string;game:string|null;created_at:string;favorite:number;mime:string;size:number};
type Store={all:(sql:string,...args:unknown[])=>Record<string,unknown>[];run:(sql:string,...args:unknown[])=>unknown};
export class CaptureService {
 private root:string;
 private pending=new Map<string,{file:string;size:number}>();
 constructor(userData:string,private store:Store,private currentGame:()=>string|null){this.root=path.join(userData,'Nebula Captures');}
 async initialize(){await mkdir(this.root,{recursive:true});}
 hasActiveRecording(){return this.pending.size>0;}
 private owned(file:string){return path.resolve(file).startsWith(path.resolve(this.root)+path.sep);}
 private item(row:Row):CaptureItem{return {id:row.id,kind:row.kind,title:row.title,url:`nebula-media://capture/${row.id}`,game:row.game,createdAt:row.created_at,favorite:!!row.favorite,mime:row.mime,size:row.size};}
 pathFor(id:string){if(!/^[a-f0-9-]{36}$/i.test(id))return null;const row=this.store.all('SELECT path FROM captures WHERE id=?',id)[0];const file=row?String(row.path):'';return this.owned(file)?file:null;}
 list(){return this.store.all('SELECT * FROM captures ORDER BY created_at DESC').map(r=>this.item(r as unknown as Row));}
 async saveImage(dataUrl:string){
  const m=/^data:image\/(png|jpeg|webp);base64,([a-z0-9+/=]+)$/i.exec(dataUrl);
  if(!m)throw Error('Formato de captura inválido.');
  const bytes=Buffer.from(m[2],'base64');if(!bytes.length||bytes.length>32*1024*1024)throw Error('A imagem excede 32 MB.');
  const format=m[1].toLowerCase();
  const valid=format==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):format==='jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
  if(!valid)throw Error('O conteúdo da imagem não corresponde ao formato.');
  const ext=m[1].toLowerCase()==='jpeg'?'jpg':m[1].toLowerCase(),id=randomUUID(),file=path.join(this.root,`${id}.${ext}`),created=new Date().toISOString();
  await writeFile(file,bytes,{flag:'wx'});this.store.run('INSERT INTO captures VALUES(?,?,?,?,?,?,?,?,?)',id,'image',`Captura ${new Date(created).toLocaleString('pt-BR')}`,file,this.currentGame(),created,0,'image/'+m[1].toLowerCase(),bytes.length);
  return this.list().find(x=>x.id===id)!;
 }
 async rename(id:string,title:string){
  if(!/^[a-f0-9-]{36}$/i.test(id)||typeof title!=='string'||!title.trim()||title.length>100)throw Error('Nome inválido.');
  const row=this.store.all('SELECT * FROM captures WHERE id=?',id)[0] as unknown as Row|undefined;if(!row||!this.owned(row.path))throw Error('Captura não encontrada.');
  const clean=title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,'_'),ext=path.extname(row.path),next=path.join(this.root,`${id}-${clean.replace(/\s+/g,'_')}${ext}`);
  if(next!==row.path){await rename(row.path,next);this.store.run('UPDATE captures SET path=? WHERE id=?',next,id);}
  this.store.run('UPDATE captures SET title=? WHERE id=?',clean,id);return this.list().find(x=>x.id===id)!;
 }
 favorite(id:string,value:boolean){if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('Captura inválida.');this.store.run('UPDATE captures SET favorite=? WHERE id=?',Number(value),id);}
 async delete(id:string){
  if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('Captura inválida.');const row=this.store.all('SELECT path FROM captures WHERE id=?',id)[0];if(!row)return;
  const file=String(row.path);if(!this.owned(file))throw Error('Local da captura inválido.');await rm(file,{force:true});this.store.run('DELETE FROM captures WHERE id=?',id);
 }
 async begin(){const id=randomUUID(),file=path.join(this.root,`${id}.partial`);await writeFile(file,Buffer.alloc(0),{flag:'wx'});this.pending.set(id,{file,size:0});return id;}
 async append(id:string,encoded:string){
  const p=this.pending.get(id);if(!p||!/^[a-f0-9-]{36}$/i.test(id)||typeof encoded!=='string'||encoded.length>6*1024*1024||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw Error('Trecho de gravação inválido.');
  const bytes=Buffer.from(encoded,'base64');p.size+=bytes.length;if(p.size>2*1024*1024*1024)throw Error('A gravação atingiu o limite de 2 GB.');await appendFile(p.file,bytes);
 }
 async finish(id:string,commit:boolean){
  const p=this.pending.get(id);if(!p)return null;this.pending.delete(id);
  if(!commit||!p.size){await rm(p.file,{force:true});return null;}
  const file=path.join(this.root,`${id}.webm`),created=new Date().toISOString();await rename(p.file,file);
  this.store.run('INSERT INTO captures VALUES(?,?,?,?,?,?,?,?,?)',id,'video',`Gravação ${new Date(created).toLocaleString('pt-BR')}`,file,this.currentGame(),created,0,'video/webm',p.size);
  return this.list().find(x=>x.id===id)!;
 }
 async close(){for(const p of this.pending.values())await rm(p.file,{force:true}).catch(()=>{});this.pending.clear();}
}
