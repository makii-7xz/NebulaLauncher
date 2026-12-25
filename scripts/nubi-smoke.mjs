import { _electron } from 'playwright';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import path from 'node:path';

if(process.platform!=='win32'||!process.env.APPDATA)throw Error('Teste disponível no Windows.');
const instance='qa-'+randomBytes(8).toString('hex');
const data=path.join(process.env.APPDATA,'Nebula Launcher '+instance);
let app;
try{
  const start=async()=>{
    app=await _electron.launch({executablePath:path.resolve(process.env.NEBULA_PACKAGED_EXE||'release/win-unpacked/Nebula Launcher.exe'),args:['--nebula-instance='+instance],timeout:30000});
    return app.firstWindow();
  };
  let page=await start();
  await page.getByRole('button',{name:'Abrir NebulaIA'}).click();
  await page.getByLabel('Mensagem para Nubi').fill('Como adicionar jogo?');
  await page.getByRole('button',{name:'Enviar',exact:true}).click();
  await page.locator('.nubi-results').waitFor();
  await page.getByRole('button',{name:'Minimizar',exact:true}).last().click();
  await app.close();app=undefined;
  page=await start();
  await page.getByRole('button',{name:'Abrir NebulaIA'}).click();
  await page.getByTitle('Histórico').click();
  await page.getByRole('button',{name:'Como adicionar jogo?'}).click();
  await page.getByText('Como adicionar jogo?',{exact:true}).waitFor();
  const count=await page.locator('.header-nubi svg .nubi-eyes > g').count();
  assert.equal(count,2);
  await page.getByTitle('Configurações').click();
  await page.getByText('Configurações do Nubi').waitFor();
  console.log('OK: Nubi, painel, dois olhos, documentação, histórico e reinício.');
}finally{
  if(app)await app.close().catch(()=>{});
  await rm(data,{recursive:true,force:true});
}
