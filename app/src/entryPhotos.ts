import type {EntryPhoto} from './types';

export async function prepareEntryPhoto(file:File):Promise<{photo:EntryPhoto;blob:Blob}>{
  if(!file.type.startsWith('image/'))throw new Error('Choose an image file.');
  if(file.size>20*1024*1024)throw new Error('Each photo must be smaller than 20 MB.');
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,2000/Math.max(bitmap.width,bitmap.height));
    const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d');if(!context)throw new Error('Image processing is unavailable.');
    context.drawImage(bitmap,0,0,width,height);
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(result=>result?resolve(result):reject(new Error('Could not process photo.')),'image/jpeg',0.85));
    return {photo:{id:crypto.randomUUID(),name:file.name,width,height,size:blob.size},blob};
  }finally{bitmap.close();}
}
