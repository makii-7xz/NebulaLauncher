import {describe,expect,it} from 'vitest';
import {randomBytes} from 'node:crypto';
import {createMessageCipher} from './message-cipher';

describe('criptografia de mensagens em repouso',()=>{
  it('protege o texto e valida chave e conversa',()=>{
    const key=randomBytes(32),cipher=createMessageCipher(key);
    const a=cipher.seal('Olá, amigo','conversa-a'),b=cipher.seal('Olá, amigo','conversa-a');
    expect(a).not.toContain('Olá');expect(a).not.toBe(b);
    expect(createMessageCipher(key).open(a,'conversa-a')).toBe('Olá, amigo');
    expect(()=>cipher.open(a,'conversa-b')).toThrow();
    expect(()=>createMessageCipher(randomBytes(32)).open(a,'conversa-a')).toThrow();
  });
});
