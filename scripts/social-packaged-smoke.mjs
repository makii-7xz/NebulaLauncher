import { _electron } from 'playwright';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

if(process.platform!=='win32'||!process.env.APPDATA)throw Error('Teste disponível no Windows.');
const instance='social-qa-'+randomBytes(6).toString('hex');
const target=path.join(process.env.APPDATA,'Nebula Launcher '+instance);
const source=path.join(process.env.APPDATA,'nebula-launcher');
await mkdir(target,{recursive:false});
let app;
try{
  if(process.argv.includes('--existing-session')){
    await copyFile(path.join(source,'Local State'),path.join(target,'Local State'));
    await copyFile(path.join(source,'social-session.bin'),path.join(target,'social-session.bin'));
    await copyFile(path.resolve('data/social.sqlite'),path.join(target,'social.sqlite'));
  }
  app=await _electron.launch({executablePath:path.resolve(process.env.NEBULA_PACKAGED_EXE||'release/win-unpacked/Nebula Launcher.exe'),args:['--nebula-instance='+instance],timeout:45000});
  const page=await app.firstWindow();await page.locator('.sidebar').waitFor({timeout:45000});
  const status=await page.evaluate(()=>window.nebula.social.status());
  assert.equal(status.mode,'local','O serviço local deve iniciar.');
  if(process.argv.includes('--existing-session')){
    assert.equal(status.tokenReady,true,'A sessão existente deve ser reconhecida.');
    const result=await page.evaluate(async()=>{
      const api=window.nebula.social;
      const server=await api.request('POST','/api/servers',{name:'Teste isolado Nebula',privacy:'private'});
      const users=await api.request('GET','/api/users/search?q=aster');
      const user=Array.isArray(users)?users.find(u=>u.username==='aster'):null;
      if(!user)throw Error('Usuário de teste não encontrado.');
      await api.request('POST','/api/friends/requests',{userId:user.id});
      const requests=await api.request('GET','/api/friends/requests');
      return {created:Boolean(server.id),found:Array.isArray(users)&&users.length>0,requested:requests.sent.some(r=>r.id===user.id)};
    });
    assert.equal(result.created,true);assert.equal(result.found,true);assert.equal(result.requested,true);
  }
  console.log('OK: serviço social empacotado'+(process.argv.includes('--existing-session')?', sessão existente, criação de servidor e busca em cópia isolada.':'.'));
}finally{
  if(app)await app.close().catch(()=>{});
  await rm(target,{recursive:true,force:true});
}
