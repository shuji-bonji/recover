/**
 * 値が `null` の辞書エントリ（ISO 32000-2 §7.3.7）。
 *
 *   "A dictionary entry whose value is null shall be treated the same as if
 *    the entry does not exist."
 *
 * 0.1.0 の `has` は `dict.entries.has(key)` を見ていて、この条文を当てていなかった。
 * 消費者（pdf-verify-mcp の PDF/A 検査）は `has(descriptor, 'FontFile')` を
 * **「フォントが埋め込まれているか」**として読むので、`/FontFile null` の文書に
 * 「埋め込まれている」と答えていた。
 *
 * 🔴 **検体では測れない。** pdf-verify-mcp のコーパス 2,950 件を全部走査して、
 * 値が null のエントリを持つ検体は **0 件**だった（`scripts/probe-null-entries.mjs`）。
 * A/B の差 0 件は「変わらなかった」ではなく「その形が集合に無い」である。
 * だからここで直接組み立てて固定する。
 *
 * 4 つを対で見る:
 *   1. 値が null の鍵は `has` で無い     ← 条文
 *   2. 値のある鍵は `has` で有る          ← 空振り検査の対
 *   3. 値が null でも `hasRawKey` は有る  ← 字面どおりの読み方は別の名前で残す
 *   4. `get` も同じ答えを返す（`has` と `get` が食い違わない）
 */

import { COS_NULL, type CosDict, type CosObject } from 'normativepdf';
import { describe, expect, it } from 'vitest';
import { get, has, hasRawKey } from '../../src/cos.js';

/** `<< /FontFile null /FontFile2 12 0 R >>` に当たる辞書 */
const descriptor: CosDict = {
  kind: 'dict',
  entries: new Map<string, CosObject>([
    ['FontFile', COS_NULL],
    ['FontFile2', { kind: 'ref', objectNumber: 12, generationNumber: 0 }],
  ]),
};

describe('値が null の辞書エントリは、エントリが無いのと同じ（§7.3.7）', () => {
  it('値が null の鍵は has で「無い」', () => {
    expect(has(descriptor, 'FontFile')).toBe(false);
  });

  it('値のある鍵は has で「有る」（空振り検査の対）', () => {
    expect(has(descriptor, 'FontFile2')).toBe(true);
  });

  it('そもそも書かれていない鍵も has で「無い」', () => {
    expect(has(descriptor, 'FontFile3')).toBe(false);
  });

  it('🔴 字面どおりの読み方は hasRawKey に残してある（判定には使わない）', () => {
    expect(hasRawKey(descriptor, 'FontFile')).toBe(true);
    expect(hasRawKey(descriptor, 'FontFile3')).toBe(false);
  });

  it('get と has が食い違わない', () => {
    for (const key of ['FontFile', 'FontFile2', 'FontFile3']) {
      expect(has(descriptor, key)).toBe(get(descriptor, key) !== undefined);
    }
  });

  it('辞書が null なら、どちらも「無い」', () => {
    expect(has(null, 'FontFile')).toBe(false);
    expect(hasRawKey(null, 'FontFile')).toBe(false);
  });
});
