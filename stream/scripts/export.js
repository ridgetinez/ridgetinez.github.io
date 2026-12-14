import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { projectRoot } from '../src/config.js';
import { exportVault } from '../src/vault.js';
import { exportAnkiOnly } from '../src/anki.js';

try {
  const { values, positionals } = parseArgs({ options:{ 'anki-date':{ type:'string' }, 'anki-only':{ type:'boolean' } }, allowPositionals:true });
  const vault = positionals[0] || process.env.RIDGE_VAULT;
  if (values['anki-only'] ? positionals.length : !vault || positionals.length > 1) {
    throw new Error('Usage: npm run export -- "/path/to/Obsidian vault" [--anki-date YYYY-MM-DD] or --anki-only --anki-date YYYY-MM-DD');
  }
  const ankiDate = values['anki-date'];
  const output = path.join(projectRoot,'content');
  let count;
  if (values['anki-only']) {
    count = await exportAnkiOnly(output,ankiDate);
  } else {
    const posts = await exportVault(vault,output,{ ankiDate });
    console.log(`Prepared ${posts.length} public entries in content/.`);
    if (ankiDate) {
      const snapshot = JSON.parse(await readFile(path.join(output,'posts.json'),'utf8'));
      count = snapshot.ankiDays[ankiDate].cards.length;
    }
  }
  if (ankiDate) console.log(`Found ${count} Anki ${count === 1 ? 'card' : 'cards'} created on ${ankiDate} in Sydney.`);
  console.log('Review git diff before committing. No files were pushed.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
