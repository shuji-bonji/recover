# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0] - 2026-12-26

`scope` に **`afterEof`** を足す（change `bytes-after-eof`、SPEC-RECOVER-DOCUMENT-005、pdf-reader-mcp#151）。

### Added

- **`DocumentScope.afterEof` と `ReadingScope.afterEof`（`{ bytes, objects } | null`）。**
  ファイルの中で最後の `startxref` の後ろにある最初の `%%EOF` を起点にして、その後ろを測る。
  `bytes` は最初の空白でないバイトからファイルの末尾までの長さ（空白だけなら 0）、
  `objects` はそこにある `N G obj` の数。起点が無いとき（`startxref` が無い・最後の
  `startxref` の後ろに `%%EOF` が無い）は `null`。
- 根拠は ISO 32000-2 §7.5.5（ファイルの最後の行は `%%EOF` だけ）と §7.5.6（足した trailer は
  それぞれ自分の `%%EOF` で終わる）。

### なぜ足すか

- 増分更新の途中で切れたファイルは、最後の `startxref` が前の版のものになり、前の版として
  エラーなく読める。`recovered` は `false`、`chainStop.kind` は `complete` で、壊れていない
  文書と同じ値だった。足しかけの分に入っていた署名は読まれず、pdf-verify-mcp 0.47.1 は
  署名 0 個（`POL-CAUTION-UNSIGNED`）、pdf-reader-mcp 0.49.0 は `totalFields: 0` と答えていた。
- 見つからなかった理由: 検体が「入口が壊れた文書」と「チェーンが止まった文書」だけで、
  「前の版は無事で、後ろに足しかけの分が残る文書」が無かった。

### 変わらないこと

- `scope` のほかの項目、相互参照表、trailer、版。normativepdf のコーパス 2,914 個と
  検体 20 個で、公開版 0.2.3 と比べて差 0 件。切れたファイルはこれまでどおり前の版として読む。
- `afterEof` は観測で、「増分更新が途中で切れた」という判定は返さない。コーパスでは
  2,912 個が `{ bytes: 0, objects: 0 }`、2 個がバイトだけ（39・8）、オブジェクトありは 0 個。

### 利用側への影響

- `DocumentScope`・`ReadingScope` に必須の項目が増える。この型の値を自分で組み立てている
  コード（テストの検体など）は、`afterEof` を足すまで型検査が落ちる。

## [0.2.3] - 2026-12-24

normativepdf を **0.14.0 から 0.15.0** に上げる。recover の API と振る舞いは変わらない。

### Changed

- **依存の normativepdf を 0.15.0 に固定した。** 0.14.0 から 0.15.0 までに normativepdf の
  `src/` で変わったのは、新設の `struct/struct-tree-reading.ts`（構造木を下向きに読む
  `readStructTree`・`indexStructTreePages`）と、その export を足した `index.ts` の 2 か所だけ
  （`git diff --stat v0.14.0 main -- src`）。recover が使う読み口（`file/`・`syntax/`）は
  変わっていない。
- recover のテスト（25 件）は変更の前後で同じく通る。

### 上げる理由

- pdf-reader-mcp が normativepdf 0.15.0 の `readStructTree` を使うため（pdf-reader-mcp#77）。
  recover が 0.14.0 のままだと、pdf-reader-mcp の中に normativepdf が 2 つ入り、
  `PdfDocument` の型が合わない。

## [0.2.2] - 2026-12-21

normativepdf を **0.12.0 から 0.14.0** に上げる。recover の API と振る舞いは変わらない。

### Changed

- **依存の normativepdf を 0.14.0 に固定した。** 0.12.0 から 0.14.0 までに normativepdf の
  `src/` で変わったのは、`doc/`（`PdfDocumentEditor`・ページの木の検査・`field-tree.ts` の
  新設）・`serialize/incremental.ts`・`index.ts` と、読む側の `file/file-parser.ts` と
  `syntax/object-parser.ts` の 5 か所（`git diff --stat v0.12.0 v0.14.0 -- src`）。読む側の
  変更は、ストリームの本体を読まずにオブジェクトの頭だけを読む口（`getObjectHead`・
  `parseIndirectObjectHead`、0.13.1）を足したもので、`getObject` の結果は変わらないと
  normativepdf の CHANGELOG に書かれている。
- recover のテスト（25 件）は変更の前後で同じく通る。
- pdf-constraints 0.8.0 のゴールデン（`scripts/golden.mjs`、fixtures・veraPDF-corpus・
  pdf20examples の 2,932 件）を、normativepdf 0.12.0 と recover 0.2.1 の組と、
  normativepdf 0.14.0 とこの版の組で比べ、差は 0 件だった。

### 上げる理由

