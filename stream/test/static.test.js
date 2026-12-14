import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, copyFile, symlink } from 'node:fs/promises';
import sharp from 'sharp';
import { exportVault } from '../src/vault.js';
import { exportAnkiOnly } from '../src/anki.js';
import { buildSite } from '../src/static.js';
import { loadSydneyWeather } from '../src/weather.js';
import { previewSite } from '../scripts/preview.js';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(),'ridge-static-'));
  const vault = path.join(root,'vault'), contentDir = path.join(root,'content'), outputDir = path.join(root,'site');
  await mkdir(path.join(vault,'Attachments'),{recursive:true});
  t.after(()=>rm(root,{recursive:true,force:true}));
  const note = async (name,body,properties = '') => writeFile(path.join(vault,name+'.md'),`---\nid: ${name}\ndate: 2026-10-24T08:00:00+11:00\npublish: true\ntags: [coffee]\n${properties}---\n${body}\n`);
  return {root,vault,contentDir,outputDir,note};
}

test('Obsidian export selects public notes, strips private properties/comments, normalises photos and preserves audio', async t => {
  const f = await fixture(t);
  const photo = await sharp({create:{width:20,height:10,channels:3,background:'#89806a'}}).jpeg().withMetadata().toBuffer();
  await writeFile(path.join(f.vault,'Attachments/photo.jpg'),photo);
  const audio = await readFile(new URL('../examples/reflection.m4a',import.meta.url));
  await writeFile(path.join(f.vault,'Attachments/voice.m4a'),audio);
  await writeFile(path.join(f.vault,'secret.md'),'---\npublish: false\n---\nPRIVATE SECRET');
  await f.note('coffee','15g / 250g. %% PRIVATE COMMENT %%\n\n![[Attachments/photo.jpg|Morning coffee]]\n\n![[Attachments/voice.m4a]]\n\n`[[not-a-link]]`\n\n```md\n![[not-a-file]]\n```\n\n$\\|x\\|$','private_property: DO NOT EXPORT\ntranscript: Unfinished thought.\n');
  const posts = await exportVault(f.vault,f.contentDir);
  assert.equal(posts.length,1);
  const json = await readFile(path.join(f.contentDir,'posts.json'),'utf8');
  for (const secret of ['PRIVATE SECRET','PRIVATE COMMENT','DO NOT EXPORT','private_property',f.vault]) assert.ok(!json.includes(secret));
  assert.match(posts[0].body,/`\[\[not-a-link\]\]`/);
  assert.match(posts[0].body,/!\[\[not-a-file\]\]/);
  const [image,voice] = posts[0].attachments;
  assert.equal(image.alt,'Morning coffee'); assert.equal(voice.transcript,'Unfinished thought.');
  assert.equal((await sharp(await readFile(path.join(f.contentDir,'media',image.filename))).metadata()).exif,undefined);
  assert.deepEqual(await readFile(path.join(f.contentDir,'media',voice.filename)),audio);
  assert.match(posts[0].created_at,/2026-10-23T21:00:00.000Z/);
  await buildSite({...f,siteURL:'https://example.github.io/ridge/'});
  const page = await readFile(path.join(f.outputDir,'index.html'),'utf8');
  assert.match(page,/<details class="transcript">/); assert.ok(!page.includes('<details class="transcript" open'));
  assert.match(page,/\/ridge\/media\/[a-f0-9]+\.m4a/);
  assert.match(page,/class="katex/);
});

test('private links, unsupported embeds, duplicate ids and malformed dates fail without replacing the last export', async t => {
  const f = await fixture(t);
  await f.note('good','public'); await exportVault(f.vault,f.contentDir);
  const original = await readFile(path.join(f.contentDir,'posts.json'),'utf8');
  await writeFile(path.join(f.vault,'secret.md'),'---\npublish: false\n---\nsecret');
  await f.note('good','[[secret]]');
  await assert.rejects(exportVault(f.vault,f.contentDir),/private/);
  assert.equal(await readFile(path.join(f.contentDir,'posts.json'),'utf8'),original);
  await f.note('good','![[secret]]'); await assert.rejects(exportVault(f.vault,f.contentDir),/not supported/);
  await f.note('good','public');
  await writeFile(path.join(f.vault,'bad.md'),'---\nid: good\ndate: 2026-10-24T08:00:00+11:00\npublish: true\n---\nSecond');
  await assert.rejects(exportVault(f.vault,f.contentDir),/same id/);
  await writeFile(path.join(f.vault,'bad.md'),'---\npublish: true\ndate: 2026-10-24\n---\nMissing timezone');
  await assert.rejects(exportVault(f.vault,f.contentDir),/timezone/);
  await rm(path.join(f.vault,'bad.md'));
  await f.note('good','not finished %% secret'); await assert.rejects(exportVault(f.vault,f.contentDir),/close the %%/);
  assert.equal(await readFile(path.join(f.contentDir,'posts.json'),'utf8'),original);
});

test('static build supports project paths, root domains, filters, pagination, backlinks and absolute RSS', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 32; index++) await f.note(`n-${index}`,index === 0 ? '[[n-1|Earlier recipe]]' : 'A daily note.');
  await f.note('unicode','A note.','');
  let source = await readFile(path.join(f.vault,'unicode.md'),'utf8');
  await writeFile(path.join(f.vault,'unicode.md'),source.replace('tags: [coffee]','tags: [café]'));
  await exportVault(f.vault,f.contentDir);
  await buildSite({...f,siteURL:'https://example.github.io/ridge/'});
  const html = await readFile(path.join(f.outputDir,'index.html'),'utf8');
  assert.match(html,/href="\/ridge\/page\/2\/"/); assert.match(html,/href="\/ridge\/tag\/coffee\/"/);
  assert.ok(!html.includes('composer')); assert.ok(!html.includes('csrf-token')); assert.ok(!html.includes('data-action='));
  assert.ok(!html.includes('/api/')); assert.ok(!html.includes('/assets/app.js'));
  const permalink = await readFile(path.join(f.outputDir,'p/n-1/index.html'),'utf8');
  assert.match(permalink,/class="backlinks"/); assert.match(permalink,/href="\/ridge\/p\/n-0\/"/);
  const feed = await readFile(path.join(f.outputDir,'feed.xml'),'utf8');
  assert.match(feed,/https:\/\/example.github.io\/ridge\/p\/n-1\//);
  assert.ok(!feed.includes('href=&quot;/p/'));
  assert.ok(!(await readdir(path.join(f.outputDir,'assets'))).includes('app.js'));
  const app = await previewSite({directory:f.outputDir,port:0,basePath:'/ridge'}); t.after(()=>app.close());
  for (const route of ['', 'page/2/', 'tag/coffee/page/2/', 'tag/caf%C3%A9/', 'p/n-0/', 'assets/styles.css', 'assets/fonts/inter-latin-wght-normal.woff2']) assert.equal((await fetch(app.url+route)).status,200,route);
  assert.equal((await fetch(app.url,{method:'POST',body:'no'})).status,405);
  for (const route of ['.env','api/posts','src/server.js','content/posts.json']) assert.equal((await fetch(app.url+route)).status,404,route);
  await buildSite({...f,siteURL:'https://ridge.example/'});
  assert.match(await readFile(path.join(f.outputDir,'index.html'),'utf8'),/href="\/tag\/coffee\/"/);
  assert.match(await readFile(path.join(f.outputDir,'feed.xml'),'utf8'),/https:\/\/ridge.example\/p\/n-0\//);
});

test('day headings share observed daytime weather and an explicitly published mood across feed views', async t => {
  const f = await fixture(t);
  await f.note('morning', 'First post.');
  await writeFile(path.join(f.vault,'evening.md'), '---\nid: evening\ndate: 2026-10-24T20:00:00+11:00\npublish: true\ntags: [walk]\nday_mood: "Slow & cosy <3"\n---\nSecond post.');
  await writeFile(path.join(f.vault,'wet.md'), '---\nid: wet\ndate: 2026-10-20T20:00:00+11:00\npublish: true\n---\nA rainy afternoon.');
  await writeFile(path.join(f.vault,'older.md'), '---\nid: older\ndate: 2026-10-15T20:00:00+11:00\npublish: true\n---\nAn older post.');
  await writeFile(path.join(f.vault,'private.md'), '---\npublish: false\nday_mood: Private mood\n---\nA private note.');
  await exportVault(f.vault,f.contentDir);
  const request = async url => {
    assert.equal(url.searchParams.get('station'), 'YSSY');
    assert.equal(url.searchParams.get('tz'), 'Australia/Sydney');
    assert.equal(url.searchParams.get('day2'), '25');
    return new Response([
      'station,valid,tmpc,gust,wxcodes,skyc1,skyc2,skyc3,skyc4',
      'YSSY,2026-10-20 15:00,17,,-SHRA,BKN,,,',
      'YSSY,2026-10-24 02:00,15,,-SHRA,BKN,,,',
      'YSSY,2026-10-24 09:00,16,,VCSH,FEW,BKN,,',
      'YSSY,2026-10-24 15:00,23,33,,NCD,,,',
    ].join('\n'));
  };
  await buildSite({
    ...f,
    loadWeather: days => loadSydneyWeather(days, { now: new Date('2026-10-23T23:00:00Z'), request }),
  });
  const flower = html => html.match(/<svg class="day-flower"[^>]*>[\s\S]*?<\/svg>/)?.[0];
  const flowers = [];
  const opening = await readFile(path.join(f.outputDir,'assets/garden-opening.css'),'utf8');
  assert.match(opening, /data:image\/webp;base64,/);
  for (const relative of ['index.html','tag/coffee/index.html','p/morning/index.html']) {
    const html = await readFile(path.join(f.outputDir,relative),'utf8');
    assert.match(html, /<link rel="stylesheet" media="screen and \(min-width:760px\)" href="[^"]*garden-opening\.css\?v=/);
    assert.match(html, /<body><div class="garden-opening" aria-hidden="true"><\/div>/);
    assert.equal(html.match(/<time datetime="2026-10-24">24 October 2026<\/time>/g)?.length, 1);
    const heading = html.match(/<header class="day-header">[\s\S]*?<\/header>/)?.[0];
    assert.match(flower(heading), /<image .*href="data:image\/webp;base64,/);
    flowers.push(flower(heading));
    assert.match(heading, /Sydney Airport<\/a>.*Cloudy → sunny.*15–23°C/);
    assert.match(heading, /Gusts <\/span>61 km\/h/);
    assert.doesNotMatch(heading, /Rain|Showers|forecast/i);
    assert.match(html, /Slow &amp; cosy &lt;3/);
    assert.doesNotMatch(html.match(/<footer>.*?<\/footer>/)?.[0], /Sydney|Mesonet|weather/);
    assert.doesNotMatch(html, /Private mood/);
  }
  assert.equal(new Set(flowers).size, 1);
  assert.match(await readFile(path.join(f.outputDir,'p/wet/index.html'),'utf8'), /Showers PM/);
  const older = await readFile(path.join(f.outputDir,'p/older/index.html'),'utf8');
  assert.match(older, /<time datetime="2026-10-15">15 October 2026<\/time>/);
  assert.ok(flower(older));
  assert.notEqual(flower(older), flowers[0]);
  assert.doesNotMatch(older, /class="day-(?:weather|mood)"/);
});

test('Anki cards and stats stay with the selected Sydney day across exports and builds', async t => {
  const f = await fixture(t);
  const older = '2026-10-23';
  const date = '2026-10-24';
  await f.note('morning', 'First post.', 'day_mood: Focused\n');
  await f.note('afternoon', 'Second post.');
  await writeFile(path.join(f.vault,'older.md'), `---\nid: older\ndate: ${older}T20:00:00+11:00\npublish: true\n---\nAn older post.`);
  const snapshot = () => readFile(path.join(f.contentDir,'posts.json'),'utf8').then(JSON.parse);
  const withAnki = (ankiDate, record) => exportVault(f.vault,f.contentDir,{
    ankiDate, readAnkiDay: async requested => { assert.equal(requested,ankiDate); return record; },
  });

  await withAnki(older,{ due:0, reviewed:2, cards:[] });
  const card = { front:String.raw`Find \(x\).`, back:'<script>Proof here.</script>' };
  await withAnki(date,{ due:5, reviewed:8, cards:[card] });
  await withAnki(date,{ reviewed:9, cards:[card] });
  const saved = await snapshot();
  assert.deepEqual(saved.ankiDays,{
    [date]:{ due:5, reviewed:9, cards:[card] },
    [older]:{ due:0, reviewed:2, cards:[] },
  });
  await assert.rejects(withAnki('2026-10-25',{ reviewed:0, cards:[] }),/selected Stream entry/);
  await assert.rejects(withAnki(date,{ reviewed:-1, cards:[] }),/Invalid Anki snapshot/);
  await exportVault(f.vault,f.contentDir);
  assert.deepEqual(await snapshot(),saved);

  const loadWeather = async () => new Map([[date,{ morning:'cloudy', afternoon:'sunny', low:15, high:23 }]]);
  await buildSite({...f,siteURL:'https://ridge.example/',loadWeather});
  const root = await readFile(path.join(f.outputDir,'index.html'),'utf8');
  assert.equal(root.match(/class="day-anki"/g).length,1);
  assert.match(root,/<svg class="day-flower".*<details class="day-anki"><summary class="day-context">.*Cloudy → sunny.*15–23°C.*class="day-anki-stats".*5 due.*9 reviewed.*class="anki-label".*1 card.*class="day-mood">.*Focused<\/span><\/summary><div class="anki-questions"><details class="day-anki-card">/);
  assert.match(root,/0 due.*2 reviewed.*<\/header><article/);
  assert.match(root,/<summary>.*class="katex".*<\/summary>/);
  assert.match(root,/&lt;script&gt;Proof here\.&lt;\/script&gt;/);
  assert.doesNotMatch(root,/<script>Proof here/);
  const permalink = await readFile(path.join(f.outputDir,'p/morning/index.html'),'utf8');
  assert.match(permalink,/<details class="day-anki"><summary class="day-context">.*5 due.*9 reviewed.*class="anki-label".*1 card.*<\/summary>.*class="day-anki-card".*<\/header>/);
});

test('one collapsed badge in the first day heading holds all its cards across page boundaries', async t => {
  const f = await fixture(t);
  const date = '2026-10-24';
  for (let i = 0; i <= 30; i++) {
    const minute = String(i).padStart(2,'0');
    await writeFile(path.join(f.vault,`p${minute}.md`),
      `---\nid: p${minute}\ndate: ${date}T08:${minute}:00+11:00\ntags: [coffee]\npublish: true\n---\nPost ${minute}`);
  }
  const card = (front, time) => ({ front, back:'Answer', created_at:`2026-10-23T${time}:00.000Z` });
  const cards = [card('Before breakfast','13:00'), card('At the break','21:01'),
    ...['A','B','C','D'].map(letter => card('Quiz '+letter,'22:00'))];
  const run = items => exportVault(f.vault, f.contentDir, {
    ankiDate:date, readAnkiDay:async () => ({reviewed:0,cards:items}),
  });
  await run(cards.map(item => ({...item, deck:'PRIVATE', id:123})));
  const snapshot = await readFile(path.join(f.contentDir,'posts.json'),'utf8');
  assert.deepEqual(JSON.parse(snapshot).ankiDays[date].cards,cards);
  await assert.rejects(run([card('Previous day','12:59')]),/Invalid Anki creation time/);
  assert.equal(await readFile(path.join(f.contentDir,'posts.json'),'utf8'),snapshot);
  await buildSite(f);
  const page = file => readFile(path.join(f.outputDir,file),'utf8');
  const first = await page('index.html'), second = await page('page/2/index.html');
  assert.equal(first.match(/class="anki-label"/g).length,1);
  assert.match(first,/<details class="day-anki"><summary class="day-context">.*class="anki-label".*6 cards.*<\/summary><div class="anki-questions">.*00:00<\/time>–.*09:00<\/time>.*Quiz A.*Quiz B.*Quiz C.*Quiz D.*At the break.*Before breakfast.*<\/header>.*id="entry-p30"/s);
  assert.doesNotMatch(first,/more cards?|<details[^>]*\bopen\b/);
  assert.doesNotMatch(second,/Before breakfast|At the break|anki-label/);
  assert.match(second,/id="entry-p00"/);
  assert.doesNotMatch(second,/Quiz A/);
  assert.doesNotMatch(await page('tag/coffee/index.html'),/Quiz A/);
  assert.doesNotMatch(await page('feed.xml'),/Quiz A/);
  assert.match(await page('p/p00/index.html'),/<details class="day-anki"><summary class="day-context">.*class="anki-label".*6 cards/);
});

test('cards can stand alone without a vault entry, survive re-export and render safe lists and fractions', async t => {
  const f = await fixture(t);
  await f.note('coffee','Morning coffee');
  await exportVault(f.vault,f.contentDir);
  const snapshot = () => readFile(path.join(f.contentDir,'posts.json'),'utf8').then(JSON.parse);
  const original = await snapshot();
  const date = '2026-10-25';
  const save = record => exportAnkiOnly(f.contentDir,date,async () => record);
  assert.equal(await save({reviewed:8,cards:[]}),0);
  assert.deepEqual(await snapshot(), original);
  const cards = [{front:'Rate of failure?',back:'- 1/MTTF\n- `<img>`',created_at:'2026-10-24T13:02:00.000Z'}];
  assert.equal(await save({reviewed:3,due:0,cards}),1);
  await save({reviewed:4,cards});
  await assert.rejects(save({reviewed:1,cards:[{front:''}]}), /Invalid Anki/);
  await exportVault(f.vault,f.contentDir);
  assert.deepEqual(await snapshot(),{...original,ankiDays:{[date]:{reviewed:4,due:0,cards}}});
  await buildSite(f);
  const root = await readFile(path.join(f.outputDir,'index.html'),'utf8');
  assert.match(root,/day-2026-10-25.*1 card.*00:02<\/time>.*Rate of failure\?.*<ul><li>.*class="katex".*<li><code>&lt;img&gt;<\/code><\/li><\/ul>.*day-2026-10-24/s);
  assert.deepEqual(await readdir(path.join(f.outputDir,'p')),['coffee']);
  assert.doesNotMatch(await readFile(path.join(f.outputDir,'feed.xml'),'utf8'),/Rate of failure/);
  assert.doesNotMatch(await readFile(path.join(f.outputDir,'tag/coffee/index.html'),'utf8'),/Rate of failure/);
});

test('Anki deck moves, reimports and repeated exports keep one copy of each face pair', async t => {
  const f = await fixture(t);
  await f.note('coffee','A cup.');
  const date = '2026-10-24', older = '2026-10-23';
  const original = {front:'Café noir',back:'Black coffee',created_at:'2026-10-23T00:00:00.000Z'};
  const moved = {...original,front:'Cafe\u0301  noir',back:'Black\ncoffee',created_at:'2026-10-24T00:01:00.000Z'};
  const different = {...moved,back:'Another answer'};
  const reversed = {...moved,front:original.back,back:original.front};
  await exportVault(f.vault,f.contentDir);
  const save = () => exportAnkiOnly(f.contentDir,older,async () => ({reviewed:3,cards:[original,original]}));
  assert.equal(await save(),1);
  const refresh = () => exportVault(f.vault,f.contentDir,{ankiDate:date,readAnkiDay:async () => ({
    reviewed:8,cards:[moved,different,{...different,created_at:'2026-10-24T01:00:00.000Z'},reversed],
  })});
  await refresh();
  const file = path.join(f.contentDir,'posts.json');
  const data = JSON.parse(await readFile(file,'utf8'));
  assert.deepEqual(data.ankiDays[older],{reviewed:3,cards:[original]});
  assert.deepEqual(data.ankiDays[date],{reviewed:8,cards:[different,reversed]});
  await refresh();
  assert.equal(await save(),1);
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),data);
  data.ankiDays[date].cards.push(moved);
  await writeFile(file,JSON.stringify(data));
  await buildSite(f);
  const page = await readFile(path.join(f.outputDir,'index.html'),'utf8');
  assert.equal(page.match(/class="day-anki-card"/g).length,3);
});

