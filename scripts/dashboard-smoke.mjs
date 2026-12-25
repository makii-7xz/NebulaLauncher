import { _electron } from 'playwright';
import { randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

if(process.platform!=='win32'||!process.env.APPDATA)throw Error('Teste disponível no Windows.');
const id='dash-qa-'+randomBytes(6).toString('hex');
let app;
try{
  app=await _electron.launch({executablePath:path.resolve(process.env.NEBULA_PACKAGED_EXE||'release/win-unpacked/Nebula Launcher.exe'),args:['--nebula-instance='+id]});
  const page=await app.firstWindow();
  await page.locator('.nebula-dashboard').waitFor();
  await page.getByRole('button',{name:'Próximo destaque'}).click();
  await page.getByText('Conecte seu').waitFor();
  await page.getByRole('button',{name:'Destaque: Seu espaço de jogo'}).click();
  await page.getByRole('button',{name:'Abrir NebulaIA'}).click();
  await page.locator('.nubi-panel').waitFor();
  await page.getByTitle('Fechar painel').click();
  await page.locator('.nubi-panel').waitFor({state:'hidden'});
  await page.locator('#global-search').fill('jogo');
  await page.keyboard.press('Escape');
  for(const name of ['Biblioteca','Social','Conquistas','Perfil','Monitoramento','Capturas','Streaming','Temas','Configurações']){
    await page.locator('.primary-nav').getByRole('button',{name,exact:true}).click();
    await page.locator('.screen-transition:not(.is-leaving)').waitFor();
  }
  await page.locator('.primary-nav').getByRole('button',{name:'Temas',exact:true}).click();
  await page.getByRole('button',{name:'Vermelho',exact:true}).click();
  assert.equal(await page.locator('.shell').getAttribute('data-theme'),'#EF4444');
  await page.getByRole('button',{name:'Roxo neon',exact:true}).click();
  await page.locator('.primary-nav').getByRole('button',{name:'Início',exact:true}).click();
  await page.locator('.nebula-dashboard').waitFor();
  await page.getByRole('button',{name:'Notificações',exact:true}).click();
  await page.locator('.notice-popover').waitFor();
  console.log('OK: dashboard, destaques, Nubi, busca, navegação, temas e notificações.');
}finally{
  if(app)await app.close().catch(()=>{});
  await rm(path.join(process.env.APPDATA,'Nebula Launcher '+id),{recursive:true,force:true});
}
