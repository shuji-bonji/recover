/**
 * `onDebug` を検査する。
 *
 * 切り出す前の 3 ファイルは `logger.debug` で stderr に出していた。パッケージ側は
 * どこに出すかを決められないので、呼び出す側が関数を渡す形にした（ADR-0010 §2）。
 *
 * 2 つを見る:
 *   1. 渡した関数が実際に呼ばれる（渡し忘れている配線が無い）
 *   2. 渡さなくても動く（既定では何も出力しない）
 *
 * 🔴 **どちらの場合も stdout に 1 バイトも書かない。** このパッケージを最初に
 * 使うのは MCP サーバで、そこでは stdout に書いたバイトが JSON-RPC のメッセージ
 * として読まれ、パースに失敗する。
 */

import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error — 検体の組み立ては .mjs で、型宣言を持たない
import { specimens, toBytes } from '../../scripts/lib/xref-specimen-builder.mjs';
import { openDocument } from '../../src/document.js';

/** その間に stdout へ書かれたバイト数を数える。 */
async function countingStdout(run: () => Promise<void>): Promise<number> {
  const write = process.stdout.write.bind(process.stdout);
  let bytes = 0;
  const spy = vi
    .spyOn(process.stdout, 'write')
    .mockImplementation((chunk: string | Uint8Array, ...rest: unknown[]) => {
      bytes += typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
      return (write as (...a: unknown[]) => boolean)(chunk, ...rest);
    });
  try {
    await run();
  } finally {
    spy.mockRestore();
  }
  return bytes;
}

describe('onDebug — 申告の届け先', () => {
  it('SPEC-RECOVER-DOCUMENT-003 回復に入った文書では、渡した関数が呼ばれる', async () => {
    const seen: Array<[string, string]> = [];
    await openDocument(toBytes(specimens.unreadableTable()), {
      onDebug: (context, message) => seen.push([context, message]),
    });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.map(([context]) => context)).toContain('document');
  });

  it('SPEC-RECOVER-DOCUMENT-003 🔴 条文どおりの文書では呼ばれない（空振り検査の対）', async () => {
    const seen: Array<[string, string]> = [];
    await openDocument(toBytes(specimens.complete()), {
      onDebug: (context, message) => seen.push([context, message]),
    });
    expect(seen).toEqual([]);
  });

  it('SPEC-RECOVER-DOCUMENT-003 渡さなくても同じ射程を返す（既定はどこにも出さない）', async () => {
    const withSink = await openDocument(toBytes(specimens.unreadableTable()), {
      onDebug: () => {},
    });
    const without = await openDocument(toBytes(specimens.unreadableTable()));
    expect(without.scope).toEqual(withSink.scope);
  });

  it('SPEC-RECOVER-DOCUMENT-003 🔴 stdout には 1 バイトも書かない', async () => {
    const bytes = await countingStdout(async () => {
      await openDocument(toBytes(specimens.unreadableTable()), {
        onDebug: () => {},
      });
      await openDocument(toBytes(specimens.unreadableTable()));
    });
    expect(bytes).toBe(0);
  });
});