- pdf-constraints が normativepdf 0.14.0 の `inheritedFieldAttribute`（フォームのフィールドの
  継承できる項目、pdf-verify-mcp#48）を使うため。recover が 0.12.0 のままだと、
  pdf-constraints・pdf-verify-mcp の中に normativepdf が 2 つ入る。

## [0.2.1] - 2026-12-13

normativepdf を **0.10.0 から 0.12.0** に上げる。recover の API と振る舞いは変わらない。

### Changed

- **依存の normativepdf を 0.12.0 に固定した。** 0.10.0 から 0.12.0 までに normativepdf の
  `src/` で変わったのは、`doc/document.ts`（`PdfDocumentEditor`）・`serialize/`（書く側）・
  `struct/`（数の木・名前の木・親ツリー。0.11.0 と 0.12.0 で足したもの）・`index.ts` の
  4 か所で、recover が使う読む側（`file/`・`cos/`・`syntax/`・`filter/`・`encrypt/`）に
  差分は無い（`git diff --stat v0.10.0 v0.12.0 -- src` で確かめた）。recover のテストは
  変更の前後で同じ件数が通る。コーパスでの比べ直しは行っていない。

  上げる理由は、利用側で normativepdf が 2 つ入らないようにするため。recover は
  normativepdf を版で固定しているので、0.2.0 のままだと、normativepdf 0.11.0 以降の
  `readNumberTree`・`readParentTree` を使いたい pdf-reader-mcp・pdf-verify-mcp の中に
  0.10.0 と 0.12.0 が同居する。pdf-reader-mcp（0.32.0 と 0.35.1 で確かめた）で
  normativepdf だけを 0.12.0 に上げると、recover が返す `PdfDocument`（0.10.0 の型）を
  0.12.0 の関数に渡す箇所が型の検査で止まる（145 件）。

### 利用側への影響

- **`^0.2.0` で依存している pdf-reader-mcp 0.35.1 は、新しく入れると recover 0.2.1 が入る。**
  このとき normativepdf は、pdf-reader-mcp の 0.10.0 と、recover の下の 0.12.0 の 2 つになる。
  この組み合わせで pdf-reader-mcp 0.35.1 のテスト（単体 714 件・e2e 498 件）を回し、
  recover 0.2.0 のときと同じ結果になることを確かめた（2026-12-12）。動作は変わらないが、
  入る大きさは normativepdf 1 つ分増える。pdf-reader-mcp が normativepdf を 0.12.0 に
  上げると、1 つに戻る。
- 版を固定している pdf-constraints（0.7.3）と pdf-verify-mcp（0.36.1）は、recover 0.2.0 の
  ままで、影響を受けない。

## [0.2.0] - 2026-12-05

読み口（normativepdf 0.10.0 の `ByteSource`）から読めるようにし、壊れていない文書では
ファイル全体を読まないようにする（pdf-reader-mcp#59 の段階 4、OpenSpec の変更 `byte-source`）。
`Uint8Array` を渡したときの答えは 0.1.3 と同じ。

### Added

- **`openDocument`・`walkXrefChain`・`findOrigin` が読み口を受け取る**（`SPEC-RECOVER-DOCUMENT-004`・
  `SPEC-RECOVER-XREF-WALK-002`）。第 1 引数の型が `Uint8Array` から normativepdf の
  `ByteInput`（`Uint8Array | ByteSource`）に広がった。
- `scripts/source-corpus.mjs`: 基準の版（npm の 0.1.3）に `Uint8Array` を渡した答えと、この版に
  `Uint8Array`・読み口を渡した答えを、コーパスで比べる。normativepdf のコーパス 2,917 件と、
  qpdf で作った 10.37 MiB の検体 8 種類（暗号化・オブジェクトストリーム・線形化・壊れた
  `startxref` を含む）で、3 つの比較すべてが差 0 件。

### Changed

- **`walkXrefChain` は、ファイルの末尾から探して最初に見つかる `startxref` を先に試す**
  （`SPEC-RECOVER-XREF-WALK-002`。ISO 32000-2 R-7.5.5-1）。読める節を指していれば、ファイルの
  中の `startxref` を全部集めない。0.1.3 は、壊れていない文書でも毎回ファイル全体を走査していた
  （`openDocument` が節の数を数えるために `walkXrefChain` を呼ぶため）。読めなかったときは、
  0.1.3 と同じく全部を集めて新しいものから試す。
- **チェーンが止まって読み進めるときは、`startxref` を全部集める**（`SPEC-RECOVER-XREF-WALK-003`）。
  一覧は、入口を選ぶほかに `continuePastStop` でも使われる。入口だけを末尾で決めて一覧を作らない形では、
  `/Prev 0` で切れた検体（normativepdf の `corpus/_wout/dss-pades-5sigs-doctimestamp-w2.pdf`）で、
  読み進めたリビジョンが 8 → 2、組み直しで埋めたオブジェクトが 24 → 143 に変わっていた。
