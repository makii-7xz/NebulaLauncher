import path from 'node:path';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {createSocialServer} from './server';

// HTTP-only pilot for managed hosting. Media requires a separate SFU/TURN deployment.
async function start(){
  const origin=new URL(process.env.NEBULA_PUBLIC_ORIGIN??'');
  const data=process.env.NEBULA_DATA_DIR;
  const clientId=process.env.NLAUNCHER_DISCORD_CLIENT_ID??'';
  const port=Number(process.env.PORT);
  const host=process.env.IP??process.env.HOST;
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||
    !data||!path.isAbsolute(data)||!/^\d{5,25}$/.test(clientId)||!host||!Number.isInteger(port)||port<1||port>65535){
    throw Error('Configuração do ambiente incompleta.');
  }
  process.env.NLAUNCHER_DISABLE_VOICE='1';
  mkdirSync(data,{recursive:true,mode:0o700});
  const keyPath=path.join(data,'message-key.bin');
  if(!existsSync(keyPath)){
    if(existsSync(path.join(data,'social.sqlite')))throw Error('Chave de mensagens ausente.');
    writeFileSync(keyPath,randomBytes(32),{flag:'wx',mode:0o600});
  }
  const messageEncryptionKey=readFileSync(keyPath);
  if(messageEncryptionKey.length!==32)throw Error('Chave de mensagens inválida.');
  const root=path.dirname(process.argv[1]);
  const server=await createSocialServer({authKey:'',production:true,messagesOnly:true,messageEncryptionKey,discordClientId:clientId,
    discordRedirectUri:origin.origin+'/api/auth/discord/callback',databasePath:path.join(data,'social.sqlite'),
    attachmentDir:path.join(data,'attachments'),wasmPath:path.join(root,'sql-wasm.wasm')});
  await server.listen(port,host);
  const stop=()=>{void server.close().finally(()=>process.exit());};
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
  console.log('Nebula Social iniciado. Voz desativada neste ambiente de teste.');
}
void start().catch(()=>{console.error('Falha ao iniciar o piloto Nebula. Verifique as variáveis e o acesso ao diretório de dados.');process.exitCode=1;});
