import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdir,readFile,stat } from 'node:fs/promises';
import path from 'node:path';

export type Installation={key:string;title:string;folder:string;launch:string;cover?:string;hero?:string;icon?:string};
const join=path.join;
const local=(v:string)=>/^[a-z]:[\\/]/i.test(v)&&!v.includes('..');
const dirs=async(p:string)=>readdir(p,{withFileTypes:true}).catch(()=>[]);
async function manifest(file:string){
  if((await stat(file)).size>4_000_000)throw Error('Manifesto muito grande');
  return readFile(file,'utf8');
}
export async function steamPath(){
  try{
    const {stdout}=await promisify(execFile)(join(process.env.SystemRoot||'C:\\Windows','System32','reg.exe'),['query','HKCU\\Software\\Valve\\Steam','/v','SteamPath'],{windowsHide:true,timeout:3000});
    const root=stdout.match(/REG_SZ\s+(.+)/)?.[1].trim();
    if(root&&local(root))return path.normalize(root);
  }catch{}
  return join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Steam');
}
export async function artwork(folder:string){
  const entries=await dirs(folder);
  const files=entries.filter(x=>x.isFile()).map(x=>join(folder,x.name));
  for(const sub of entries.filter(x=>x.isDirectory()&&/^[a-f\d]{40}$/i.test(x.name))){
    const dir=join(folder,sub.name);
    files.push(...(await dirs(dir)).filter(x=>x.isFile()).map(x=>join(dir,x.name)));
  }
  const find=(pattern:RegExp)=>files.find(f=>pattern.test(path.basename(f)));
  const header=find(/^(?:library_)?header\.(jpg|png|webp)$/i);
  return {cover:find(/^library_(?:600x900|capsule)\.(jpg|png|webp)$/i)||header,hero:find(/^library_hero\.(jpg|png|webp)$/i)||header,icon:find(/^[a-f\d]{40}\.(jpg|png)$/i)};
}
export async function discover(){
  const games=new Map<string,Installation>();
  const steam=await steamPath();
  const libraries=new Set([steam]);
  const vdf=await manifest(join(steam,'steamapps','libraryfolders.vdf')).catch(()=>'');
  for(const match of vdf.matchAll(/"path"\s*"([^"]+)"/gi))if(local(match[1]))libraries.add(path.normalize(match[1]));
  for(const lib of libraries){
    const apps=join(lib,'steamapps');
    for(const entry of await dirs(apps)){
      const id=entry.name.match(/^appmanifest_(\d{1,10})\.acf$/i)?.[1];
      if(!entry.isFile()||!id||['228980','365670','431960','1007'].includes(id))continue;
      try{
        const data=await manifest(join(apps,entry.name));
        const field=(name:string)=>data.match(new RegExp('"'+name+'"\\s*"([^"]+)"','i'))?.[1]||'';
        const dir=field('installdir'),title=field('name');
        if(!title||!dir||/[\\/:]|\.\./.test(dir)||field('appid')!==id||!(Number(field('StateFlags'))&4))continue;
        const folder=join(apps,'common',dir);
        if(!(await stat(folder)).isDirectory())continue;
        const key='steam:'+id;
        games.set(key,{key,title,folder,launch:'steam://rungameid/'+id,...await artwork(join(steam,'appcache','librarycache',id))});
      }catch{continue;}
    }
  }
  const epic=join(process.env.ProgramData||'C:\\ProgramData','Epic','EpicGamesLauncher','Data','Manifests');
  for(const file of await dirs(epic)){
    if(!file.isFile()||!file.name.endsWith('.item'))continue;
    try{
      const m=JSON.parse(await manifest(join(epic,file.name)));
      if(m.bIsIncompleteInstall||m.bIsApplication===false||!m.DisplayName||!m.LaunchExecutable||!local(m.InstallLocation)||!m.AppName||!/^[\w.-]+$/.test(m.AppName))continue;
      const exe=path.resolve(m.InstallLocation,m.LaunchExecutable);
      if(!exe.toLowerCase().endsWith('.exe')||path.relative(m.InstallLocation,exe).startsWith('..')||!(await stat(exe)).isFile())continue;
      const key='epic:'+m.AppName;
      games.set(key,{key,title:m.DisplayName,folder:m.InstallLocation,launch:'com.epicgames.launcher://apps/'+m.AppName+'?action=launch&silent=true',icon:exe});
    }catch{continue;}
  }
  return games;
}
