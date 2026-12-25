// Replaces hardcoded theme hex colors with CSS variables.
// Run from frontend/:  node tokenize-colors.mjs          (preview only)
//                      node tokenize-colors.mjs --write  (apply)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const map = {
  '172F46': 'primary', '203A52': 'primary-hover', '426B80': 'secondary',
  '4F817A': 'positive', 'F2F4F6': 'bg', 'F8F9FA': 'surface-subtle',
  '1D2939': 'text-strong', '344054': 'text', '667085': 'muted',
  'D8DEE5': 'border', 'E8ECF0': 'border-subtle', '875F1A': 'warning', '833B35': 'danger',
};
const re = new RegExp(`#(${Object.keys(map).join('|')})(?![0-9a-f])`, 'gi');
const write = process.argv.includes('--write');
let total = 0;

for (const name of readdirSync('src', { recursive: true })) {
  if (!/\.(jsx?|tsx?)$/.test(name)) continue;
  const file = join('src', name);
  let count = 0;
  const out = readFileSync(file, 'utf8').replace(re, (_, hex) => {
    count++;
    return `var(--color-${map[hex.toUpperCase()]})`;
  });
  if (!count) continue;
  total += count;
  console.log(`${file}: ${count}`);
  if (write) writeFileSync(file, out);
}
console.log(`${total} replacements ${write ? 'applied' : 'found (preview, nothing changed)'}`);