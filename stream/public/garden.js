import {mountGardenOffThread} from './garden-host.js?v=2';
import {createGardenPair} from './garden-gl.js';
// Top-down foliage, sampled into coloured cells. Each leaf is a small spring:
// wind moves it gently; a passing pointer displaces it, then it settles back.
const TAU = Math.PI * 2;
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

export const PATCH_HEIGHT = 440;
export const GARDEN_PROFILES = [
  { name:'gleam', leaves:['#8ca58a','#628871','#40715f','#254e44'], flowers:['#ed9737','#e87d26','#ba461d','#82371f'], vein:'#b8d0b8', bunch:.7, size:1, mottled:false },
  { name:'alaska', leaves:['#a0b28c','#789568','#517953','#345b45'], flowers:['#efb457','#e08a35','#be5528','#7e3527'], vein:'#bfd2b4', bunch:1.1, size:.84, mottled:true },
  { name:'empress', leaves:['#718d88','#4c746b','#2b504a','#193d38'], flowers:['#d87c61','#b95042','#87352f','#4b2825'], vein:'#9ebbb0', bunch:1, size:.92, mottled:false },
  { name:'peach-melba', leaves:['#99ad7c','#79985e','#507445','#31583d'], flowers:['#efdfab','#e4c67c','#c06c3c','#793929'], vein:'#c5d5a9', bunch:1.05, size:.82, mottled:false },
  { name:'black-velvet', leaves:['#839b83','#5f8267','#3a604e','#224336'], flowers:['#be8473','#95534f','#673638','#39292d'], vein:'#b0c4a6', bunch:1.15, size:.85, mottled:false },
  { name:'vesuvius', leaves:['#a0b690','#739a77','#48765c','#2e5744'], flowers:['#edb28a','#dd9468','#bb5836','#762f29'], vein:'#c2d3b1', bunch:.8, size:1.1, mottled:false }
];

