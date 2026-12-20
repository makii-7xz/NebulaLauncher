import { describe, expect, it } from 'vitest';
import { removeBackgroundColor } from './profile-image-tools';

describe('removeBackgroundColor',()=>{
  it('remove a cor amostrada, suaviza pixels próximos e mantém a arte distante',()=>{
    const rgba=new Uint8ClampedArray([255,255,255,255,245,245,245,255,30,80,190,255]);
    removeBackgroundColor(rgba,'#FFFFFF',1);
    expect(rgba[3]).toBe(0);expect(rgba[7]).toBeGreaterThan(0);expect(rgba[7]).toBeLessThan(255);expect(rgba[11]).toBe(255);
  });
  it('rejeita cor inválida',()=>expect(()=>removeBackgroundColor(new Uint8ClampedArray(4),'white',20)).toThrow('inválidos'));
});
