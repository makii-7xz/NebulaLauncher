import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import process from 'node:process';
const root=process.cwd(),key=randomBytes(32).toString('base64url'),children=[];
const localEnv={};if(existsSync('.env'))for(const line of readFileSync('.env','utf8').split(/\r?\n/)){const match=line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);if(match)localEnv[match[1]]=match[2].replace(/^(["'])(.*)\1$/,'$2');}
const node=(script,args=[],env={})=>spawn(process.execPath,[script,...args],{cwd:root,stdio:'inherit',env:Object.fromEntries(Object.entries({...process.env,...env}).filter(([k])=>script.includes('tsx')||!k.startsWith('TURN_')&&!k.endsWith('_SECRET'))),windowsHide:true});
try {
 execFileSync(process.execPath,['node_modules/esbuild/bin/esbuild','apps/desktop/src/main/main.ts','--bundle','--platform=node','--format=cjs','--external:electron','--external:sql.js','--outfile=apps/desktop/dist/main/main.cjs'],{cwd:root,stdio:'inherit'});
 execFileSync(process.execPath,['node_modules/esbuild/bin/esbuild','apps/desktop/src/preload/preload.ts','--bundle','--platform=node','--format=cjs','--external:electron','--outfile=apps/desktop/dist/preload/preload.cjs'],{cwd:root,stdio:'inherit'});
 const env={...localEnv,NLAUNCHER_DEV_AUTH_KEY:key};children.push(node('node_modules/tsx/dist/cli.mjs',['apps/api/src/server.ts'],env));
 children.push(node('node_modules/vite/bin/vite.js',['--config','apps/desktop/vite.config.ts']));
 await delay(2500);
 const count=process.argv.includes('--multi')?2:1;
 for(let i=0;i<count;i++)children.push(node('node_modules/electron/cli.js',['.',...(count>1?[`--nebula-instance=dev-${i+1}`]:[])],env));
 const stop=()=>{for(const child of children)child.kill();};process.on('SIGINT',stop);process.on('SIGTERM',stop);
 await Promise.all(children.map(c=>new Promise(resolve=>c.once('exit',resolve))));
} catch(error){console.error(error);process.exitCode=1;} finally {for(const child of children)if(child.exitCode===null)child.kill();}
