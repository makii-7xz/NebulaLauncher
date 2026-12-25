import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
vi.mock('electron',()=>({safeStorage:{
  isEncryptionAvailable:()=>true,
  encryptString:(s:string)=>Buffer.from('protected:'+s),
  decryptString:(b:Buffer)=>b.toString().slice('protected:'.length)
}}));
import { PersonalAIProvider } from './personal-ai-provider';
import { unavailableAI } from './ai-provider';

const dirs:string[]=[];
afterEach(()=>{vi.unstubAllGlobals();for(const dir of dirs.splice(0))rmSync(dir,{recursive:true,force:true});});
describe('provedor pessoal',()=>{
  it('isola configurações por identidade e remove a chave',async()=>{
    const dir=mkdtempSync(path.join(tmpdir(),'nebula-ai-'));dirs.push(dir);
    const provider=new PersonalAIProvider(dir),transport=provider.transport(unavailableAI);
    expect(()=>provider.configure('a','curta')).toThrow();
    provider.configure('a','AQ.test_key_12345678901234567890');
    expect((await transport.status('a')).state).toBe('configured');
    expect((await transport.status('b')).state).toBe('unconfigured');
    provider.configure('a',null);
    expect((await transport.status('a')).state).toBe('unconfigured');
  });
  it('envia somente ao endpoint fixo e extrai texto',async()=>{
    const dir=mkdtempSync(path.join(tmpdir(),'nebula-ai-'));dirs.push(dir);
    const provider=new PersonalAIProvider(dir);
    provider.configure('a','test_key_12345678901234567890');
    const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'Resposta'}]}}]})});
    vi.stubGlobal('fetch',fetcher);
    const result=await provider.transport(unavailableAI).respond({owner:'a',messages:[{role:'user',content:'Olá'}],section:'home',signal:new AbortController().signal});
    expect(result).toBe('Resposta');
    expect(fetcher.mock.calls[0][0]).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\//);
  });
});
