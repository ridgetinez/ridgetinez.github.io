import { gardenRandom } from '../public/garden.js';

// Small studies of Australian plants. Species determine the branching, leaf
// shape and floral structure. The date varies the pose within those constraints.
// References: NSW Flora Online (PlantNET) and Australian National Botanic Gardens.
const species = [
  ['Fuchsia heath', 'Epacris longiflora', heath],
  ['Golden wattle', 'Acacia pycnantha', wattle],
  ['Sydney boronia', 'Boronia ledifolia', boronia],
  ['Royal bluebell', 'Wahlenbergia gloriosa', bluebell],
  ['Flannel flower', 'Actinotus helianthi', flannel],
];

const round = n => +n.toFixed(2);
const path = (d, fill, stroke = 'none', width = 1) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const line = (d, colour, width = 1) => path(d,'none',colour,width);
const group = (x,y,angle,scale,body) =>
  `<g transform="translate(${round(x)} ${round(y)}) rotate(${round(angle)}) scale(${round(scale)})">${body}</g>`;
const circle = (x,y,r,fill) =>
  `<circle cx="${round(x)}" cy="${round(y)}" r="${round(r)}" fill="${fill}"/>`;
const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('');

export function renderDayFlower(day) {
  const seed = Math.floor(Date.parse(day)/86400000);
  const random = gardenRandom(seed);
  const [common, latin, draw] = species[(seed%species.length+species.length)%species.length];
  const range = (lo,hi) => lo+random()*(hi-lo);
  const id = 'plant-'+seed+'-';
  let defs = '';
  function pigment(name, colours, radial = false) {
    const kind = radial ? 'radialGradient' : 'linearGradient';
    const axis = radial ? 'cx="34%" cy="24%" r="78%"' : 'x1="0" y1="1" x2="0.22" y2="0"';
    defs += `<${kind} id="${id+name}" ${axis}>${colours.map((c,i)=>`<stop offset="${round(i/(colours.length-1))}" stop-color="${c}"/>`).join('')}</${kind}>`;
    return `url(#${id+name})`;
  }
  const green = pigment('leaf',['#405244','#678065','#95a17e']);
  const foliage = (x,y,angle,size,shape='slender') => {
    const edges = {
      slender:'M0 0Q-10 -17 3 -36Q6 -14 0 0Z',
      curved:'M0 0C-7 -25 3 -41 23 -52C12 -39 14 -17 0 0Z',
      oblong:'M0 0C-2 -9 -11 -13 -8 -23C-9 -32 -7 -40 -2 -40Q3 -40 3 -31C8 -24 2 -16 5 -12Z',
      narrow:'M0 0Q-6 -14 -2 -30Q5 -8 0 0Z',
    };
    const vein = shape==='curved' ? 'M0 0Q3 -32 21 -50' : 'M0 0Q-2 -14 0 -29';
    return group(x,y,angle,size,path(edges[shape],green,'#485f4e',.65)+line(vein,'#c8c59d',.85));
  };
  const mirrored = random()<.5;
  const art = draw({pigment, foliage, range});
  const name = `${common} · ${latin}`;
  return `<svg class="day-flower" xmlns="http://www.w3.org/2000/svg" width="44" height="48" viewBox="0 0 100 110" role="img" aria-label="${name}" focusable="false" stroke-linecap="round" stroke-linejoin="round"><title>${name}</title><defs>${defs}</defs><g transform="${mirrored?'translate(100 0) scale(-1 1) ':''}rotate(${round(range(-4,4))} 50 65)">${art}</g></svg>`;
}

// Sickle-shaped phyllodes and small spherical heads in an axillary raceme.
function wattle({pigment,foliage,range}) {
  const gold = pigment('gold',['#fff3a4','#f9cf43','#e7a414','#ab5e10'],true);
  const shoot = line('M28 106Q40 67 65 34L78 13M46 67Q42 49 23 32M57 45L54 25','#78643d',2.3);
  const leaves = foliage(34,89,range(-48,-36),1.28,'curved')+
    foliage(37,83,range(45,54),1.03,'curved')+foliage(53,52,range(-43,-36),.92,'curved');
  const heads = [[71,25,85,28],[73,20,73,10],[63,38,54,31],[60,42,74,47],
    [52,52,55,61],[39,48,24,53],[32,40,19,34],[45,62,33,68],[56,30,49,17]];
  return shoot+leaves+heads.map(([x,y,cx,cy])=>{
    const r = range(6.2,9);
    const fringe = repeat(17,i=>{
      const a=i*2.4, d=r*range(.78,.98);
      return circle(cx+Math.cos(a)*d,cy+Math.sin(a)*d,range(.75,1.5),i%3?'#e9aa19':'#f6d24e');
    });
    return line(`M${x} ${y}L${cx} ${cy}`,'#8f7934',1.4)+fringe+circle(cx,cy,r,gold)+
      repeat(7,i=>circle(cx+range(-4,3),cy+range(-4,3),range(.65,1.28),i%3?'#fff094':'#c98212'));
  }).join('');
}

