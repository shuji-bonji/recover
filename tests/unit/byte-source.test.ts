/**
 * 読み口（normativepdf の ByteSource）から読む（change byte-source、pdf-reader-mcp#59 の段階 4）。
 *
 * 答えは読み方に依らない。既存の検体と、`/Prev 0` で切れた 3 リビジョンの検体を、
 * `Uint8Array` と blockSize 7・65,536 の読み口で開き、`scope` と全オブジェクトを比べる。
 *
 * XREF-WALK-003 は変更前にも通る（いまの振る舞いを固定する）。手順 0 の最初の形
 * —— 入口だけ末尾で決め、`startxref` の一覧を作らない —— にすると落ちる。
 */

import type { ByteSource, CosObject, WritableObject } from 'normativepdf';
import { readPageTree, writeFile } from 'normativepdf';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — 検体の組み立ては .mjs で、型宣言を持たない
import * as xrefSpec from '../../scripts/lib/xref-specimen-builder.mjs';
// @ts-expect-error — 検体の組み立ては .mjs で、型宣言を持たない
import * as streamSpec from '../../scripts/lib/xrefstream-specimen-builder.mjs';
import { openDocument } from '../../src/document.js';
import { walkXrefChain } from '../../src/xref-walk.js';

const { baseRevision, specimens, toBytes, xrefEntry } = xrefSpec;
const streamSpecimens = streamSpec.specimens;

const MIB = 1024 * 1024;

/** 求められた範囲を記録する読み口。保存場所を共有して返す（呼ぶ側が複製する約束）。 */
class RecordingSource implements ByteSource {
  readonly #bytes: Uint8Array;
  readonly blockSize: number | undefined;
  readonly reads: Array<readonly [number, number]> = [];

  constructor(bytes: Uint8Array, blockSize?: number) {
    this.#bytes = bytes;
    this.blockSize = blockSize;
  }

  get length(): number {
    return this.#bytes.length;
  }