- 壊れた文書の経路（節を探す・表を組み直す）は、読み口から全体を 1 度だけ読み、使い回す。
- 依存の normativepdf を 0.10.0 に固定した。

### 測定

10.37 MiB の検体を `blockSize` 65,536 の読み口で開き、ページの木まで読んだとき、読んだ量は
元の検体・AES-256・オブジェクトストリーム・線形化のどれも 192 KiB（重なりを除く）。
末尾の `startxref` を壊したものは全体（10.4 MiB）。

## [0.1.3] - 2026-11-03

normativepdf を **0.9.0 から 0.9.1** に上げる。recover の API と振る舞いは変わらない。

### Changed

- **依存の normativepdf を 0.9.1 に固定した。** 0.9.1 の変更は 1 つで、テキスト文字列
  （§7.9.2.2）を読むとき、対になっていない UTF-16 のサロゲート・余った 1 バイト・
  壊れた UTF-8 を U+FFFD にそろえる。recover では `src/cos.ts` が `decodeTextString`
  を使っているので、そうした文字列を読んだときの戻り値だけが変わる。

  上げる理由は、利用側で normativepdf が 2 つ入らないようにするため。recover は
  normativepdf を版で固定しているので、0.1.2 のままだと、normativepdf 0.9.1 を使う
  pdf-constraints・pdf-verify-mcp・pdf-reader-mcp の中に 0.9.0 と 0.9.1 が同居する。

## [0.1.2] - 2026-08-30

**相互参照ストリームだけの文書は、入口が読めなくなると 1 バイトも読めなかった。**

`ua-broken-startxref.pdf`（`startxref` がファイル長の外を指す・1,317 バイト）で
pdf-verify-mcp の全 7 ツールが `PARSE_FAILED` を返していた。コーパス 2,953 件に
残っていた唯一の isError である。

### Fixed

- **`startxref` がどれも読めないとき、相互参照節そのものをファイルの中から探す。**

  相互参照ストリームは `N G obj` で書かれた普通の間接オブジェクトなので
  （§7.5.8.1）、走査すれば見つかる。古い形式の表も `xref` キーワードで見つかる。
  `walkXrefChain` は `startxref` の値を全部試したあと、それでも 1 節も読めなければ
  探しに行く。新しい `findXrefSectionOffsets(bytes, origin)` を公開した。

  ここで読むのは**ファイルが持っている表そのもの**である。`reconstructXref` の
  推測ではないので `reconstructed` は `false` のまま。入口を自分で決めた点だけが
  違うので、`newestSectionUnreadable` を立てて「末尾のバイトを代表していない」と
  申告する。

  `ua-broken-startxref.pdf` は 11 件（うち 7 件はオブジェクトストリームの中）を
  読み、ページツリーに到達する。組み直しでは上位の 3 件しか見えず、カタログ
  （オブジェクト 2）に届かない。

- **組み直しが `/Root` を相互参照ストリームの辞書からも取る。**

  🔴 **PDF の trailer には形が 2 つある** —— `trailer` キーワードに続く辞書（§7.5.5）と、
  相互参照ストリームの辞書（§7.5.8.2）である。後者について条文はこう言う:

  > Cross-reference streams shall contain the required entries ... in addition to
  > the entries common to all streams ... **and trailer dictionaries
  > (Table 15 — Entries in the file trailer dictionary)**.

  `reconstructXref` は `trailer` キーワードしか探しておらず、見つからなければ
  上位の `N G obj` から `/Type /Catalog` を探していた。カタログがオブジェクト
  ストリーム（§7.5.7）の中にいる文書では**どちらも当たらない**。`/Root` を
  目の前の `/Type /XRef` の辞書に持ったまま `null` を返していた。

  Table 15 の項目（`Size` `Root` `Encrypt` `Info` `ID`）だけを取る。`/Prev` は
  取らない —— 表はいま数え上げたもので、前の節を歩き直させると推測が二重になる。
  `/W` `/Index` `/Length` `/Filter` は相互参照ストリーム自身の項目であって
  trailer の項目ではない（Table 17 / Table 5）。

### 受入（pdf-verify-mcp のコーパス 2,953 件）

`openDocument` を全件に当てて、射程・オブジェクト数・ページツリー到達を突き合わせた。

```
0.1.1 -> 0.1.2 : 差 2 件

  ua-broken-startxref.pdf
    拒否 -> objects=11 reconstructed=false sections=1 pages=1 reached=true

  veraPDF PDF_A-1b/6.1.2 File header/veraPDF test suite 6-1-2-t01-fail-a.pdf
    objects=17 reconstructed=true  sections=0  ->
    objects=18 reconstructed=false sections=1
    （推測で組み直していたのをやめ、ファイルが持っている表を読むようになった）

拒否した検体: 1 -> 0
```

