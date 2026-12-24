import { MonitorService } from '../apps/desktop/src/main/monitor-service';
import { setTimeout as wait } from 'node:timers/promises';

const monitor = new MonitorService();
const start = performance.now();
const cpu = process.cpuUsage();
const samples: number[] = [];
for (let i = 0; i < 3; i++) {
  const before = performance.now();
  await monitor.snapshot();
  samples.push(Math.round(performance.now() - before));
  if (i < 2) await wait(2000);
}
const used = process.cpuUsage(cpu);
console.log(JSON.stringify({ elapsedMs: Math.round(performance.now() - start), sampleMs: samples, nodeCpuMs: Math.round((used.user + used.system) / 1000), nodeRssMiB: Math.round(process.memoryUsage().rss / 1024 ** 2), excludes: 'CPU e memória dos processos PowerShell e Electron' }));