  read(start: number, end: number): Uint8Array {
    const s = Math.max(0, Math.min(start, this.#bytes.length));
    const e = Math.max(s, Math.min(end, this.#bytes.length));
    this.reads.push([s, e]);
    return this.#bytes.subarray(s, e);
  }

  /** 読んだバイト数（重なりは 1 回と数える）。 */
  get bytesRead(): number {
    const sorted = [...this.reads].sort((a, b) => a[0] - b[0]);
    let total = 0;
    let end = -1;
    for (const [s, e] of sorted) {
      if (e <= end) continue;
      total += e - Math.max(s, end);
      end = e;
    }
    return total;
  }

  get wholeReads(): number {
    return this.reads.filter(([s, e]) => s === 0 && e === this.#bytes.length).length;
  }
}

function plain(o: unknown): unknown {
  if (o instanceof Uint8Array) return Array.from(o);
  if (o instanceof Map) return [...o.entries()].map(([k, v]) => [k, plain(v)]);
  if (Array.isArray(o)) return o.map(plain);
  if (o !== null && typeof o === 'object') {
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, plain(v)]));
  }
  return o;
}

async function answer(input: Uint8Array | ByteSource): Promise<unknown> {
  const { doc, scope } = await openDocument(input);
  const objects: Array<[number, unknown]> = [];
  for (const [num, entry] of doc.xref) {
    if (entry.type !== 'in-use' && entry.type !== 'compressed') continue;
    try {
      objects.push([
        num,
        plain(await doc.getObject(num, entry.type === 'in-use' ? entry.generation : 0)),
      ]);
    } catch (error) {
      objects.push([num, `throw ${String(error)}`]);
    }
  }
  const tree = await readPageTree(doc).catch((e: unknown) => `throw ${String(e)}`);
  return plain({
    scope,
    version: doc.version,
    origin: doc.origin,
    xref: doc.xref,
    trailer: doc.trailer,
    tree: typeof tree === 'string' ? tree : { reached: tree.reached, pages: tree.pages.length },
    objects,
  });
}

/** 条文どおりの増分更新を 1 本足した本文と、その節の位置。 */
function appendRevision(
  body: string,
  prev: string,
  side: number,
): { body: string; xrefAt: number } {
  const objAt = Buffer.byteLength(body, 'latin1');
  const updated = `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${side} ${side}] >>\nendobj\n`;
  const xrefAt = objAt + Buffer.byteLength(updated, 'latin1');
  return {
    body:
      body +
      updated +
      `xref\n0 1\n${xrefEntry(0, 65535, 'f')}3 1\n${xrefEntry(objAt, 0, 'n')}` +
      `trailer\n<< /Size 4 /Root 1 0 R /Prev ${prev} >>\nstartxref\n${xrefAt}\n%%EOF\n`,
    xrefAt,
  };
}

/** 3 リビジョン。2 本目は 1 本目に正しく繋がり、3 本目の `/Prev` は 0。 */
function prevZeroThreeRevisions(): Uint8Array {
  const first = baseRevision();
  const second = appendRevision(first.body, String(first.xrefAt), 300);
  const third = appendRevision(second.body, '0', 400);
  return toBytes(third.body);
}

/** 増分更新を 1 本持ち、最後の `startxref` の値だけがファイルの外を指す。 */
function lastStartxrefOutside(): Uint8Array {
  const first = baseRevision();
  const second = appendRevision(first.body, String(first.xrefAt), 300);
  return toBytes(
    second.body.replace(/startxref\n(\d+)\n%%EOF\n$/, 'startxref\n999999999\n%%EOF\n'),
  );
}

const dict = (entries: [string, CosObject][]): CosObject => ({
  kind: 'dict',
  entries: new Map(entries),
});
const ref = (n: number): CosObject => ({ kind: 'ref', objectNumber: n, generationNumber: 0 });
const nm = (v: string): CosObject => ({ kind: 'name', value: v });

/** 8 MiB の詰め物のストリームを持つ、条文どおりの文書。 */
function padded(): Uint8Array {
  const objects: WritableObject[] = [
    {
      objectNumber: 1,
      generationNumber: 0,
      object: dict([
        ['Type', nm('Catalog')],
        ['Pages', ref(2)],
      ]),
    },
    {
      objectNumber: 2,
      generationNumber: 0,
      object: dict([
        ['Type', nm('Pages')],
        ['Kids', { kind: 'array', items: [ref(3)] }],
        ['Count', { kind: 'integer', value: 1 }],
      ]),
    },
    {
      objectNumber: 3,
      generationNumber: 0,
      object: dict([
        ['Type', nm('Page')],
        ['Parent', ref(2)],
        ['Contents', ref(4)],
      ]),
    },
    {
      objectNumber: 4,
      generationNumber: 0,
      object: {
        kind: 'stream',
        dict: { kind: 'dict', entries: new Map() },
        raw: new Uint8Array(8 * MIB).fill(0x20),
      },
    },
  ];
  return writeFile(
    objects,
    { kind: 'dict', entries: new Map([['Root', ref(1)]]) },
    { version: '1.7' },
  );
}

const FIXTURES: Array<[string, () => Uint8Array]> = [
  ['complete', () => toBytes(specimens.complete())],
  ['cyclic', () => toBytes(specimens.cyclic())],
  ['malformed', () => toBytes(specimens.malformed())],
  ['unreadableTable', () => toBytes(specimens.unreadableTable())],
  ['xref stream, intact', () => streamSpecimens.intact()],
  ['xref stream, startxref outside', () => streamSpecimens.brokenStartxref()],
  ['xref stream, stream broken too', () => streamSpecimens.brokenStartxrefAndStream()],
  ['/Prev 0 after three revisions', prevZeroThreeRevisions],
  ['last startxref outside the file', lastStartxrefOutside],
];

describe('SPEC-RECOVER-DOCUMENT-004 openDocument は読み口を受け取り、Uint8Array と同じ答えを返す', () => {
  it('SPEC-RECOVER-DOCUMENT-004 読み口で開いた文書は Uint8Array で開いた文書と同じ', async () => {
    for (const [name, make] of FIXTURES) {
      const bytes = make();
      const expected = await answer(bytes);
      for (const blockSize of [7, 65_536]) {
        expect(
          await answer(new RecordingSource(bytes, blockSize)),
          `${name}, ${blockSize}`,
        ).toEqual(expected);
      }
    }
  });

  it('SPEC-RECOVER-DOCUMENT-004 壊れていない大きな文書では全体を読まない', async () => {
    const source = new RecordingSource(padded(), 65_536);
    const { doc, scope } = await openDocument(source);
    expect((await doc.getCatalog()).kind).toBe('dict');
    expect(scope.recovered).toBe(false);
    expect(source.bytesRead).toBeLessThan(MIB);
  });

  it('SPEC-RECOVER-DOCUMENT-004 壊れた文書では全体を 1 度だけ読む', async () => {
    // blockSize を検体より小さくしないと、1 回の塊読みが全体の読みと区別できない
    const source = new RecordingSource(toBytes(specimens.unreadableTable()), 7);
    const { scope } = await openDocument(source);
    expect(scope.reconstructed).toBe(true);
    expect(source.wholeReads).toBe(1);
  });
});

describe('SPEC-RECOVER-XREF-WALK-002 walkXrefChain は末尾の startxref を先に試す', () => {
  it('SPEC-RECOVER-XREF-WALK-002 壊れていない大きな文書では全体を走査しない', async () => {
    const source = new RecordingSource(padded(), 65_536);
    const chain = await walkXrefChain(source);
    expect(chain?.newestSectionUnreadable).toBe(false);
    expect(source.bytesRead).toBeLessThan(MIB);
  });

  it('SPEC-RECOVER-XREF-WALK-002 末尾の startxref が読めなければ、古い startxref を試す', async () => {
    const bytes = lastStartxrefOutside();
    const first = baseRevision();
    for (const input of [bytes, new RecordingSource(bytes, 7)]) {
      const chain = await walkXrefChain(input);
      expect(chain?.newestSectionUnreadable).toBe(true);
      expect(chain?.sections.map((s) => s.offset)).toEqual([first.xrefAt]);
    }
  });
});

describe('SPEC-RECOVER-XREF-WALK-003 チェーンが止まって読み進めるときは startxref を全部集める', () => {
  it('SPEC-RECOVER-XREF-WALK-003 /Prev 0 で切れた文書では、古い startxref から読み進める', async () => {
    const bytes = prevZeroThreeRevisions();
    for (const input of [bytes, new RecordingSource(bytes, 7)]) {
      const chain = await walkXrefChain(input, undefined, { continuePastStop: true });
      expect(chain?.stop.kind).toBe('prev-zero');
      expect(chain?.continuedPastStop).toBe(true);
      expect(chain?.sections).toHaveLength(3);
    }
  });
});
