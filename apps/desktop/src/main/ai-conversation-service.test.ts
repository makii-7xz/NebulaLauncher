import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import initSqlJs from 'sql.js';
import { AIConversationService } from './ai-conversation-service';
import { searchKnowledge } from '../../../../packages/shared/src/ai-knowledge';

describe('NebulaIA local',()=>{
  let sql:Awaited<ReturnType<typeof initSqlJs>>;
  let db:InstanceType<Awaited<ReturnType<typeof initSqlJs>>['Database']>;
  let service:AIConversationService;
  let saved:Uint8Array;
  beforeEach(async()=>{
    vi.stubEnv('NLAUNCHER_GEMINI_ENABLED','');
    sql=await initSqlJs();db=new sql.Database();
    service=new AIConversationService(db,()=>{saved=db.export();});service.initialize();
  });
  afterEach(()=>{db.close();vi.unstubAllEnvs();vi.unstubAllGlobals();});
  it('isola contas, valida entradas e preserva histórico após reabrir',async()=>{
    const conversation=service.create('alice');
    expect(()=>service.messages('bob',conversation.id)).toThrow();
    expect(()=>service.delete('bob',conversation.id)).toThrow();
    await expect(service.send('alice',conversation.id,'','library',false)).rejects.toThrow();
    const result=await service.send('alice',conversation.id,'Como adicionar jogo?','library',false);
    expect(result.matches[0].id).toBe('library');expect(result.reply).toBeUndefined();
    const restored=new sql.Database(saved);
    try{
      const next=new AIConversationService(restored,()=>{});next.initialize();
      expect(next.messages('alice',conversation.id)[0].content).toBe('Como adicionar jogo?');
      expect(next.conversations('bob')).toEqual([]);
    }finally{restored.close();}
    service.clear('alice');expect(service.conversations('alice')).toEqual([]);
  });
  it('não chama o provedor sem consentimento e só envia após autorização',async()=>{
    const respond=vi.fn(async()=> 'Resposta de teste');
    service=new AIConversationService(db,()=>{},{status:async()=>({state:'configured',provider:'Gemini',model:'gemini-test'}),respond});
    const c=service.create('alice');
    await service.send('alice',c.id,'Biblioteca','library',false);
    expect(respond).not.toHaveBeenCalled();
    const result=await service.send('alice',c.id,'Como abrir jogos?','library',true);
    expect(respond).toHaveBeenCalledTimes(1);expect(result.reply?.role).toBe('assistant');
    expect(service.messages('alice',c.id)).toHaveLength(3);
  });
  it('não inventa documentação para consultas desconhecidas',()=>{
    expect(searchKnowledge('zxqvplm','home')).toEqual([]);
  });
});
