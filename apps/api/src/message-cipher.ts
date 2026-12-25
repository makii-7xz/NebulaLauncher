import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

const prefix='nebulaenc:v1:';

/** Authenticated encryption for stored message bodies. Keys stay on the server. */
export function createMessageCipher(key:Buffer){
  if(key.length!==32)throw Error('A chave de mensagens deve ter 32 bytes.');
  return {
    seal(body:string,conversation:string){
      if(!body)return body;
      const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
      cipher.setAAD(Buffer.from(conversation));
      const encrypted=Buffer.concat([cipher.update(body,'utf8'),cipher.final()]);
      return prefix+Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
    },
    open(body:string,conversation:string){
      if(!body.startsWith(prefix))return body;
      const bytes=Buffer.from(body.slice(prefix.length),'base64');
      if(bytes.length<29)throw Error('Mensagem criptografada inválida.');
      const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
      decipher.setAAD(Buffer.from(conversation));decipher.setAuthTag(bytes.subarray(12,28));
      return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8');
    }
  };
}