2 つの直しは別々に測ってある。**節の走索だけで上の 2 件は動く**（辞書からの
`/Root` は 2,953 件で差 0 件）。辞書からの `/Root` が効くのは「入口も読めず、
節の中身も壊れているが、辞書は読める」文書で、その形はコーパスに無い。
`scripts/lib/xrefstream-specimen-builder.mjs` で組み立てて検査に入れた。

### Added

- `findXrefSectionOffsets(bytes, origin)` —— 相互参照節の位置を探す。`origin` 相対の
  オフセットを昇順で返す
- `scripts/lib/xrefstream-specimen-builder.mjs` —— 相互参照ストリームだけの文書を
  組み立てる（`intact` / `brokenStartxref` / `brokenStartxrefAndStream` の 3 検体）
- 単体 4 件（15 -> 19）。3 つの変異でそれぞれ別の 1 件だけが落ちることを確かめてある

### 0.1.1 の記述の訂正

0.1.1 の CHANGELOG は「値が `null` のエントリを持つ検体は **0 件**」と書いているが、
**これは誤りである。** 数えていた probe が例外を握りつぶしており、全件で数え上げに
失敗したまま 0 を報告していた。直した probe で数えると、`has()` が訊いている鍵に
`null` が入っている箇所は **6 か所**（検体 5 件）ある。うち 2 件は veraPDF の
コーパスにあり、0.1.1 の時点でも存在していた:

```
veraPDF PDF_A-4/6.2.10.4.1 General/veraPDF test suite 6-2-10-4-1-t01-fail-a.pdf  /FontFile3
veraPDF PDF_A-4/6.2.10.4.1 General/veraPDF test suite 6-2-10-4-1-t01-pass-a.pdf  /FontFile3
```

「A/B で差が出ないのは、その形が集合に無いからだ」という 0.1.1 の説明は、
この 2 件については当たっていない。

## [0.1.1] - 2026-08-29

**`has()` が ISO 32000-2 §7.3.7 を当てていなかった。**

### Fixed

- `has(dict, key)` は `dict.entries.has(key)` を見ていた。§7.3.7 は
  「値が `null` のエントリは、エントリが存在しないのと同じものとして扱う」
  （*A dictionary entry whose value is null shall be treated the same as if the
  entry does not exist*）と定めている。`get` は `dictGet` 経由でこれを当てて
  いたので、**同じファイルの中で `has` と `get` が違う答えを返していた。**

  消費者は `has(descriptor, 'FontFile')` のように**「宣言されているか」**として
  読む。`/FontFile null` の文書に「埋め込まれている」と答えていた。

  向きは 2 つある。「在るべき鍵」の検査は**厳しくなり**、「在ってはならない鍵」
  （`/AA`・`/XFA` など）の検査は**緩くなる**。どちらも条文どおりである。

  🔴 **検体では測れない。** pdf-verify-mcp のコーパス 2,950 件を全部走査して、
  値が `null` のエントリを持つ検体は **0 件**だった。A/B の差 0 件は
  「変わらなかった」ではなく「その形が集合に無い」である。
  `tests/unit/null-valued-entry.test.ts` で 6 件を対にして固定した。

### Added

- `hasRawKey(dict, key)` —— 字面どおり「鍵が書かれているか」。値が `null` でも
  `true` を返す。🔴 これは条文の読み方ではないので判定に使わない。
  コアが `dictGet` / `dictGetRaw` で引いているのと同じ線をここでも引く。
- `refKey(ref)` と `numbersOf(doc, value)` —— `@shuji-bonji/pdf-constraints` の
  `src/facts/cos.ts` が別に持っていた 2 つ。COS の読み口を family に 1 つへ
  寄せる（ADR-0010 の受入 2）ために移した。

## [0.1.0] - 2026-08-29

### Added

- 最初の版。pdf-verify-mcp 0.21.1 の `src/services/` から 3 ファイル 1,189 行を
  そのまま移した（ADR-0010）。`cos.ts` / `xref-walk.ts` / `document.ts`。
  中身は 1 行も書き換えていない。
- `onDebug` を足した。切り出すときに落とした `logger` の代わりで、
  渡さなければ何も出力しない。🔴 stdout に書く関数を渡さないこと。
- `XrefKind` と `ReadingScope` をこのパッケージで定義して export する
  （消費者は再 export で受ける）。

### 受入

- pdf-verify-mcp の A/B が **差 0 件**（2,950 検体 × 7 ツール = 20,650 呼び出し）。
  同じコードの置き場所が変わるだけなので、差が出たら移し方を間違えている。
