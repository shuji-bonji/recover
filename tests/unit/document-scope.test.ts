/**
 * `DocumentScope` の申告を、止まり方 4 通りで固定する。
 *
 * pdf-verify-mcp 0.19.0 の基準（2,947 検体）では `XrefChainStop` の 5 値のうち
 * 3 値しか踏まれていなかった。`cyclic` と `malformed` は 1 件も無い。ここで踏む。
 *
 * 検体の本文は `scripts/lib/xref-specimen-builder.mjs` —— 消費者側のゴールデンの
 * `.golden/specimens/xref-*.pdf` と**同じ組み立て**を読む。テストと検体が別々の
 * 作り方をしていると、片方だけ狙いを外しても気づけない。
 *
 * 空振り検査の対は `complete`。ほかの 3 つが主張する値を、素の文書が**取らない**
 * ことを同じ表で確かめる。これが無いと「常に true を返す」実装でも緑になる。
 */

import { describe, expect, it } from 'vitest';
// @ts-expect-error — 検体の組み立ては .mjs で、型宣言を持たない
import { specimens, toBytes } from '../../scripts/lib/xref-specimen-builder.mjs';
import { openDocument } from '../../src/document.js';

const open = async (name: keyof typeof specimens) =>
  (await openDocument(toBytes(specimens[name]()))).scope;

describe('DocumentScope — 相互参照チェーンの止まり方', () => {
  it('SPEC-RECOVER-DOCUMENT-001 条文どおりの文書は、回復に入らず complete で終わる', async () => {
    const scope = await open('complete');
    expect(scope.chainStop.kind).toBe('complete');
    expect(scope.recovered).toBe(false);
    expect(scope.reconstructed).toBe(false);
    expect(scope.continuedPastStop).toBe(false);
    expect(scope.newestSectionUnreadable).toBe(false);
    expect(scope.objects).toBeGreaterThan(0);
  });

  it('SPEC-RECOVER-DOCUMENT-001 `/Prev` が自分の節を指す文書は cyclic として止まる', async () => {
    const scope = await open('cyclic');
    expect(scope.chainStop.kind).toBe('cyclic');
    expect(scope.recovered).toBe(true);
    // 止まったあとも読み進めているので、目録には届いている
    expect(scope.continuedPastStop).toBe(true);
    expect(scope.reconstructed).toBe(false);
  });

  it('SPEC-RECOVER-DOCUMENT-001 `/Prev` が整数でない文書は malformed として止まる（prev-zero と別）', async () => {
    const scope = await open('malformed');
    expect(scope.chainStop.kind).toBe('malformed');
    expect(scope.recovered).toBe(true);
    expect(scope.reconstructed).toBe(false);
  });

  it('SPEC-RECOVER-DOCUMENT-001 相互参照節が 1 つも読めない文書では、表を組み直したと申告する', async () => {
    const scope = await open('unreadableTable');
    expect(scope.chainStop.kind).toBe('unreadable');
    expect(scope.reconstructed).toBe(true);
    expect(scope.newestSectionUnreadable).toBe(true);
    // 組み直した表なので、条文に反していることは既に分かっている
    expect(scope.refusal).toMatch(/§7\.5\.4|§7\.5\.8/);
    expect(scope.objects).toBeGreaterThan(0);
  });

  it('SPEC-RECOVER-DOCUMENT-001 🔴 4 通りは互いに違う値を返す（どれかに畳まれていない）', async () => {
    const kinds = await Promise.all(
      (['complete', 'cyclic', 'malformed', 'unreadableTable'] as const).map(
        async (n) => (await open(n)).chainStop.kind,
      ),
    );
    expect(new Set(kinds).size).toBe(4);
  });
});
