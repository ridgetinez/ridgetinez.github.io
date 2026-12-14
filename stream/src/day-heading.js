import katex from 'katex';
import { escapeHTML as e } from './markdown.js';
import { renderDayFlower } from './day-flower.js';

const cloud = '<path class="sky-cloud" d="M4 9H3V7h2V5h3V3h5v2h3v2h2v4H4z"/>';
const sky = {
  sun: '<path class="sky-sun" d="M8 4h4v2h2v4h-2v2H8v-2H6V6h2zM9 0h2v2H9zm0 14h2v2H9zM2 7h2v2H2zm14 0h2v2h-2zM4 2h2v2H4zm10 0h2v2h-2zM4 12h2v2H4zm10 0h2v2h-2z"/>',
  mixed: '<path class="sky-sun" d="M6 0h2v2H6zM2 3h2v2H2zm4 0h4v2h2v4H5V5h1z"/>' + cloud,
  cloud,
  fog: cloud + '<path class="sky-water" d="M2 12h12v1H2zm4 3h12v1H6z"/>',
  rain: cloud + '<path class="sky-water" d="M5 12h2v2H5zm4 2h2v2H9zm4-2h2v2h-2z"/>',
  snow: cloud + '<path class="sky-cloud" d="M4 13h2v2H4zm6 1h2v2h-2zm5-2h2v2h-2z"/>',
  storm: cloud + '<path class="sky-sun" d="M10 9h4l-2 3h2l-5 4 1-4H8z"/>',
};

const conditions = {
  sunny:['sun', 'Sunny'], mixed:['mixed', 'Partly cloudy'], cloudy:['cloud', 'Cloudy'],
  fog:['fog', 'Fog'], drizzle:['rain', 'Drizzle'], rain:['rain', 'Rain'],
  showers:['rain', 'Showers'], snow:['snow', 'Snow'], storm:['storm', 'Thunderstorms'],
};

const windMark = `<svg class="day-sky" width="15" height="12" viewBox="0 0 15 12" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
  <path class="sky-cloud" d="M0 4h9V2h1v3H0zm3 3h10V5h1v3H3zm-2 3h7v1H1z"/>
</svg>`;

function renderWeather(weather) {
  if (!weather) return '';
  const { low, high, gust, morning, afternoon } = weather;
  const temperatures = Number.isFinite(low) && Number.isFinite(high)
    ? `<span class="day-stat" title="Temperature range across station readings">${low === high ? Math.round(low) : `${Math.round(low)}–${Math.round(high)}`}°C</span>` : '';
  const am = conditions[morning], pm = conditions[afternoon];
  let condition = '';
  if (am || pm) {
    const changes = am && pm && morning !== afternoon;
    const [icon, label] = am || pm;
    const graphic = changes && icon === 'cloud' && pm[0] === 'sun' ? 'mixed' : icon;
    const description = changes ? `${label} → ${pm[1].toLowerCase()}` : label + (am && pm ? '' : am ? ' AM' : ' PM');
    condition = `<span class="day-stat" title="Observed daytime conditions, 6 am to 7 pm"><svg class="day-sky" width="20" height="16" viewBox="0 0 20 16" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${sky[graphic]}</svg>${description}</span>`;
  }
  const wind = gust >= 60 ? `<span class="day-stat day-gust" title="Peak observed wind gust">${windMark}<span class="day-visually-hidden">Gusts </span>${Math.round(gust)} km/h</span>` : '';
  if (!temperatures && !condition && !wind) return '';
  return `<span class="day-weather"><a class="day-place" href="https://mesonet.agron.iastate.edu/sites/site.php?network=AU__ASOS&amp;station=YSSY" title="Sydney Airport observations via Iowa Environmental Mesonet">Sydney Airport</a>${condition}${temperatures}${wind}</span>`;
}

function renderAnkiStats(anki) {
  if (!anki) return '';
  const due = anki.due === undefined ? '' :
    `<span class="day-stat" title="Cards due when this day was exported, including overdue cards">${anki.due} due</span>`;
  return `<span class="day-anki-stats"><span class="day-anki-name">Anki</span>${due}<span class="day-stat" title="Card answers recorded on this Sydney date">${anki.reviewed} reviewed</span></span>`;
}