test('all tag names get distinct colours shared by filters, entries and permalinks', async t => {
  const f = await fixture(t);
  const tags = ['yoga', 'bouldering', 'cooking', 'geometry', 'math', 'rehab', 'custom-tag'];
  await f.note('colours','A note with manually chosen tags.');
  const filename = path.join(f.vault,'colours.md');
  await writeFile(filename,(await readFile(filename,'utf8')).replace('tags: [coffee]',`tags: [${tags.join(', ')}]`));
  await exportVault(f.vault,f.contentDir);
  await buildSite(f);
  const colours = (html, type) => new Map([...html.matchAll(new RegExp(`<a class="${type}" style="--tag-hue:([^\"]+)" href="/tag/([^\"]+)/"`,'g'))].map(([,hue,tag]) => [tag,hue]));
  const home = await readFile(path.join(f.outputDir,'index.html'),'utf8');
  const filters = colours(home,'filter');
  assert.equal(filters.size,tags.length);
  assert.equal(new Set(filters.values()).size,tags.length);
  assert.deepEqual(colours(home,'tag'),filters);
  const filtered = await readFile(path.join(f.outputDir,'tag/cooking/index.html'),'utf8');
  const permalink = await readFile(path.join(f.outputDir,'p/colours/index.html'),'utf8');
  assert.deepEqual(colours(filtered,'tag'),filters);
  assert.deepEqual(colours(permalink,'tag'),filters);
});

