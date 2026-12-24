import {createHash,verify} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {updatePublicKey} from './update-public-key';

export function verifyUpdateManifest(envelope:unknown,version:string,publicKey=updatePublicKey){
  if(!/^\d+\.\d+\.\d+$/.test(version)||!envelope||typeof envelope!=='object')throw Error('Manifesto inválido.');
  const {payload,signature}=envelope as Record<string,unknown>;
  if(typeof payload!=='string'||payload.length>2048||typeof signature!=='string'||signature.length>128)throw Error('Manifesto inválido.');
  const bytes=Buffer.from(payload,'base64');
  if(!verify(null,bytes,publicKey,Buffer.from(signature,'base64')))throw Error('Assinatura da atualização inválida.');
  const data=JSON.parse(bytes.toString('utf8')) as {version:string;filename:string;sha512:string;size:number};
  if(data.version!==version||data.filename!==`NebulaLauncher-Setup-${version}.exe`||! /^[A-Za-z0-9+/]{86}==$/.test(data.sha512)||!Number.isSafeInteger(data.size)||data.size<=0)throw Error('Manifesto inválido.');
  return data;
}
export async function verifyDownloadedUpdate(version:string,file:string){
  if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Versão inválida.');
  const response=await fetch(`https://github.com/makii-7xz/NebulaLauncher/releases/download/v${version}/nebula-update-signature.json`,{signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Assinatura da release indisponível.');
  const text=await response.text();if(text.length>4096)throw Error('Manifesto inválido.');
  const manifest=verifyUpdateManifest(JSON.parse(text),version);
  if((await stat(file)).size!==manifest.size)throw Error('Tamanho da atualização inválido.');
  const hash=createHash('sha512');for await(const chunk of createReadStream(file))hash.update(chunk);
  if(hash.digest('base64')!==manifest.sha512)throw Error('Integridade da atualização inválida.');
}
