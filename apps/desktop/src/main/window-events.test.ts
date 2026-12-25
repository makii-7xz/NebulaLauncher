import {describe,expect,it,vi} from 'vitest';
import type {BrowserWindow} from 'electron';
import {sendWindowEvent} from './window-events';

describe('eventos durante fechamento',()=>{
  it('ignora janelas e conteúdos destruídos',()=>{
    const send=vi.fn();
    const window={isDestroyed:()=>true,webContents:{isDestroyed:()=>false,send}} as unknown as BrowserWindow;
    expect(sendWindowEvent(window,'social:event',{})).toBe(false);
    const closed={isDestroyed:()=>false,webContents:{isDestroyed:()=>true,send}} as unknown as BrowserWindow;
    expect(sendWindowEvent(closed,'social:event',{})).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
  it('entrega eventos para uma janela ativa',()=>{
    const send=vi.fn();
    const window={isDestroyed:()=>false,webContents:{isDestroyed:()=>false,send}} as unknown as BrowserWindow;
    expect(sendWindowEvent(window,'social:event',{})).toBe(true);
    expect(send).toHaveBeenCalledWith('social:event',{});
  });
});
