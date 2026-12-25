import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';

const data=mkdtempSync(path.join(tmpdir(),'nebula-hosted-pilot-'));
const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
const child=spawn(process.execPath,[path.resolve('release/alwaysdata-pilot/server.cjs')],{
  env:{...process.env,IP:'127.0.0.1',PORT:String(port),NEBULA_PUBLIC_ORIGIN:'https://example.com',
    NEBULA_DATA_DIR:data,NLAUNCHER_DISCORD_CLIENT_ID:'123456'},stdio:'pipe',windowsHide:true});
let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
try{
  let ready=false;
  for(let i=0;i<100;i++){
    if(child.exitCode!==null)throw Error('Piloto encerrou antes de iniciar: '+output);
    try{const r=await fetch(`http://127.0.0.1:${port}/health`);if(r.ok){ready=true;break;}}catch{}
    await delay(100);
  }
  assert.ok(ready,'API não iniciou: '+output);
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/friends`)).status,401);
  const start=await fetch(`http://127.0.0.1:${port}/api/auth/discord/start`,{method:'POST'});
  assert.equal(start.status,200);assert.equal(new URL((await start.json()).url).searchParams.get('redirect_uri'),'https://example.com/api/auth/discord/callback');
  console.log('Piloto iniciou, protegeu dados privados e gerou o callback OAuth esperado.');
}finally{
  if(child.exitCode===null){const exited=new Promise(resolve=>child.once('exit',resolve));child.kill();await exited;}
  rmSync(data,{recursive:true,force:true});
}
