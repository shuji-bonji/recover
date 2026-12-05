/**
 * 読み方を変えても `openDocument` の答えが変わらないことを、コーパスで確かめる
 * （change byte-source、SPEC-RECOVER-DOCUMENT-004・XREF-WALK-002・003）。
 *
 * 各検体について、次を比べる:
 *   - 基準: --baseline に渡した recover（例: npm の 0.1.3）に `Uint8Array` を渡した答え
 *   - この版に `Uint8Array` を渡した答え
 *   - この版に、blockSize を変えた読み口を渡した答え
 * 比べるのは scope の全項目・版・origin・相互参照表・trailer・目録とページの木・全オブジェクト。
 *
 * 🔴 「この版の Uint8Array」と「この版の読み口」を比べるだけでは足りない。両方が同じ
 * 誤りを通ると答えがそろって変わり、差として出ない（手順 0 の最初の形がそうだった）。
 * 変更前の版を基準に置く。
 *
 * 使い方（先に `npm run build`）:
 *   node scripts/source-corpus.mjs --baseline <recover の dist/index.js> --dir <コーパス> [--dir …]
 *     [--block 7 --block 65536] [--sabotage]
 *
 * --sabotage は、読み口に渡すバイト列の末尾 4 KiB を 0 で埋める。差 0 件と言う計器が
 * 差を出せることを、先に確かめるためのもの。
 */

import { readFile, readdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readPageTree } from 'normativepdf';
import * as current from '../dist/index.js';

const args = process.argv.slice(2);
const all = (name) => args.flatMap((a, i) => (args[i - 1] === name ? [a] : []));
const baselinePath = all('--baseline')[0];
const dirs = all('--dir').map((d) => resolve(d));
const blocks = all('--block').map(Number);
if (blocks.length === 0) blocks.push(7, 65_536);
const sabotage = args.includes('--sabotage');
if (dirs.length === 0) {
  console.error('NG  --dir を 1 つ以上渡す');
  process.exit(2);
}
const baseline = baselinePath ? await import(pathToFileURL(resolve(baselinePath)).href) : null;

async function* walkPdfs(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walkPdfs(full);
    else if (entry.name.toLowerCase().endsWith('.pdf')) yield full;
  }
}

class Source {
  #bytes;
  constructor(bytes, size) {
    this.#bytes = bytes;
    this.blockSize = size;
  }
  get length() {
    return this.#bytes.length;
  }
  read(start, end) {
    const s = Math.max(0, Math.min(start, this.#bytes.length));
    const e = Math.max(s, Math.min(end, this.#bytes.length));
    return this.#bytes.subarray(s, e);
  }
}

function plain(o) {
  if (o instanceof Uint8Array) return Buffer.from(o).toString('hex');
  if (o instanceof Map) return [...o.entries()].map(([k, v]) => [k, plain(v)]);
  if (Array.isArray(o)) return o.map(plain);
  if (o !== null && typeof o === 'object') {
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, plain(v)]));
  }
  return o;
}

async function answer(recover, input) {
  let opened;
  try {
    opened = await recover.openDocument(input);
  } catch (error) {
    return JSON.stringify({ open: String(error) });
  }
  const { doc, scope } = opened;
  const objects = [];
  for (const [num, entry] of doc.xref) {
    if (entry.type !== 'in-use' && entry.type !== 'compressed') continue;
    try {
      const o = await doc.getObject(num, entry.type === 'in-use' ? entry.generation : 0);
      objects.push([num, plain(o)]);
    } catch (error) {
      objects.push([num, `throw ${String(error)}`]);
    }
  }
  let tree;
  try {
    const t = await readPageTree(doc);
    tree = { reached: t.reached, pages: t.pages.length };
  } catch (error) {
    tree = `throw ${String(error)}`;
  }
  return JSON.stringify(
    plain({
      scope,
      version: doc.version,
      headerVersion: doc.headerVersion,
      origin: doc.origin,
      xref: doc.xref,
      trailer: doc.trailer,
      chainStop: doc.chainStop,
      tree,
      objects,
    }),
  );
}

let total = 0;
const diffs = new Map();
const note = (label, file) => {
  const list = diffs.get(label) ?? [];
  list.push(file);
  diffs.set(label, list);
};
for (const dir of dirs) {
  for await (const file of walkPdfs(dir)) {
    total += 1;
    const name = relative(process.cwd(), file);
    const bytes = new Uint8Array(await readFile(file));
    const mine = await answer(current, bytes);
    if (baseline && (await answer(baseline, bytes)) !== mine) note('baseline vs Uint8Array', name);
    for (const size of blocks) {
      let served = bytes;
      if (sabotage) {
        served = bytes.slice();
        served.fill(0, Math.max(0, served.length - 4096));
      }
      if ((await answer(current, new Source(served, size))) !== mine) note(`Uint8Array vs blockSize ${size}`, name);
    }
    if (total % 500 === 0) console.error(`${total}…`);
  }
}

const labels = [...(baseline ? ['baseline vs Uint8Array'] : []), ...blocks.map((b) => `Uint8Array vs blockSize ${b}`)];
console.log(`${total} specimens${sabotage ? ' (sabotage)' : ''}${baseline ? `, baseline ${baselinePath}` : ''}`);
for (const label of labels) {
  const list = diffs.get(label) ?? [];
  console.log(`  ${label}: ${list.length} different`);
  for (const f of list.slice(0, 10)) console.log(`    DIFF ${f}`);
}
const any = [...diffs.values()].some((l) => l.length > 0);
process.exit(sabotage ? (any ? 0 : 1) : any ? 1 : 0);
