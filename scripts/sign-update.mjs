import {generateKeyPairSync,createHash,sign,verify,createPrivateKey,createPublicKey} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';

if(process.platform!=='win32'||!process.env.LOCALAPPDATA)throw Error('A assinatura local requer Windows.');
const dir=path.join(process.env.LOCALAPPDATA,'NebulaLauncher','release-keys');
const keyFile=path.join(dir,'update-key.dpapi');
const publicFile='apps/desktop/src/main/update-public-key.ts';
const releaseDir=process.env.NEBULA_RELEASE_DIR||'release';
function dpapi(data,mode){
  const method=mode==='protect'?'Protect':'Unprotect';
  const command=`Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $r=[System.Security.Cryptography.ProtectedData]::${method}($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Convert]::ToBase64String($r))`;
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{input:data.toString('base64'),encoding:'utf8',windowsHide:true});
  if(result.status!==0)throw Error('Falha na proteção DPAPI da chave.');
  return Buffer.from(result.stdout.trim(),'base64');
}
if(process.argv.includes('--init')){
  if(existsSync(keyFile)||existsSync(publicFile))throw Error('Chave ou chave pública já existe. Não será substituída.');
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  mkdirSync(dir,{recursive:true});
  writeFileSync(keyFile,dpapi(privateKey.export({type:'pkcs8',format:'der'}),'protect'),{flag:'wx'});
  writeFileSync(publicFile,`export const updatePublicKey=${JSON.stringify(publicKey.export({type:'spki',format:'pem'}).toString())};\n`,{flag:'wx'});
  console.log('Chave privada protegida por DPAPI. Chave pública criada.');
}else{
  const version=JSON.parse(readFileSync('package.json','utf8')).version;
  const filename=`NebulaLauncher-Setup-${version}.exe`;
  const bytes=readFileSync(path.join(releaseDir,filename));
  const payload=Buffer.from(JSON.stringify({version,filename,sha512:createHash('sha512').update(bytes).digest('base64'),size:bytes.length}));
  const key=createPrivateKey({key:dpapi(readFileSync(keyFile),'unprotect'),type:'pkcs8',format:'der'});
  const signature=sign(null,payload,key);
  const publicKey=JSON.parse(readFileSync(publicFile,'utf8').match(/=(".*");/)?.[1]??'null');
  if(!publicKey||!verify(null,payload,createPublicKey(publicKey),signature))throw Error('A chave pública não corresponde à chave de assinatura.');
  writeFileSync(path.join(releaseDir,'nebula-update-signature.json'),JSON.stringify({payload:payload.toString('base64'),signature:signature.toString('base64')}));
  console.log(`Manifesto da versão ${version} assinado.`);
}
