import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import os from 'node:os';
import { statfs } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

const run = promisify(execFile);
const script = String.raw`
$ErrorActionPreference='Stop'
try {
$cpu=Get-CimInstance Win32_Processor
$mem=Get-CimInstance Win32_OperatingSystem
$gpu=@();$perf=@();$gmem=@();$disk=@();$net=@();$proc=@()
try{$gpu=Get-CimInstance Win32_VideoController}catch{}
try{$perf=Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine}catch{}
try{$gmem=Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory}catch{}
try{$disk=Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { @{name=$_.DeviceID;total=[double]$_.Size;free=[double]$_.FreeSpace} }}catch{}
try{$net=Get-NetAdapterStatistics | ForEach-Object { @{rx=[double]$_.ReceivedBytes;tx=[double]$_.SentBytes} }}catch{}
try{$proc=Get-Process | ForEach-Object { $c=$null;try{$c=[double]$_.CPU}catch{};@{pid=$_.Id;name=$_.ProcessName;cpu=$c;memory=[double]$_.WorkingSet64} }}catch{}
$gpuUsage=$null
if($perf -and @($gpu).Count -eq 1){$gpuUsage=($perf | Measure-Object -Property UtilizationPercentage -Maximum).Maximum}
$dedicated=$null
if($gmem -and @($gpu).Count -eq 1){$dedicated=($gmem | Measure-Object -Property DedicatedUsage -Maximum).Maximum}
@{cpu=@{name=($cpu | Select-Object -First 1 -ExpandProperty Name);usage=($cpu | Measure-Object -Property LoadPercentage -Average).Average;mhz=($cpu | Measure-Object -Property CurrentClockSpeed -Average).Average;cores=($cpu | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum};memory=@{total=[double]$mem.TotalVisibleMemorySize*1024;free=[double]$mem.FreePhysicalMemory*1024};gpu=@($gpu | ForEach-Object {@{name=$_.Name;vram=if($_.AdapterRAM -gt 0){[double]$_.AdapterRAM}else{$null};usage=$gpuUsage;usedVram=$dedicated}});disks=@($disk);network=@($net);processes=@($proc)} | ConvertTo-Json -Depth 6 -Compress
} catch { @{error=$_.Exception.Message;where=$_.InvocationInfo.PositionMessage} | ConvertTo-Json -Compress }
`;

