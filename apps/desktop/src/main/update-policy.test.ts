import {describe,expect,it} from 'vitest';
import {updateMustWait} from './update-policy';

describe('instalação automática',()=>{
  it('permite instalar quando não há atividade',()=>expect(updateMustWait({game:false,recording:false,voice:false})).toBe(false));
  it.each(['game','recording','voice'] as const)('aguarda enquanto %s estiver ativo',key=>{
    expect(updateMustWait({game:false,recording:false,voice:false,[key]:true})).toBe(true);
  });
});
