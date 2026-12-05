---
spec_id: RECOVER
approved: 2026-12-05
pr: 3
---
# xref-walk

## Purpose

`src/xref-walk.ts` の `walkXrefChain` が、ファイルの末尾の `startxref` から `/Prev` を辿って相互参照節の並びを返すとき、どこを入口にし、入口が読めないときにどう入口を選び直すかを定めます。
`walkXrefChain` は `openDocument` の中で節の数を数えるために呼ばれるほか、公開の API として、リビジョンの差分を作る利用者（pdf-verify-mcp）が直接呼びます。入口を自分で決めたこと（ファイルの末尾のバイトを代表していないこと）は `newestSectionUnreadable` で申告します。

この初版は、2026-12-05 時点の既存テストが固定している振る舞いを起こしたもので、期待値は変えていません。
起こした範囲は、`tests/unit/xref-stream-only.test.ts` のうち `walkXrefChain` を直接呼ぶ 1 件です。`walkXrefChain` を直接呼ぶテストはほかにありません。ほかの振る舞い（チェーンが止まった後に読み進めること・表の組み直し）は、`openDocument` を通して `document` の capability が固定しています。
§7.5.5（R-7.5.5-1・R-7.5.5-3）と §7.5.8.1 は pdf-spec-mcp（`iso32000-2`）で原文を確かめました。

## できないこと

- 相互参照節の中身が条文に適合しているかを判定すること
- 壊れた節の中身を直すこと（読めない節は読めないものとして扱い、別の入口を探す）

## Requirements

### Requirement: SPEC-RECOVER-XREF-WALK-001 startxref が読める節を指していれば、それを入口にし、節を探しには行かない

`walkXrefChain` は、ファイルの `startxref` が読める相互参照節を指していれば、それを入口にし、ファイルの中を走査して節を探さない（SHALL）。そのとき `newestSectionUnreadable` は `false` にする（SHALL。走査で入口を選んだときだけ `true` になる）。根拠は R-7.5.5-3（最後の行の 2 行前に `startxref` と、最後の相互参照節の位置を書く）と §7.5.8.1（相互参照ストリームでは `startxref` がそのストリームの位置を指す）。

#### Scenario: startxref が読めるなら、節を探しには行かない

- **WHEN** 入口も中身も無事な、相互参照ストリームだけの文書を `walkXrefChain` で歩く
- **THEN** 結果は `null` でなく、`newestSectionUnreadable` は `false`
