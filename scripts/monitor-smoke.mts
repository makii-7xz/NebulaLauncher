import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {MonitorService} from '../apps/desktop/src/main/monitor-service';

const monitor=new MonitorService();
const first=await monitor.snapshot();
assert.ok(first.cpu.name.length>0,'CPU name must be read from Windows');
assert.notEqual(first.cpu.usage,null,'CPU utilization must be read from Windows');
assert.ok((first.memory.total??0)>0,'physical memory must be available');
assert.ok(first.disks.length>0,'at least one disk should be enumerated');
assert.ok(first.processes.every(p=>p.memory>=0),'process readings must be valid');
await wait(1200);
const second=await monitor.snapshot();
assert.ok(second.network.downBytesPerSecond===null||second.network.downBytesPerSecond>=0,'network rate must be valid when available');
assert.ok(second.network.upBytesPerSecond===null||second.network.upBytesPerSecond>=0,'network rate must be valid when available');
console.log(`OK: CPU ${first.cpu.name}, RAM ${Math.round((first.memory.total??0)/1024**3)} GB, ${first.disks.length} discos, ${first.gpus.length} GPUs, ${first.processes.length} processos, rede amostrada`);
console.log('Sensores sem suporte ficam null:',JSON.stringify({cpuTemperature:first.cpu.temperature,gpuTemperature:first.gpus.map(g=>g.temperature),gpuClock:first.gpus.map(g=>g.mhz)}));
