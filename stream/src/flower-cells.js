import sharp from 'sharp';
import { renderDayFlower } from './day-flower.js';

// Sample the botanical drawing once per date, at build time. Each little
// cell carries a wash of the plant's colour and a darker monospace mark.
const marks = [
  ['   ','   ',' . '],
  [' . ','   ',' . '],
  ['   ','...','   '],
  [' . ','...',' . '],
  ['. .',' . ','. .'],
  ['...','   ','...'],
];
export async function flowerCells(day) {
  const drawing = renderDayFlower(day);
  const cols = 17, rows = 19, w = 8, h = 9;
  const pixels = await sharp(Buffer.from(drawing),{density:240})
    .resize(cols,rows,{fit:'fill'}).ensureAlpha().raw().toBuffer();
  const width=cols*w, height=rows*h;
  const rgba = Buffer.alloc(width*height*4);
  for (let i=0;i<pixels.length;i+=4) {
    const alpha=pixels[i+3];
    if (alpha<34) continue;
    const col=(i/4)%cols, row=Math.floor(i/4/cols);
    const mark=marks[(col*13+row*7+Math.floor(pixels[i+1]/54))%marks.length];
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const at=4*((row*h+y)*width+col*w+x);
      const ink=mark[y-3]?.[x-2]==='.' ? .56 : 1;
      for(let c=0;c<3;c++) rgba[at+c]=pixels[i+c]*ink;
      rgba[at+3]=Math.min(255,alpha*1.65)*(x === w-1 || y === h-1 ? .37 : 1);
    }
  }
  const image=await sharp(rgba,{raw:{width,height,channels:4}}).webp({lossless:true}).toBuffer();
  const title=drawing.slice(0,drawing.indexOf('<defs>'));
  return `${title}<image width="100" height="110" preserveAspectRatio="none" href="data:image/webp;base64,${image.toString('base64')}"/></svg>`;
}