export type MonitorSnapshot = {
  capturedAt: number;
  cpu: { name: string; usage: number | null; mhz: number | null; temperature: number | null };
  memory: { total: number | null; used: number | null; free: number | null };
  gpus: { name: string; usage: number | null; temperature: number | null; mhz: number | null; vramTotal: number | null; vramUsed: number | null }[];
  disks: { name: string; total: number; used: number; free: number }[];
  network: { downBytesPerSecond: number | null; upBytesPerSecond: number | null };
  processes: { pid: number; name: string; cpu: number | null; memory: number }[];
};
type Raw = { cpu?: { name?:string;usage?:number;mhz?:number;cores?:number }; memory?:{total?:number;free?:number}; gpu?:{name?:string;vram?:number;usage?:number;usedVram?:number}[]; disks?:{name?:string;total?:number;free?:number}[]; network?:{rx?:number;tx?:number}[]; processes?:{pid?:number;name?:string;cpu?:number;memory?:number}[] };
const finite=(n:unknown):number|null=>typeof n==='number'&&Number.isFinite(n)?n:null;
export class MonitorService {
  private last: Raw | undefined;
  private lastAt=0;
  private samples=new Map<number,{cpu:number|null;at:number}>();
  private inflight:Promise<MonitorSnapshot>|undefined;
  private cached:MonitorSnapshot|undefined;
  private cachedAt=0;
  private fallbackUntil=0;
  private nativeCpu:{idle:number;total:number}|undefined;
  snapshot():Promise<MonitorSnapshot>{
    if(this.inflight)return this.inflight;
    if(this.cached&&Date.now()-this.cachedAt<900)return Promise.resolve(this.cached);
    this.inflight=this.readSnapshot().then(value=>{this.cached=value;this.cachedAt=Date.now();return value;}).finally(()=>{this.inflight=undefined;});
    return this.inflight;
  }
  private async readSnapshot():Promise<MonitorSnapshot>{
    if(Date.now()>=this.fallbackUntil){
      try{return await this.readWindowsSnapshot();}
      catch{this.fallbackUntil=Date.now()+60000;console.warn('Monitor: sensores Windows indisponíveis; usando métricas nativas.');}
    }
    const counters=()=>os.cpus().reduce((a,c)=>({idle:a.idle+c.times.idle,total:a.total+Object.values(c.times).reduce((x,y)=>x+y,0)}),{idle:0,total:0});
    let next=counters();
    if(!this.nativeCpu){this.nativeCpu=next;await wait(250);next=counters();}
    const delta=next.total-this.nativeCpu.total;
    const usage=delta>0?Math.max(0,Math.min(100,100*(1-(next.idle-this.nativeCpu.idle)/delta))):null;
    this.nativeCpu=next;
    const root=process.env.SystemDrive?process.env.SystemDrive+'\\':os.homedir().split(/[\\/]/)[0]+'\\';
    const disks:MonitorSnapshot['disks']=[];
    try{const s=await statfs(root);const total=s.blocks*s.bsize,free=s.bavail*s.bsize;disks.push({name:root,total,free,used:total-free});}catch{}
    const total=os.totalmem(),free=os.freemem();
    return {capturedAt:Date.now(),cpu:{name:os.cpus()[0]?.model??'CPU',usage,mhz:null,temperature:null},memory:{total,free,used:total-free},gpus:[],disks,network:{downBytesPerSecond:null,upBytesPerSecond:null},processes:[]};
  }
  private async readWindowsSnapshot():Promise<MonitorSnapshot>{
    if(process.platform!=='win32')throw new Error('O monitor de hardware desta versão requer Windows 10 ou 11.');
    const encoded=Buffer.from(script,'utf16le').toString('base64');
    const {stdout}=await run('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded],{windowsHide:true,timeout:15000,maxBuffer:4*1024*1024});
    const raw=JSON.parse(stdout.trim()) as Raw&{error?:string;where?:string};if(raw.error)throw new Error(`Leitura do Windows indisponível: ${raw.error}`);
    const now=Date.now(),seconds=this.last?Math.max(.1,(now-this.lastAt)/1000):0;
    const net=(items:Raw['network'])=>({rx:(items??[]).reduce((n,x)=>n+(x.rx??0),0),tx:(items??[]).reduce((n,x)=>n+(x.tx??0),0)});
    const currentNet=net(raw.network),oldNet=net(this.last?.network);
    const processUsage=(raw.processes??[]).map(p=>{
      const previous=this.samples.get(p.pid??-1),cpu=finite(p.cpu),usage=previous&&seconds&&cpu!==null&&previous.cpu!==null?Math.max(0,Math.min(100,(cpu-previous.cpu)/seconds/(raw.cpu?.cores||1)*100)):null;
      if(p.pid!==undefined)this.samples.set(p.pid,{cpu,at:now});
      return {pid:p.pid??0,name:p.name??'Processo',cpu:usage,memory:p.memory??0};
    }).sort((a,b)=>(b.cpu??-1)-(a.cpu??-1)).slice(0,8);
    this.last=raw;this.lastAt=now;
    return {
      capturedAt:now,
      cpu:{name:raw.cpu?.name??'CPU',usage:finite(raw.cpu?.usage),mhz:finite(raw.cpu?.mhz),temperature:null},
      memory:{total:finite(raw.memory?.total),free:finite(raw.memory?.free),used:raw.memory?.total!==undefined&&raw.memory.free!==undefined?raw.memory.total-raw.memory.free:null},
      gpus:(raw.gpu??[]).map(g=>({name:g.name??'GPU',usage:finite(g.usage),temperature:null,mhz:null,vramTotal:finite(g.vram),vramUsed:finite(g.usedVram)})),
      disks:(raw.disks??[]).map(d=>({name:d.name??'Disco',total:d.total??0,free:d.free??0,used:(d.total??0)-(d.free??0)})),
      network:{downBytesPerSecond:seconds?Math.max(0,currentNet.rx-oldNet.rx)/seconds:null,upBytesPerSecond:seconds?Math.max(0,currentNet.tx-oldNet.tx)/seconds:null},
      processes:processUsage,
    };
  }
}
