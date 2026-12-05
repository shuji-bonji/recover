---
approved: 2026-12-05
pr: 4
implementation: required
targets: [document, xref-walk]
---

# Proposal

## Why

`openDocument` は、ファイル全体を 1 つの `Uint8Array` として受け取ります。壊れていない文書でも、`walkXrefChain` の最初の `collectStartxrefTargets` が、ファイルの先頭から末尾まで `startxref` を全部集めます（`openDocument` は節の数を数えるために、壊れていない文書でも `walkXrefChain` を呼ぶ）。そのため、利用者（pdf-reader-mcp）はファイル全体をメモリーに読んでから渡しています（pdf-reader-mcp#59 の段階 4）。

normativepdf 0.10.0 で、`parsePdf` などが読み口（`ByteSource`。`length`・同期の `read(start, end)`・任意の `blockSize`）を受け取れるようになりました。recover も読み口を受け取り、壊れていない文書ではファイル全体を読まないようにします。

pdf-reader-mcp#59 の手順 0 で、recover 0.1.3 の複製の `walkXrefChain` を「末尾から探して最初に見つかる `startxref` を先に試す」形にし、引いた 64 KiB の塊を記録する代役を渡して確かめました。最初の形では、`/Prev 0` で切れた検体（normativepdf の `corpus/_wout/dss-pades-5sigs-doctimestamp-w2.pdf`）で答えが変わりました（読み進めたリビジョン 8 → 2、組み直しで埋めたオブジェクト 24 → 143）。`startxref` の一覧は、入口を選ぶほかに、チェーンが止まった文書で読み進める（`continuePastStop`）ためにも使われていたためです。チェーンが止まったときは一覧を全部集め直す形にして、コーパス 2,917 件と qpdf で作った 8 種類で、答えの差は 0 件になりました。開いて目録とページの木まで読む量は、1 MiB を超える検体で 128〜192 KiB でした。

ISO 32000-2 は、R-7.5.5-1 で「PDF processors should read a PDF file from its end.」と書き、R-7.5.5-3 で、最後の行の 2 行前に `startxref` と最後の相互参照節の位置を書くことを求めています。

## What Changes

- `openDocument`・`walkXrefChain`・`findOrigin` は、`Uint8Array` に加えて読み口（normativepdf の `ByteSource`）を受け取る。
- `walkXrefChain` は、ファイルの末尾から探して最初に見つかる `startxref` を先に試す。読める節を指していれば、それを入口にし、`startxref` を全部集めない。読めなかったときは、いまと同じく全部を集めて新しいものから試す。
- `walkXrefChain` は、チェーンが止まって読み進める（`continuePastStop`）ときは、`startxref` を全部集め直す。
- 壊れていない文書の経路（`findOrigin`・ヘッダーの版・線形化の判定・`/Encrypt` 辞書の読み取り）は、要る範囲だけを読む。
- 壊れた文書の経路（`findXrefSectionOffsets`・`reconstructXref`。チェーンが止まった文書の穴埋めを含む）は、読み口から全体を読んでから、いまのコードに渡す。
- 依存の normativepdf を 0.9.1 から 0.10.0 に上げる。

### 変わる振る舞い

- 上の関数が読み口を受け取れるようになる。
- 壊れていない文書で、`walkXrefChain` がファイル全体を走査しなくなる。

### 変わらない振る舞い

- `Uint8Array` を渡したときも読み口を渡したときも、`openDocument` の `scope`（`DocumentScope` の全項目）と、文書から読めるオブジェクトは、変更前に `Uint8Array` を渡したときと同じ。`walkXrefChain` の返り値（節の並び・`stop`・`newestSectionUnreadable`・`truncated`・`linearized`）も同じ。
- SPEC-RECOVER-DOCUMENT-001〜003・SPEC-RECOVER-XREF-WALK-001。
- `reconstructXref`・`findXrefSectionOffsets`・`indexOfBytes` などの、`Uint8Array` を受け取る公開の関数の型と振る舞い。

### 対象外

- 読んだ塊の保存（キャッシュ）。読み口を実装する側（pdf-reader-mcp）の仕事。
- 壊れた文書の経路を範囲読みにすること。`N G obj` を数え上げる走査は、ファイル全体を見ないと成り立たない（ISO 32000-2 Annex C.4 が書く相互参照表の組み直しも同じ）。
- 呼び出しの途中でファイルが書き換わったことの検出（pdf-reader-mcp の仕事。2026-12-05 決定）。

## Capabilities

- `document`（ADDED: 004）
- `xref-walk`（ADDED: 002・003）

## 公開 API

`openDocument`・`walkXrefChain`・`findOrigin` の第 1 引数の型が `Uint8Array` から `Uint8Array | ByteSource` に広がる。依存の normativepdf が 0.10.0 になる。minor の版上げ（0.2.0）。

## 人が判断すること

- **版。** 0.2.0（2026-12-05 決定）。
- **`walkXrefChain` の `newestSectionUnreadable` の意味を変えないこと。** 末尾の `startxref` が読めたときは `false`、読めずに古い `startxref` か走査で入口を選んだときは `true` のまま。
