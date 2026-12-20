export function removeBackgroundColor(pixels:Uint8ClampedArray,hex:string,tolerance:number):Uint8ClampedArray {
  if(!/^#[0-9a-f]{6}$/i.test(hex)||pixels.length%4!==0)throw new Error('Cor ou dados da imagem inválidos.');
  const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16),limit=Math.max(0,Math.min(100,tolerance))*4.41,softEdge=36;
  for(let i=0;i<pixels.length;i+=4){const dr=pixels[i]-r,dg=pixels[i+1]-g,db=pixels[i+2]-b,d=Math.sqrt(dr*dr+dg*dg+db*db);if(d<=limit)pixels[i+3]=0;else if(d<limit+softEdge)pixels[i+3]=Math.round(pixels[i+3]*(d-limit)/softEdge);}
  return pixels;
}

export async function removeBackgroundFromImage(url:string,hex:string,tolerance:number):Promise<string>{
  const image=new Image();image.src=url;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth>8192||image.naturalHeight>8192||image.naturalWidth*image.naturalHeight>32_000_000)throw new Error('Esta imagem é grande demais para processar com segurança.');
  const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('Não foi possível preparar a imagem.');
  ctx.drawImage(image,0,0);const frame=ctx.getImageData(0,0,canvas.width,canvas.height);removeBackgroundColor(frame.data,hex,tolerance);ctx.putImageData(frame,0,0);return canvas.toDataURL('image/png');
}