test('withdrawing a note removes its page and unreferenced media from the next complete build', async t => {
  const f = await fixture(t);
  await copyFile(new URL('../examples/coffee.jpg',import.meta.url),path.join(f.vault,'Attachments/photo.jpg'));
  await f.note('coffee','![[Attachments/photo.jpg]]');
  await exportVault(f.vault,f.contentDir); await buildSite(f);
  assert.equal((await readdir(path.join(f.outputDir,'media'))).length,1);
  await writeFile(path.join(f.vault,'coffee.md'),'---\npublish: false\n---\nprivate now');
  await exportVault(f.vault,f.contentDir); await buildSite(f);
  assert.equal((await readdir(path.join(f.outputDir,'media'))).length,0);
  await assert.rejects(readFile(path.join(f.outputDir,'p/coffee/index.html')),/ENOENT/);
  assert.match(await readFile(path.join(f.outputDir,'index.html'),'utf8'),/No posts yet/);
});

test('output guards and symlink handling protect the vault and unrelated directories', async t => {
  const f = await fixture(t);
  await f.note('safe','public');
  await assert.rejects(exportVault(f.vault,path.join(f.vault,'output')),/outside/);
  await mkdir(f.contentDir); await writeFile(path.join(f.contentDir,'valuable.txt'),'keep');
  await assert.rejects(exportVault(f.vault,f.contentDir),/unrecognised/);
  assert.equal(await readFile(path.join(f.contentDir,'valuable.txt'),'utf8'),'keep');
  await rm(f.contentDir,{recursive:true});
  await symlink(path.join(f.root,'outside.jpg'),path.join(f.vault,'Attachments/escape.jpg'));
  await f.note('safe','![[Attachments/escape.jpg]]');
  await assert.rejects(exportVault(f.vault,f.contentDir),/missing file/);
});
