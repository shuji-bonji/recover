/**
 * 相互参照ストリーム（§7.5.8）だけを持つ文書を、入口が読めなくなっても読む。
 *
 * 0.1.1 はこの形を 1 つも読めなかった。理由は 2 つあり、別々に直してある:
 *
 * 1. `startxref` がどれも読めないと `walkXrefChain` が `null` を返していた。
 *    **節そのものはファイルの中にある**（相互参照ストリームは `N G obj` で書かれた
 *    普通の間接オブジェクト・§7.5.8.1）ので、走査して入口を選び直す。
 * 2. 節も読めないときの組み直しが `/Root` を見つけられなかった。`trailer` キーワードが
 *    無く、カタログはオブジェクトストリームの中（§7.5.7）にいて上位走査に映らない。
 *    **`/Root` は相互参照ストリームの辞書にある**（§7.5.8.2 —— 相互参照ストリームは
 *    Table 15 の項目を持つ）。
 *
 * 検体の組み立ては `scripts/lib/xrefstream-specimen-builder.mjs`。
 * 空振り検査の対は `intact` —— 入口も中身も無事な同じ形の文書が**動かない**こと。
 * これが無いと「常に走査に入る」実装でも下の 2 つは緑になる。
 */

import { readPageTree } from 'normativepdf';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — 検体の組み立ては .mjs で、型宣言を持たない
import { specimens } from '../../scripts/lib/xrefstream-specimen-builder.mjs';
import { openDocument } from '../../src/document.js';
import { walkXrefChain } from '../../src/xref-walk.js';

const open = (name: 'intact' | 'brokenStartxref' | 'brokenStartxrefAndStream') =>
  openDocument(specimens[name]());

describe('相互参照ストリームだけの文書', () => {
  it('SPEC-RECOVER-DOCUMENT-002 空振り検査の対 — 入口が無事なら回復に入らない', async () => {
    const { doc, scope } = await open('intact');

    expect(scope.recovered).toBe(false);
    expect(scope.reconstructed).toBe(false);
    expect(scope.newestSectionUnreadable).toBe(false);
    expect(doc.xref.size).toBe(6);
    expect((await readPageTree(doc)).pages).toHaveLength(1);
  });

  // 🔴 上の検査だけでは足りない。`intact` は normativepdf がそのまま読めるので
  // `openDocument` は回復に入らず、`walkXrefChain` を通らない。つまり
  // 「`startxref` が読めても常に走査に入る」実装でも上は緑になる。
  // 歩き手を直接呼んで、入口が `startxref` から取られたことを見る。
  it('SPEC-RECOVER-XREF-WALK-001 空振り検査の対 — startxref が読めるなら、節を探しには行かない', async () => {
    const chain = await walkXrefChain(specimens.intact());

    expect(chain).not.toBeNull();
    // 走査で入口を選んだときだけ true になる
    expect(chain?.newestSectionUnreadable).toBe(false);
  });

  it('SPEC-RECOVER-DOCUMENT-002 startxref がファイルの外を指しても、節を探して読む（推測ではない）', async () => {
    const { doc, scope } = await open('brokenStartxref');

    // 読んだのはファイルが持っている表そのもの。組み直しではない
    expect(scope.reconstructed).toBe(false);
    expect(scope.sections).toBe(1);
    expect(doc.xref.size).toBe(6);

    // 入口を自分で決めたので、末尾のバイトを代表していないことは申告する
    expect(scope.recovered).toBe(true);
    expect(scope.newestSectionUnreadable).toBe(true);

    // オブジェクトストリームの中のカタログに届く（走査だけでは届かない）
    const tree = await readPageTree(doc);
    expect(tree.reached).toBe(true);
    expect(tree.pages).toHaveLength(1);
  });

  it('SPEC-RECOVER-DOCUMENT-002 節の中身まで壊れていたら、相互参照ストリームの辞書から /Root を取って組み直す', async () => {
    const { doc, scope } = await open('brokenStartxrefAndStream');

    // ここは推測なので、そう申告する
    expect(scope.reconstructed).toBe(true);
    expect(scope.sections).toBe(0);

    // 上位の `N G obj` は 2 つ（オブジェクトストリームと相互参照ストリーム）だけ。
    // カタログはオブジェクトストリームの中なので届かない —— **届かないと言うこと**が
    // ここでの答えであって、届いたふりはしない
    expect(doc.xref.size).toBe(2);
    expect((await readPageTree(doc)).reached).toBe(false);
  });
});
