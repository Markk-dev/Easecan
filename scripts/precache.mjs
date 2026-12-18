/* After `next build`: writes the list of every file the app needs into out/sw.js, with a version made from their
   contents, so the first visit saves the whole app for offline use (pages, code, styles, fonts, the scanner's worker,
   the exam readers) and a new deploy replaces it in one go. Files the app does not use are left out. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const out = join(process.cwd(), 'out');
const skip = [/^fonts\//, /^sw\.js$/, /\.map$/, /^404/, /^_not-found\//, /(^|\/)404\.html$/];
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else { const rel = relative(out, p).split(sep).join('/'); if (!skip.some(r => r.test(rel))) files.push(rel); }
  }
})(out);
files.sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
// a page is fetched by its folder's address (trailingSlash: true): grade/index.html is /grade/
const urls = files.map(f => '/' + f.replace(/(^|\/)index\.html$/, '$1'));
const sw = join(out, 'sw.js');
const src = readFileSync(sw, 'utf8');
if (!/const VERSION = '[^']*';/.test(src) || !/const PRECACHE = \[[^\]]*\];/.test(src)) { console.error('precache: out/sw.js has no VERSION / PRECACHE lines to fill'); process.exit(1); }
const next = src
  .replace(/const VERSION = '[^']*';/, `const VERSION = 'easecan-${hash.digest('hex').slice(0, 12)}';`)
  .replace(/const PRECACHE = \[[^\]]*\];/, `const PRECACHE = ${JSON.stringify(urls)};`);
writeFileSync(sw, next);
const kb = files.reduce((s, f) => s + statSync(join(out, f)).size, 0) / 1024;
console.log(`precache: ${urls.length} files, ${kb.toFixed(0)} KB, saved for offline use`);
