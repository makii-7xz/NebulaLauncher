import { describe, expect, it } from 'vitest';
import { socialTransportError } from './social-errors';

describe('socialTransportError',()=>{
  it('explica que a API local de desenvolvimento está parada',()=>{
    expect(socialTransportError('http://127.0.0.1:4317',new TypeError('fetch failed')).message).toContain('não está em execução');
  });
  it('orienta a verificar o host da API quando a hospedagem falha',()=>{
    expect(socialTransportError('https://api.example.com',new TypeError('fetch failed')).message).toContain('api.example.com');
  });
  it('preserva erros HTTP e de validação',()=>{
    expect(socialTransportError('https://api.example.com',new Error('Sessão expirada.')).message).toBe('Sessão expirada.');
  });
});
