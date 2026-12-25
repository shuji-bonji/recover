/**
 * `scope.afterEof` —— 最後の `%%EOF` より後ろにあるバイトと `N G obj` の数
 * （change bytes-after-eof、pdf-reader-mcp#151）。
 *
 * 増分更新（§7.5.6）の途中で切れたファイルは、最後の `startxref` が前の版のものに
 * なるので、前の版としてそのまま読める。`recovered` も `chainStop` も壊れていない
 * 文書と同じ値になる。違いが出るのは「読んだ版の `%%EOF` の後ろに何があるか」だけで、
 * それをここで固定する。
 *
 * 空振り検査の対は、条文どおりの文書と、増分更新が完結している文書（どちらも 0・0）。
 */

import type { ByteSource } from 'normativepdf';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — 検体の組み立ては .mjs で、型宣言を持たない
import * as xrefSpec from '../../scripts/lib/xref-specimen-builder.mjs';
// @ts-expect-error — 検体の組み立ては .mjs で、型宣言を持たない
import * as streamSpec from '../../scripts/lib/xrefstream-specimen-builder.mjs';
import { openDocument, toReadingScope } from '../../src/document.js';

const { baseRevision, specimens, toBytes, withUpdate } = xrefSpec;

const MIB = 1024 * 1024;
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');
const size = (s: string): number => Buffer.byteLength(s, 'latin1');

/** 求められた範囲を記録する読み口。 */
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
}

/** 増分更新が 1 つ完結している文書（相互参照表の形）。 */
const complete = (): string => withUpdate(String(baseRevision().xrefAt));

/** 足した分の 2 つ目の `startxref` より前で切る。`keep` は足した分のうち残すバイト数。 */
function cutTable(keep: number): { bytes: Uint8Array; added: string } {
  const first: string = baseRevision().body;
  const whole = complete();
  const added = whole.slice(first.length, first.length + keep);
  return { bytes: toBytes(first + added), added };
}

/** 相互参照ストリームの形の文書に、途中で切れた増分を足す。 */
function cutStream(): { bytes: Uint8Array; added: string } {
  const first = text(streamSpec.specimens.intact());
  const added =
    '\n6 0 obj\n<< /Type /Annot /Subtype /Text /Rect [0 0 10 10] >>\nendobj\n' +
    '7 0 obj\n<< /Type /XRef /Size 8 /W [1 2 1] /Index [6 2] /Root 2 0 R /Prev 1 /Length 8 >>\nstream\nabc';
  return { bytes: toBytes(first + added), added };
}

/** `%%EOF` と行末の後ろに、オブジェクトでないバイトがある文書。 */
const withSomeData = (): Uint8Array => toBytes(`${baseRevision().body}SomeData`);

/** 最後の `%%EOF` だけが無い文書。 */
const withoutFinalEof = (): Uint8Array => toBytes(complete().replace(/%%EOF\n$/, ''));

/** 表を組み直す文書の `%%EOF` の後ろに、`N G obj` を 1 つ書き足す。 */
const rebuiltWithTail = (): Uint8Array =>
  toBytes(`${specimens.unreadableTable()}9 0 obj\n<< /Type /Annot >>\nendobj\n`);

const FIXTURES: Array<[string, () => Uint8Array]> = [
  ['complete', () => toBytes(baseRevision().body)],
  ['complete update', () => toBytes(complete())],
  ['cut table', () => cutTable(40).bytes],
  ['cut stream', () => cutStream().bytes],
  ['some data', withSomeData],
  ['no final %%EOF', withoutFinalEof],
  ['rebuilt with tail', rebuiltWithTail],
];

