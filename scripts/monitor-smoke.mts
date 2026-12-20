import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {MonitorService} from '../apps/desktop/src/main/monitor-service';

const monitor=new MonitorService();
const first=await monitor.snapshot();
assert.ok(first.cpu.name.length>0,'CPU name must be read from Windows');
assert.notEqual(first.cpu.usage,null,'CPU utilization must be read from Windows');
assert.ok((first.memory.total??0)>0,'physical memory must be available');
assert.ok(first.disks.length>0,'at least one disk should be enumerated');
assert.ok(first.processes.length>0,'process list should be available');
await wait(1200);
const second=await monitor.snapshot();
assert.notEqual(second.network.downBytesPerSecond,null,'network rate should be computed from two counters');
assert.notEqual(second.network.upBytesPerSecond,null,'network rate should be computed from two counters');
console.log(`OK: CPU ${first.cpu.name}, RAM ${Math.round((first.memory.total??0)/1024**3)} GB, ${first.disks.length} discos, ${first.gpus.length} GPUs, ${first.processes.length} processos, rede amostrada`);
console.log('Sensores sem suporte ficam null:',JSON.stringify({cpuTemperature:first.cpu.temperature,gpuTemperature:first.gpus.map(g=>g.temperature),gpuClock:first.gpus.map(g=>g.mhz)}));