export function renderDayHeading(day, date, weather, mood, anki) {
  const details = renderWeather(weather) + renderAnkiStats(anki) +
    (mood ? `<span class="day-mood"><span class="day-visually-hidden">Mood: </span>${e(mood)}</span>` : '');
  return `<header class="day-header"><h2 class="day-heading">${renderDayFlower(day)}<time datetime="${e(day)}">${e(date)}</time></h2>${details ? `<div class="day-context">${details}</div>` : ''}</header>`;
}

// Typeset short typed calculations without altering the source or interpreting
// HTML. Keep dates, URLs and longer chains of slashes as literal text.
function cardProse(text) {
  return e(text)
    .replace(/(?<=[\dA-Z)]) \* (?=[\dA-Za-z])/g,' × ')
    .replace(/(\d) (hours?|minutes?|days?|years?|disks?|drives?|failures?)\b/g,'$1&nbsp;$2')
    .replace(/(?<![\w./])([0-9]{1,6}) *\/ *([0-9]{1,6}|[A-Z]{2,8})(?![\w/]|\.\d)/g,
      (_,top,bottom) => katex.renderToString(`\\frac{${top}}{\\mathrm{${bottom}}}`, {trust:false}));
}

function renderCardFace(text) {
  const math = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|(?<!\\)\$(?![\s$])([^\n$]+?)(?<![\s\\])\$|`([^`\n]+)`/g;
  let markup = '', start = 0;
  for (const match of text.matchAll(math)) {
    const [, inline, block, doubleDollar, singleDollar, code] = match;
    markup += cardProse(text.slice(start, match.index));
    start = match.index + match[0].length;
    if (code) {
      markup += `<code>${e(code)}</code>`;
      continue;
    }
    try {
      markup += katex.renderToString(inline ?? block ?? doubleDollar ?? singleDollar, {
        displayMode:block !== undefined || doubleDollar !== undefined,
        trust:false, throwOnError:true, maxExpand:1000, maxSize:20,
      });
    } catch { markup += e(match[0]); }
    if (/^[,.;:!?)]/.test(text.slice(start))) markup += '&#8288;';
  }
  return markup + cardProse(text.slice(start));
}

function renderAnswer(text) {
  const lines = text.split('\n');
  const bullets = lines.every(line => /^[-•] /.test(line));
  const numbered = lines.every((line,i) => line.startsWith(`${i+1}. `));
  if (bullets || numbered) {
    const tag = bullets ? 'ul' : 'ol';
    const items = lines.map(line => `<li>${renderCardFace(line.slice(line.indexOf(' ') + 1))}</li>`);
    return `<${tag}>${items.join('')}</${tag}>`;
  }
  if (/\\\[|\$\$/.test(text)) return renderCardFace(text);
  return lines.map(line => `<p>${renderCardFace(line)}</p>`).join('');
}

const cardClock = new Intl.DateTimeFormat('en-AU', { hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Australia/Sydney' });

function renderCard({ front, back }) {
  return back ?
    `<details class="day-anki-card"><summary><span class="day-anki-face">${renderCardFace(front)}</span></summary><div class="day-anki-face day-anki-answer">${renderAnswer(back)}</div></details>` :
    `<div class="day-anki-card day-anki-front"><span class="day-anki-face">${renderCardFace(front)}</span></div>`;
}

export function renderDayCards(cards, { collapsed = false } = {}) {
  if (!cards?.length) return '';
  const label = `${cards.length} Anki ${cards.length === 1 ? 'card' : 'cards'}`;
  if (collapsed) {
    return `<section class="day-anki"><details class="anki-more"><summary>${label} from this day</summary>${cards.map(renderCard).join('')}</details></section>`;
  }
  const newest = cards[0].created_at, oldest = cards.at(-1).created_at;
  const clock = at => `<time datetime="${e(at)}">${cardClock.format(new Date(at))}</time>`;
  const range = newest && oldest ? (oldest === newest ? clock(newest) : `${clock(oldest)}–${clock(newest)}`) : '';
  const extra = cards.length - 3;
  const more = extra > 0 ? `<details class="anki-more"><summary>${extra} more ${extra === 1 ? 'card' : 'cards'}</summary>${cards.slice(3).map(renderCard).join('')}</details>` : '';
  return `<section class="day-anki"><h3 class="entry-meta">${range ? `<span class="entry-time">${range}</span>` : ''}<span class="anki-label">${label}</span></h3>${cards.slice(0,3).map(renderCard).join('')}${more}</section>`;
}
