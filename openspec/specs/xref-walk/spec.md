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

### Requirement: SPEC-RECOVER-XREF-WALK-002 walkXrefChain は末尾の startxref を先に試し、読めればファイル全体を走査しない

`walkXrefChain` は、ファイルの末尾から探して最初に見つかる `startxref` の値が読める相互参照節を指していれば、それを入口にし、ファイルの中の `startxref` を全部集めない（SHALL）。その値が数として読めないとき・節が読めないとき・`startxref` が無いときは、ファイルの中の `startxref` を全部集めて新しいものから試し、それも読めなければ節を探す（SHALL。いまと同じ）。どちらの場合も、入口・節の並び・`stop`・`newestSectionUnreadable` は、全部を集めてから新しいものから試したときと同じにする（SHALL）。`walkXrefChain` と `findOrigin` は、`Uint8Array` と読み口（`ByteSource`）のどちらも受け取る（SHALL）。根拠は R-7.5.5-1 と R-7.5.5-3。

#### Scenario: 壊れていない大きな文書では全体を走査しない

- **WHEN** 8 MiB の詰め物のストリームを持つ、条文どおりの文書を、`blockSize` が 65,536 の読み口で `walkXrefChain` で歩く
- **THEN** 読み口が読んだ量は 1 MiB 未満で、`newestSectionUnreadable` は `false`

#### Scenario: 末尾の startxref が読めなければ、古い startxref を試す

- **WHEN** 増分更新を 1 つ持ち、最後の `startxref` の値がファイルの外を指す文書を歩く
- **THEN** 1 つ前の `startxref` が指す節を入口にし、`newestSectionUnreadable` は `true`

### Requirement: SPEC-RECOVER-XREF-WALK-003 チェーンが止まって読み進めるときは、ファイルの中の startxref を全部集める

`walkXrefChain` は、`continuePastStop` を受け取り、`/Prev` のチェーンが止まったとき（`stop` が `complete` でないとき）は、入口を末尾の `startxref` だけで決めていても、ファイルの中の `startxref` を全部集め、まだ訪ねていない値を新しいものから試して読み進める（SHALL）。入口を選ぶための一覧と、読み進めるための一覧は、同じ一覧である（SHALL）。

#### Scenario: /Prev 0 で切れた文書では、古い startxref から読み進める

- **WHEN** 3 つのリビジョンを持ち、最も新しい節の `/Prev` が 0 で、古い 2 つのリビジョンの `startxref` がファイルに残っている文書を、`continuePastStop` で歩く
- **THEN** `stop` は `prev-zero`、`continuedPastStop` は `true` で、節は 3 つ読まれている