// Red tubes attached singly at the upper leaf axils, fading to flared white tips.
function heath({pigment,foliage,range}) {
  const tube = pigment('tube',['#8f2733','#c94448','#ed7364','#a72a3b']);
  const twig = line('M20 105Q28 41 76 10','#77533d',2.9);
  const needles = repeat(26,i=>{
    const t=i/26;
    return foliage(20+16*t+40*t*t,105-128*t+33*t*t,
      i%2 ? range(-50,-9) : range(32,70),range(.38,.69),'narrow');
  });
  const bell = path('M-5 3Q-4 -4 0 -3Q5 -4 6 3L5 26Q0 30 -5 26Z',tube,'#9b3b3b',.72)+
    line('M-3 3L-3 25','#f49678',1.3)+line('M3 5L3 26','#a83141',1)+
    path('M-5 25Q0 26 5 25Q5 34 8 36L4 35L2 39L-1 36L-5 38L-5 35L-8 36Q-4 31 -5 25','#fff5dc','#af9270',1)+
    path('M-6 4L-4 -5L1 -1L5 -4L6 4L2 2L0 6L-3 2Z','#8b6449');
  return twig+needles+[[70,15,-19,.76],[55,29,-33,1.03],[43,45,-14,1.01],[32,61,-20,.84]]
    .map(([x,y,a,s])=>group(x,y,a+range(-6,6),s*range(.92,1.04),bell)).join('');
}

// Four rose-pink pointed petals with eight stamens, on a woody, leafy shoot.
function boronia({pigment,foliage,range}) {
  const pink = pigment('rose',['#8e3049','#ce5d79','#eda0ab','#f5c3c0']);
  function flower(x,y,angle,size) {
    const petals = repeat(4,i=>group(0,0,90*i+range(-5,5),range(.91,1.06),
      path('M0 1C-7 -2 -14 -11 -2 -25C5 -24 15 -7 0 1Z',pink,'#993e5e',.72)+
      line('M0 -3Q-2 -13 -2 -23M0 -4Q5 -12 3 -17M-2 -4Q-6 -9 -6 -15','#b74d6c',.64)));
    const centre = repeat(8,i=>group(0,0,i*45,1,line('M0 0L0 -6','#f7d698',1.6)+circle(0,-6,1.6,'#834138')));
    return group(x,y,angle,size,petals+centre+circle(0,0,3.5,'#b3ad59'));
  }
  return line('M48 105Q42 68 61 28M49 69L25 46M53 55L79 61','#7b5e44',2.5)+
    [[47,97,-51],[47,97,66],[46,80,-74],[46,80,41],[50,63,3],[54,49,-44],[67,56,47],[32,52,-64]]
      .map(([x,y,a])=>foliage(x,y,a+range(-7,7),range(.66,1.06))).join('')+
    flower(27,47,range(5,24),.82)+flower(77,60,range(-30,5),.64)+flower(60,27,range(22,58),1.06);
}

// Five joined, violet-blue lobes and a pale throat on a fine, bending stalk.
function bluebell({pigment,foliage,range}) {
  const violet = pigment('violet',['#dadffa','#999cdf','#676bc4','#48459c']);
  const stalk = line('M44 106C65 80 25 56 44 33M47 78Q51 44 76 44','#5b754d',1.95);
  const calyx = path('M-5 0Q-5 -15 0 -22Q7 -16 5 0L1 6Z',violet,'#575299',.8)+
    path('M0 7L-8 -5L-2 -2L0 -11L2 -2L7 -5Z','#58724b');
  const lobes = repeat(5,i=>group(0,0,72*i+range(-3,3),range(.95,1.08),
    path('M0 4L-9 -10Q-13 -19 -3 -29Q-1 -32 2 -28C10 -21 13 -14 8 -9Z',violet,'#474d98',.65)+
    line('M0 1Q-3 -13 0 -26M-1 0Q-1 -10 -7 -17M1 0Q1 -8 6 -16','#6563b4',.86)));
  const style = line('M0 0Q-5 -3 -4 -10','#493572',2.4)+line('M-4 -9l-2 -2M-4 -9l2 -3','#fff9ed',2.4);
  return stalk+foliage(47,99,range(-63,-49),1.01,'oblong')+foliage(49,84,55,.9,'oblong')+
    foliage(44,69,-61,.72,'oblong')+group(76,44,range(22,42),1,calyx)+
    group(43,33,range(-29,24),1,`<g transform="scale(1 ${round(range(.76,.98))})">${lobes+style}</g>`);
}

// A woolly head of tiny flowers ringed by cream, green-tipped bracts.
function flannel({pigment,range}) {
  const ivory = pigment('ivory',['#aba78d','#e9e3cf','#fef9eb','#eaebdb','#839371']);
  const disc = pigment('disc',['#e6d893','#bcaf66','#858453','#656344'],true);
  const leaves = repeat(3,i=>group(50,99-i*11,[-62,55,-35][i]+range(-7,7),[1,.9,.6][i],
    path('M0 0L-5 -12L-16 -20L-6 -18L-12 -32L-3 -25L0 -41L4 -24L14 -32L7 -16L15 -19L3 -10Z','#819684','#526a55',.8)+
    line('M0 -1L0 -32M0 -14L8 -22M0 -17L-8 -25','#d2d8be',1.1)));
  const n = Math.floor(range(11,16));
  const rays = repeat(n,i=>group(0,0,i*360/n+range(-4,4),range(.87,1.08),
    path('M-2 -6Q-12 -23 -1 -38C3 -41 11 -21 2 -6Z',ivory,'#90917d',1.05)+line('M0 -7Q-2 -17 0 -32','#c1bfa7',.8)));
  const florets = repeat(48,i=>circle(Math.sqrt(i)*1.5*Math.cos(i*2.4),Math.sqrt(i)*1.5*Math.sin(i*2.4),
    range(.65,1.35),['#f6e6ac','#908b51','#c6bc7c'][i%3]));
  return line('M48 106Q54 73 44 39','#73836e',3.4)+leaves+
    group(45,40,range(-22,22),1,`<g transform="scale(1 .84)">${rays+circle(0,0,11,disc)+florets}</g>`);
}
