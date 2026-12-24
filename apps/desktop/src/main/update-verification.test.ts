import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {verifyUpdateManifest} from './update-verification';

describe('assinatura de atualização',()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const pub=publicKey.export({type:'spki',format:'pem'}).toString();
  const payload=Buffer.from(JSON.stringify({version:'0.1.5',filename:'NebulaLauncher-Setup-0.1.5.exe',sha512:createHash('sha512').update('test').digest('base64'),size:4}));
  const envelope={payload:payload.toString('base64'),signature:sign(null,payload,privateKey).toString('base64')};
  it('aceita manifesto autêntico da versão correta',()=>expect(verifyUpdateManifest(envelope,'0.1.5',pub).size).toBe(4));
  it('rejeita alterações e versões diferentes',()=>{
    expect(()=>verifyUpdateManifest({...envelope,payload:Buffer.from('alterado').toString('base64')},'0.1.5',pub)).toThrow();
    expect(()=>verifyUpdateManifest(envelope,'0.1.6',pub)).toThrow();
  });
});
