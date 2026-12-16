// Compress and re-encode in the browser, removing embedded photo metadata.
export async function prepareProgramPhoto(file: File): Promise<string> {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('Choose a JPG, PNG, or WebP image.');
  if (file.size > 15 * 1024 * 1024) throw Error('Choose a photo smaller than 15 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('Could not open that image.'));image.src=url;});
    const scale=Math.min(1,1200/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('Could not prepare that image.');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.8,.68,.55,.42]){const data=canvas.toDataURL('image/jpeg',quality);if(data.length<=800000)return data;}
    throw Error('That photo is too detailed to upload. Try a smaller image.');
  } finally { URL.revokeObjectURL(url); }
}