export function gardenRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let n = value;
    n = Math.imul(n ^ n >>> 15, n | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

// Integer coordinates identify patches, not a growing list of stored plants.
// Revisiting a coordinate regenerates the same traits, even a million rows on.
export function gardenPatch(side, index, seed = 271026) {
  if (!['left','right'].includes(side) || !Number.isSafeInteger(index) || index < 0) throw new Error('Invalid garden coordinate.');
  const random = gardenRandom(Math.imul(index + 1, 2654435761) ^ (side === 'left' ? 0x9e3779b9 : 0x85ebca6b) ^ seed);
  const early = side === 'left' ? [0,1,3,5] : [0,2,4,1];
  const profileIndex = index < early.length ? early[index] : Math.floor(random()*GARDEN_PROFILES.length);
  const profile = GARDEN_PROFILES[profileIndex];
  const bunch = profile.bunch * (.83 + random()*.34);
  const count = 3 + Math.floor(random() * (bunch > 1 ? 3 : 2));
  const members = [];
  const add = (kind, x, y, scale) => {
    const memberSeed = Math.floor(random()*4294967296);
    members.push({ id:`${side}-${index}-${members.length}`, kind, x, y, scale, turn:(random()-.5)*1.5, phase:random()*TAU,
      seed:memberSeed, profile:profileIndex, variant:Math.floor(random()*3), lobes:6+Math.floor(random()*4), ripple:.012+random()*.035, oval:.86+random()*.14 });
  };
  for (let i=0;i<count;i++) add('leaf', .08+random()*.38, (random()-.5)*(250/bunch)+65, profile.size*(.65+random()*.57));
  const blooms = index === 0 ? 1 : 1 + (random()>.64 ? 1 : 0);
  for (let i=0;i<blooms;i++) add('nasturtium', .58+random()*.2, -74+(random()-.5)*120, .72+random()*.34);
  return {side,index,profile:profileIndex,name:profile.name,bunch,members};
}

export function visibleGardenBands(offset, height, origin) {
  return [Math.max(0,Math.floor((offset-origin-340)/PATCH_HEIGHT)), Math.max(0,Math.ceil((offset+height-origin+340)/PATCH_HEIGHT))];
}

export function createGardenCache(create, limit = 48) {
  const entries = new Map();
  return {
    get(key, traits) {
      const value = entries.has(key) ? entries.get(key) : create(traits);
      if (!value) return null;
      entries.delete(key); entries.set(key,value);
      while (entries.size > limit) entries.delete(entries.keys().next().value);
      return value;
    },
    get size() { return entries.size; }
  };
}

function drawLeaf(ctx, radius, traits) {
  const {variant} = traits, profile = GARDEN_PROFILES[traits.profile];
  const random = gardenRandom(traits.seed);
  const edge = angle => {
    const r = radius * (1 + traits.ripple * Math.cos(angle * traits.lobes + variant * .7)
      + .018 * Math.sin(angle * 3 - variant) + .055 * Math.sin(angle + variant));
    return [Math.cos(angle) * r * (variant === 1 ? .94 : 1),
      Math.sin(angle) * r * traits.oval];
  };
  const outline = new Path2D();
  for (let i = 0; i <= 120; i++) {
    const point = edge(i / 120 * TAU);
    if (!i) outline.moveTo(...point); else outline.lineTo(...point);
  }
  outline.closePath();
  const body = ctx.createRadialGradient(-58, -60, 0, 8, 32, 215);
  body.addColorStop(0, profile.leaves[0]);
  body.addColorStop(.36, profile.leaves[1]);
  body.addColorStop(.73, profile.leaves[2]);
  body.addColorStop(1, profile.leaves[3]);
  ctx.fillStyle = body;
  ctx.shadowColor = 'rgba(9, 23, 16, .36)';
  ctx.shadowBlur = 10; ctx.shadowOffsetY = 7;
  ctx.fill(outline);
  ctx.shadowColor = 'transparent'; ctx.shadowOffsetY = 0;
  ctx.save(); ctx.clip(outline);

  if (profile.mottled) {
    // Cream sectors and irregular patches, rather than uniform white noise.
    for(let patch=0;patch<8;patch++) {
      const angle = random()*TAU, distance = radius*(.28+random()*.65);
      ctx.save(); ctx.translate(Math.cos(angle)*distance,Math.sin(angle)*distance); ctx.rotate(angle);
      ctx.fillStyle = patch%2 ? '#dedfc0' : '#bfcda7';
      ctx.beginPath();
      const length=18+random()*37, breadth=9+random()*22;
      for(let point=0;point<=28;point++) {
        const a=point/28*TAU, wobble=1+.2*Math.sin(a*3+patch);
        const x=Math.cos(a)*length*wobble, y=Math.sin(a)*breadth*wobble;
        if(!point)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.fill(); ctx.restore();
    }
  }

  const centre = [-14 + variant * 5, 15 - variant * 3];
  for (let vein = 0; vein < 9; vein++) {
    const angle = vein * TAU / 9 + .13 + .07 * Math.sin(vein * 2.4 + variant);
    const end = edge(angle);
    const bow = Math.sin(vein * 2 + variant) * 13;
    ctx.beginPath(); ctx.moveTo(...centre);
    ctx.bezierCurveTo(centre[0] + end[0] * .24 + bow, centre[1] + end[1] * .22,
      end[0] * .65 + bow, end[1] * .66, ...end);
    ctx.strokeStyle = profile.vein + 'bd';
    ctx.lineWidth = 4.5 + Math.sin(vein) * .8;
    ctx.stroke();
    for (let branch = 0; branch < 3; branch++) {
      const t = .34 + branch * .19;
      for (const side of [-1, 1]) {
        const a = angle + side * (.22 + branch * .025);
        const tip = edge(a);
        ctx.beginPath();
        ctx.moveTo(centre[0] + (end[0] - centre[0]) * t + bow * .4,
          centre[1] + (end[1] - centre[1]) * t);
        ctx.quadraticCurveTo(tip[0] * (t + .09), tip[1] * (t + .09),
          tip[0] * Math.min(.98, t + .27), tip[1] * Math.min(.98, t + .27));
        ctx.strokeStyle = 'rgba(157, 188, 158, .27)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }
  ctx.fillStyle = '#bfd0b4';
  ctx.beginPath(); ctx.ellipse(...centre, 4, 3, -.3, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#71957a';
  ctx.lineWidth = 1.6;
  ctx.stroke(outline);
}

function drawNasturtium(ctx, traits) {
  const palette = GARDEN_PROFILES[traits.profile].flowers;
  // Three smaller lower petals and two broad upper fans, rather than a
  // rotational rosette. Their red veins converge on an off-centre throat.
  const petals = [
    { path:'M-14 8 C-38-24-101-50-133-10 C-158 19-130 59-93 76 C-47 98-28 47-8 18Z', tip:[-124, 22] },
    { path:'M-7 17 C-35 24-100 41-95 101 C-93 143-40 158-7 127 C13 108 18 66 11 31Z', tip:[-51, 132] },
    { path:'M17 14 C48 11 113-2 133 48 C155 96 111 140 74 132 C34 126 25 72 8 31Z', tip:[108, 101] },
    { path:'M-4 3 C-25-29-105-18-122-72 C-133-88-130-112-112-121 C-101-142-77-145-58-132 C-39-140-12-121-7-100 C10-74 19-39 13-8 C9 3 3 8-4 3Z', tip:[-67,-128], fan:true },
    { path:'M5-2 C10-40 11-119 68-140 C89-150 107-145 116-130 C145-128 158-99 139-64 C122-23 75-3 24 13 C12 12 7 7 5-2Z', tip:[89,-126], fan:true }
  ];
  for (const { path, tip, fan } of petals) {
    const outline = new Path2D(path);
    const colour = ctx.createLinearGradient(0, 6, ...tip);
    colour.addColorStop(0, palette[3]);
    colour.addColorStop(.23, palette[2]);
    colour.addColorStop(.65, palette[1]);
    colour.addColorStop(1, palette[0]);
    ctx.fillStyle = colour;
    ctx.shadowColor = 'rgba(92, 37, 17, .36)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 3;
    ctx.fill(outline);
    ctx.shadowColor = 'transparent'; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(141, 55, 22, .4)'; ctx.lineWidth = 3;
    ctx.stroke(outline);
    ctx.save(); ctx.clip(outline);
    for (let vein = -4; vein <= 4; vein++) {
      ctx.beginPath(); ctx.moveTo(vein * 1.2, 3);
      const ex = tip[0] + vein * (fan ? 12 : 7), ey = tip[1] + Math.abs(vein) * 4;
      ctx.bezierCurveTo(ex * .23 + Math.sin(vein) * 4, ey * .28,
        ex * .68 + Math.sin(vein * 2) * 6, ey * .64, ex, ey);
      ctx.strokeStyle = fan ? 'rgba(130, 39, 20, .65)' : 'rgba(170, 77, 24, .26)';
      ctx.lineWidth = fan ? 3.8 : 2;
      ctx.stroke();
    }
    ctx.restore();
  }
  const throat = ctx.createLinearGradient(0, -23, 6, 29);
  throat.addColorStop(0, '#522b1b');
  throat.addColorStop(.5, '#71401c');
  throat.addColorStop(1, '#af6424');
  ctx.fillStyle = throat;
  ctx.fill(new Path2D('M-18-9 C-9-26 16-24 28-9 C33 3 20 6 13 22 C-1 34-13 10-18-9Z'));
  for (let i = 0; i < 7; i++) {
    const x = -15 + i * 4.5, y = 28 + Math.sin(i * 1.3) * 7;
    ctx.beginPath(); ctx.moveTo(-5 + i * 2, -3);
    ctx.quadraticCurveTo(x - 4, 18, x, y);
    ctx.lineWidth = 2.4; ctx.strokeStyle = '#d3b16b'; ctx.stroke();
    ctx.fillStyle = '#b58e3d';
    ctx.beginPath(); ctx.ellipse(x, y, 2.2, 1.7, -.5, 0, TAU); ctx.fill();
  }
}

export function createGardenTexture(traits, requestedSize) {
  const bitmapSize=typeof document==='undefined'?192:384, rasterScale=bitmapSize/384;
  const canvas=typeof document==='undefined'?new OffscreenCanvas(bitmapSize,bitmapSize):document.createElement('canvas');
  canvas.width=canvas.height=bitmapSize;
  const raw=canvas.getContext('2d',{willReadFrequently:true});
  if(!raw)return null;
  raw.scale(rasterScale,rasterScale);
  // Preserve world-space geometry and shadow extents while supersampling at
  // twice the common 96px texture size instead of four times that size.
  const ctx=rasterScale===1?raw:new Proxy(raw,{
    get(target,key){const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;},
    set(target,key,value){target[key]=['shadowBlur','shadowOffsetX','shadowOffsetY'].includes(key)?value*rasterScale:value;return true;}
  });
  const radius = 156;
  ctx.translate(192, 192);

  if (traits.kind === 'leaf') {
    drawLeaf(ctx, radius, traits);
  } else {
    drawNasturtium(ctx, traits);
  }
  // Filter the drawing before sampling cells. Thin veins otherwise alias
  // into disconnected bright dots, especially in the narrower side gutters.
  const levels = (requestedSize ? [requestedSize] : [64, 96, 128, 192]).map(size => {
    const filtered = typeof document === 'undefined' ? new OffscreenCanvas(size,size) : document.createElement('canvas');
    filtered.width = filtered.height = size;
    const filter = filtered.getContext('2d', { willReadFrequently:true });
    filter.imageSmoothingQuality = 'high';
    filter.drawImage(canvas, 0, 0, size, size);
    return { data:filter.getImageData(0, 0, size, size).data, size, radius:radius * size / 384 };
  });
  return { levels };
}

export function mountGarden(runtime=globalThis) {
  const {document,window,navigator,Worker,ResizeObserver}=runtime;
  const matchMedia=query=>runtime.matchMedia(query);
  const requestAnimationFrame=callback=>runtime.requestAnimationFrame(callback);
  const cancelAnimationFrame=id=>runtime.cancelAnimationFrame(id);
  const performance=runtime.performance;
  const useFallback=()=>runtime.onFallback?runtime.onFallback():import('./garden-2d.js?v=2');
  const profileMetrics=document.documentElement.hasAttribute('data-garden-metrics');
  const canvas = document.createElement('canvas'),rightCanvas=document.createElement('canvas');
  let painter;
  try {painter=createGardenPair(canvas,rightCanvas);}catch(error){console.warn('Garden GPU renderer unavailable:',error);}
  if (!painter) {useFallback();return;}
  const textures = new Map();
  const workers=[];
  try {for(let index=0;index<Math.min(4,Math.max(1,(navigator.hardwareConcurrency||4)-1));index++)workers.push({worker:new Worker(new URL('./garden-worker.js',import.meta.url),{type:'module'}),key:null});}
  catch {workers?.forEach(slot=>slot.worker.terminate());painter.dispose();useFallback();return;}
  let pending=[],disposed=false,painted=false;
  const inFlight=new Set();
  const textureSize=item=>[64,96,128,192].find(size=>size>=384/(156/item.radius*8.5*.7))||192;
  const textureKey=item=>`${item.id}:${textureSize(item)}`;
  function prepare(){
    if(disposed||document.hidden||!room.matches)return;
    for(const slot of workers){
      if(slot.key)continue;
      while(pending.length){const item=pending.shift(),key=textureKey(item);if(textures.has(key)||inFlight.has(key))continue;
        slot.key=key;inFlight.add(key);slot.worker.postMessage({key,item,size:textureSize(item)});break;}
    }
  }
  function fallback(){if(disposed)return;disposed=true;workers.forEach(slot=>slot.worker.terminate());cancelAnimationFrame(raf);observer.disconnect();painter.dispose();scene.remove();useFallback();}
  for(const surface of [canvas,rightCanvas])surface.addEventListener('webglcontextlost',event=>{event.preventDefault();fallback();},{once:true});
  for(const slot of workers){
    slot.worker.onerror=fallback;
    slot.worker.onmessage=({data})=>{if(disposed)return;if(profileMetrics)scene.dataset.textureMs=String(data.elapsedMs);slot.key=null;inFlight.delete(data.key);textures.delete(data.key);textures.set(data.key,data.artwork);
      while(textures.size>512)textures.delete(textures.keys().next().value);prepare();if(motion.matches&&!document.hidden&&room.matches)draw();};
  }
  const scene = document.createElement('div');
  scene.className = 'margin-garden';
  scene.dataset.renderer = 'webgl2';
  scene.setAttribute('aria-hidden', 'true');
  canvas.className = rightCanvas.className = 'garden-canopy';
  scene.append(canvas,rightCanvas);
  document.body.append(scene);

  const room = matchMedia('(min-width: 760px)');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x:-1000, y:-1000, vx:0, vy:0, at:0, active:false };
  const cellW = 8.5, cellH = 9.5;
  const glyphs = '.,:;=+x%#';
  let items = [], width = 0, height = 0, gutter = 0, raf = 0, last = 0, time = 0;
  let activeBands = '', offset = window.scrollY;

  function syncWorld(force = false) {
    offset = window.scrollY;
    const origin = height * .78;
    const [first,lastBand] = visibleGardenBands(offset,height,origin);
    const bands = `${first}:${lastBand}`;
    if (force || bands !== activeBands) {
      const previous = new Map(items.map(item => [item.id,item]));
      const span = Math.min(330,gutter), next = [];
      for(let index=first;index<=lastBand;index++) for(const side of ['left','right']) {
        for(const traits of gardenPatch(side,index).members) {
          const leaf = traits.kind === 'leaf';
          const radius = Math.min(leaf ? 172 : 78,span*(leaf ? .65 : .34))*traits.scale;
          const lateral = Math.min(span*traits.x,Math.max(-span*.15,gutter-radius*1.18-15));
          const x = side === 'left' ? lateral : width-lateral;
          const rootX = side === 'left' ? span*.19 : width-span*.19;
          const old = previous.get(traits.id);
          next.push({...traits, x, radius, rootX, rootWorldY:origin+index*PATCH_HEIGHT+145,
            worldY:origin+index*PATCH_HEIGHT+traits.y,
            dx:old?.dx||0,dy:old?.dy||0,vx:old?.vx||0,vy:old?.vy||0,rotation:old?.rotation||0,spin:old?.spin||0});
        }
      }
      items = next.sort((a,b) => (a.kind === 'leaf' ? 0 : 1)-(b.kind === 'leaf' ? 0 : 1) || a.worldY-b.worldY);
      activeBands = bands;
      // Prepare unchanged, per-coordinate artwork ahead of either scroll direction.
      const jobs=[...items];
      for(let index=Math.max(0,first-4);index<=lastBand+4;index++)if(index<first||index>lastBand)for(const side of ['left','right'])for(const traits of gardenPatch(side,index).members){
        const leaf=traits.kind==='leaf';jobs.push({...traits,radius:Math.min(leaf?172:78,span*(leaf?.65:.34))*traits.scale,worldY:origin+index*PATCH_HEIGHT+traits.y});
      }
      pending=jobs.filter(item=>!textures.has(textureKey(item))&&!inFlight.has(textureKey(item)))
        .sort((a,b)=>Math.abs(a.worldY-offset-height/2)-Math.abs(b.worldY-offset-height/2));prepare();
    }
    for(const item of items) item.y = item.worldY-offset;
  }

  function textureFor(item) {
    return textures.get(textureKey(item));
  }

  function layout() {
    if(disposed)return;
    ({ width, height } = scene.getBoundingClientRect());
    gutter = Math.max(0, (width - 480) / 2 - 26);
    syncWorld(true);
    const dpr = Math.min(runtime.devicePixelRatio || 1, 2);
    painter.resize(width,height,dpr);
  }

  function step(dt) {
    pointer.vx *= Math.exp(-dt * 7);
    pointer.vy *= Math.exp(-dt * 7);
    for (const item of items) {
      const dx = item.x + item.dx - pointer.x, dy = item.y + item.dy - pointer.y;
      const distance = Math.hypot(dx, dy), reach = item.radius * 1.4 + 24;
      const touch = pointer.active ? Math.pow(Math.max(0, 1 - distance / reach), 2) : 0;
      const wind = Math.sin(time * .46 + item.phase) + Math.sin(time * .79 + item.phase * 2) * .32;
      const tx = wind * 3.2 + touch * (dx / Math.max(distance, 1) * 19 + pointer.vx * .027);
      const ty = Math.cos(time * .39 + item.phase) * 2.4 + touch * (dy / Math.max(distance, 1) * 15 + pointer.vy * .024);
      const turn = wind * .022 + touch * clamp(pointer.vx * .00012 + dx * .0003, -.15, .15);
      item.vx += ((tx - item.dx) * 24 - item.vx * 7.5) * dt;
      item.vy += ((ty - item.dy) * 24 - item.vy * 7.5) * dt;
      item.spin += ((turn - item.rotation) * 20 - item.spin * 7) * dt;
      item.dx = clamp(item.dx + item.vx * dt, -26, 26);
      item.dy = clamp(item.dy + item.vy * dt, -24, 24);
      item.rotation += item.spin * dt;
    }
  }

  function draw() {
    painter.begin(gutter);
    let visiblePlants=0,readyPlants=0;
    // Pedicels emerge from behind the canopy. Their tips follow the moving
    // flowers, while the roots continue out of frame rather than forming an
    // upright plant silhouette.
    for (const item of items.filter(item => item.kind === 'nasturtium')) {
      const side = item.x < width / 2 ? 1 : -1;
      const span = Math.min(330, gutter);
      if(item.y+item.radius<0 || item.y-item.radius>height)continue;
      const root = [item.rootX,item.rootWorldY-offset];
      const bend = [side === 1 ? span * .72 : width - span * .72, root[1]-8];
      const tip = [item.x + item.dx, item.y + item.dy];
      const neck = [tip[0] + side * 30, tip[1] + 70];
      const cells = new Set();
      for (let i = 0; i <= 220; i++) {
        const t = i / 220, u = 1 - t;
        const x = u ** 3 * root[0] + 3 * u * u * t * bend[0] + 3 * u * t * t * neck[0] + t ** 3 * tip[0];
        const y = u ** 3 * root[1] + 3 * u * u * t * bend[1] + 3 * u * t * t * neck[1] + t ** 3 * tip[1];
        const col = Math.floor(x / cellW), row = Math.floor(y / cellH);
        const key = `${col},${row}`;
        if (cells.has(key)) continue;
        cells.add(key);
        const colour=GARDEN_PROFILES[item.profile].leaves[t>.75?1:2];
        painter.cell(col*cellW,row*cellH,parseInt(colour.slice(1,3),16),parseInt(colour.slice(3,5),16),parseInt(colour.slice(5,7),16),1,side===1?9:10,.42,2);
      }
    }
    for (const item of items) {
      if(item.y+item.radius*1.3<0 || item.y-item.radius*1.3>height)continue;
      visiblePlants++;const artwork=textureFor(item);
      if(!artwork)continue;readyPlants++;
      const desired = 384 / (156 / item.radius * cellW * .7);
      const texture = artwork.levels.find(level => level.size >= desired) || artwork.levels.at(-1);
      const x = item.x + item.dx, y = item.y + item.dy;
      const turn = item.turn + item.rotation, cos = Math.cos(turn), sin = Math.sin(turn);
      const reach = item.radius * 1.24;
      const x0 = Math.max(0, Math.floor((x - reach) / cellW));
      const x1 = Math.min(Math.ceil(width / cellW), Math.ceil((x + reach) / cellW));
      const y0 = Math.max(0, Math.floor((y - reach) / cellH));
      const y1 = Math.min(Math.ceil(height / cellH), Math.ceil((y + reach) / cellH));
      const scale = texture.radius / item.radius;
      for (let row = y0; row < y1; row++) {
        const ry=(row+.5)*cellH-y;
        const flex=motion.matches?0:Math.sin(ry/item.radius*2+time*.8+item.phase)*1.2;
        for (let col = x0; col < x1; col++) {
          if(col*cellW>=gutter && (col+1)*cellW<=width-gutter)continue;
          const px = (col + .5) * cellW, py = (row + .5) * cellH;
          const rx = px - x;
          const u = Math.floor((rx * cos + ry * sin + flex) * scale + texture.size / 2);
          const v = Math.floor((-rx * sin + ry * cos) * scale + texture.size / 2);
          if (u < 0 || v < 0 || u >= texture.size || v >= texture.size) continue;
          const index = (v * texture.size + u) * 4, data = texture.data;
          const alpha = data[index + 3] / 255;
          if (alpha < .06) continue;
          const r = data[index], g = data[index + 1], b = data[index + 2];
          const leaf = item.kind.startsWith('leaf');
          // The colour belongs to the whole cell. The character is a quieter
          // second layer, rather than the only carrier of the silhouette.
          // Interiors are opaque. Only the silhouette's antialiasing and
          // cast shadow blend; an overlapping leaf cannot show through.
          const opacity = alpha > .95 ? 1 : alpha;
          const luminance = (r * .2126 + g * .7152 + b * .0722) / 255;
          const grain = ((col * 13 + row * 7) % 19) / 19;
          const glyph = Math.floor(clamp(luminance * .67 + grain * .3, 0, .99) * glyphs.length);
          painter.cell(col*cellW,row*cellH,r,g,b,opacity,glyph,alpha*(leaf?.47:.56),leaf?0:1);
        }
      }
    }
    const cells=painter.flush();
    // Don't reveal bare stems or individual leaves while the texture
    // workers are still preparing the visible plants in either margin.
    if(!painted && visiblePlants>0 && readyPlants===visiblePlants){
      painted=true;
      if(runtime.onPainted)runtime.onPainted();
      else scene.dataset.painted='';
    }
    if(profileMetrics){scene.dataset.cells=String(cells);scene.dataset.plants=String(visiblePlants);scene.dataset.ready=String(readyPlants);}
  }

  function frame(now) {
    if(disposed)return;
    const dt = Math.min((now - last) / 1000, .04);
    last = now; time += dt;
    syncWorld(); step(dt);
    draw();
    raf = requestAnimationFrame(frame);
  }
  function update() {
    if(disposed)return;
    cancelAnimationFrame(raf);
    raf = 0;
    if (!room.matches || document.hidden) return;
    syncWorld(true);
    if (motion.matches) {
      items.forEach(item => { item.dx = item.dy = item.vx = item.vy = item.rotation = item.spin = 0; });
    }
    draw();
    if (!motion.matches) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  window.addEventListener('scroll',() => {
    if(disposed || !room.matches || document.hidden || !motion.matches || raf)return;
    raf=requestAnimationFrame(()=>{raf=0;if(disposed)return;syncWorld();draw();});
  },{passive:true});
  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || motion.matches || !room.matches) return;
    const now = performance.now(), dt = Math.max((now - pointer.at) / 1000, .016);
    pointer.vx = pointer.active ? clamp((event.clientX - pointer.x) / dt, -1400, 1400) : 0;
    pointer.vy = pointer.active ? clamp((event.clientY - pointer.y) / dt, -1400, 1400) : 0;
    pointer.x = event.clientX; pointer.y = event.clientY; pointer.at = now; pointer.active = true;
  }, { passive:true });
  const release = () => { pointer.active = false; pointer.vx = pointer.vy = 0; };
  document.documentElement.addEventListener('pointerleave', release);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { release(); update(); });
  window.addEventListener('pagehide', () => {cancelAnimationFrame(raf);raf=0;});
  window.addEventListener('pageshow', update);
  [room, motion].forEach(query => query.addEventListener('change', () => { release(); update(); }));
  const observer=new ResizeObserver(() => {layout();update();});observer.observe(scene);
  layout(); update();
}

if(typeof document!=='undefined'){
  if(document.documentElement.hasAttribute('data-garden-direct')||!mountGardenOffThread(()=>mountGarden()))mountGarden();
}