describe('DocumentScope.afterEof — 最後の %%EOF より後ろ', () => {
  it('SPEC-RECOVER-DOCUMENT-005 条文どおりの文書では bytes も objects も 0', async () => {
    const one = await openDocument(toBytes(baseRevision().body));
    const two = await openDocument(toBytes(complete()));
    expect(one.scope.afterEof).toEqual({ bytes: 0, objects: 0 });
    expect(two.scope.afterEof).toEqual({ bytes: 0, objects: 0 });
    // 相互参照ストリームの形（`%%EOF` の後ろに行末も無い）
    const stream = await openDocument(streamSpec.specimens.intact());
    expect(stream.scope.afterEof).toEqual({ bytes: 0, objects: 0 });
  });

  it('SPEC-RECOVER-DOCUMENT-005 増分更新の途中で切れた文書では objects が 1 以上', async () => {
    // 表の形。足した分は `3 0 obj …` で始まる。40 バイト残すと定義が 1 つ始まっている
    const table = cutTable(40);
    const t = (await openDocument(table.bytes)).scope;
    expect(t.afterEof).toEqual({ bytes: size(table.added), objects: 1 });
    expect(t.recovered).toBe(false);
    expect(t.chainStop.kind).toBe('complete');

    // 足した分の相互参照表の途中（2 つ目の `startxref` の手前）で切っても同じ
    const whole = complete();
    const keep = whole.lastIndexOf('startxref') - baseRevision().body.length;
    const late = cutTable(keep);
    const l = (await openDocument(late.bytes)).scope;
    expect(l.afterEof).toEqual({ bytes: size(late.added), objects: 1 });
    expect(l.recovered).toBe(false);

    // 相互参照ストリームの形。1 つ目の `%%EOF` の直後の行末は数えない
    const stream = cutStream();
    const s = (await openDocument(stream.bytes)).scope;
    expect(s.afterEof).toEqual({ bytes: size(stream.added) - 1, objects: 2 });
    expect(s.recovered).toBe(false);
    expect(s.chainStop.kind).toBe('complete');
  });

  it('SPEC-RECOVER-DOCUMENT-005 オブジェクトでないバイトが後ろにある文書では bytes だけが正', async () => {
    const { scope } = await openDocument(withSomeData());
    expect(scope.afterEof).toEqual({ bytes: 8, objects: 0 });
  });

  it('SPEC-RECOVER-DOCUMENT-005 最後の startxref の後ろに %%EOF が無い文書では null', async () => {
    const { scope } = await openDocument(withoutFinalEof());
    expect(scope.afterEof).toBeNull();
  });

  it('SPEC-RECOVER-DOCUMENT-005 表を組み直した文書でも同じ起点で数える', async () => {
    const { scope } = await openDocument(rebuiltWithTail());
    expect(scope.reconstructed).toBe(true);
    expect(scope.afterEof?.objects).toBe(1);
    // 対: 書き足していない同じ文書は 0
    const plain = await openDocument(toBytes(specimens.unreadableTable()));
    expect(plain.scope.afterEof).toEqual({ bytes: 0, objects: 0 });
  });

  it('SPEC-RECOVER-DOCUMENT-005 読み口で開いても同じ値で、壊れていない文書では全体を読まない', async () => {
    for (const [name, build] of FIXTURES) {
      const bytes = build();
      const expected = (await openDocument(bytes)).scope.afterEof;
      for (const blockSize of [7, 65_536]) {
        const got = (await openDocument(new RecordingSource(bytes, blockSize))).scope.afterEof;
        expect(got, `${name} / blockSize ${blockSize}`).toEqual(expected);
      }
    }
    // 1 MiB を超える条文どおりの文書（本文の前に詰め物の注釈行を置き、オフセットを合わせる）
    const pad = `%${'x'.repeat(2 * MIB)}\n`;
    const head = '%PDF-1.7\n';
    const base: string = baseRevision().body;
    const shifted = (head + pad + base.slice(head.length))
      .replace(
        /(\d{10}) (\d{5}) n/g,
        (_m, off: string, gen: string) =>
          `${String(Number(off) + pad.length).padStart(10, '0')} ${gen} n`,
      )
      .replace(/startxref\n(\d+)\n/, (_m, at: string) => `startxref\n${Number(at) + pad.length}\n`);
    const big = toBytes(shifted);
    const source = new RecordingSource(big, 65_536);
    const { scope } = await openDocument(source);
    expect(scope.recovered).toBe(false);
    expect(scope.afterEof).toEqual({ bytes: 0, objects: 0 });
    expect(source.bytesRead).toBeLessThan(big.length / 2);
  });

  it('SPEC-RECOVER-DOCUMENT-005 toReadingScope が afterEof を写す', async () => {
    const { scope } = await openDocument(cutTable(40).bytes);
    expect(toReadingScope(scope).afterEof).toEqual({ bytes: 40, objects: 1 });
  });
});
