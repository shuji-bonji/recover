---
spec_id: RECOVER
approved: 2026-12-05
pr: 2
---
# document

## Purpose

`src/document.ts` の `openDocument` が、normativepdf（コア）が条文どおりに読めない文書や、`/Prev` のチェーンが途中で止まった文書を、どこまで読み進め、どこまで読んだかを `DocumentScope` でどう申告するかを定めます。
回復には推測が入ります。推測したこと（古い入口を使った・表を組み直した・チェーンの先を読み進めた）は、黙って埋めずに `scope` の値で申告します。適合の判定はしません。

この初版は、2026-12-05 時点の既存テストが固定している振る舞いを起こしたもので、期待値は変えていません。
起こした範囲は、`tests/unit/document-scope.test.ts` の全件（5 件）、`tests/unit/xref-stream-only.test.ts` のうち `openDocument` を呼ぶ 3 件、`tests/unit/debug-sink.test.ts` の全件（4 件）です。`xref-stream-only.test.ts` の残りの 1 件（`walkXrefChain` を直接呼ぶもの）は `xref-walk` で起こします。`tests/unit/null-valued-entry.test.ts`（`cos`）は起こしていません。
§7.5.5（Table 15 の `/Prev`）・§7.5.6・§7.5.8.1・§7.5.8.2 は pdf-spec-mcp（`iso32000-2`）で原文を確かめました。

## できないこと

- 文書が条文に適合しているかを判定すること（`scope` は「どこまで読んだか」。判定は pdf-verify-mcp と pdf-constraints の仕事）
- 組み直した表が正しいと保証すること（`N G obj` を数え上げたもので、推測である。そのことを `reconstructed` で申告する）

## Requirements

### Requirement: SPEC-RECOVER-DOCUMENT-001 チェーンの止まり方と、回復で補ったことを scope で申告する

`openDocument` は、条文どおりに読めて目録に届く文書では回復に入らず、`scope.chainStop.kind` を `complete`、`recovered`・`reconstructed`・`continuedPastStop`・`newestSectionUnreadable` を `false` にする（SHALL）。`/Prev` が自分の節を指す文書は `cyclic`、`/Prev` が直接の正の整数でない文書は `malformed` として止まったことを返し、回復に入ったこと（`recovered: true`）を申告する（SHALL）。止まった後も `startxref` の値から読み進めたときは `continuedPastStop: true` にする（SHALL）。相互参照節が 1 つも読めず、`N G obj` を数え上げて表を組み直したときは、`chainStop.kind` を `unreadable`、`reconstructed`・`newestSectionUnreadable` を `true` にし、コアが受け取らなかった理由を `refusal` に残す（SHALL）。4 通りの止まり方は互いに別の値として返し、どれかに畳まない（SHALL）。根拠は §7.5.5 Table 15（`/Prev`）と §7.5.6。

#### Scenario: 条文どおりの文書は回復に入らず complete で終わる

- **WHEN** 条文どおりに読める文書を開く
- **THEN** `chainStop.kind` は `complete`、`recovered`・`reconstructed`・`continuedPastStop`・`newestSectionUnreadable` は `false`、`objects` は 1 以上

#### Scenario: /Prev が自分の節を指す文書は cyclic として止まる

- **WHEN** 新しい節の `/Prev` がその節自身を指す文書を開く
- **THEN** `chainStop.kind` は `cyclic`、`recovered` と `continuedPastStop` は `true`、`reconstructed` は `false`

#### Scenario: /Prev が整数でない文書は malformed として止まる

- **WHEN** `/Prev /notaninteger` の文書を開く
- **THEN** `chainStop.kind` は `malformed`、`recovered` は `true`、`reconstructed` は `false`

#### Scenario: 相互参照節が 1 つも読めない文書では表を組み直したと申告する

- **WHEN** `xref` キーワードが壊れていて、本文の `N G obj` は無事な文書を開く
- **THEN** `chainStop.kind` は `unreadable`、`reconstructed` と `newestSectionUnreadable` は `true`、`refusal` は §7.5.4 か §7.5.8 を含み、`objects` は 1 以上

#### Scenario: 4 通りは互いに違う値を返す

- **WHEN** 上の 4 つの文書を開く
- **THEN** `chainStop.kind` は 4 つとも違う

### Requirement: SPEC-RECOVER-DOCUMENT-002 相互参照ストリームだけの文書は、入口が読めなくてもファイルが持つ節を読む

相互参照ストリームだけを持つ文書で、`startxref` が読める節を指していれば回復に入らない（SHALL）。`startxref` がどれも読めないときは、ファイルの中の相互参照ストリーム（`N G obj` で書かれた間接オブジェクト。§7.5.8.1）を探して読み、それは組み直しではないので `reconstructed: false` のまま、入口を自分で決めたこと（`recovered: true`・`newestSectionUnreadable: true`）を申告する（SHALL）。節の中身も読めないときは、相互参照ストリームの辞書の `/Root`（§7.5.8.2。相互参照ストリームは Table 15 の項目を持つ）を使って表を組み直し、`reconstructed: true` を申告する（SHALL）。組み直した表で目録に届かないときは、届かないものとして返す（SHALL）。

#### Scenario: 入口が無事なら回復に入らない

- **WHEN** 入口も中身も無事な、相互参照ストリームだけの文書を開く
- **THEN** `recovered`・`reconstructed`・`newestSectionUnreadable` は `false`、相互参照表は 6 項目、ページの木から 1 ページに届く

#### Scenario: startxref がファイルの外を指しても、節を探して読む

- **WHEN** `startxref` がファイルの外を指す、相互参照ストリームだけの文書を開く
- **THEN** `reconstructed` は `false`、`sections` は 1、相互参照表は 6 項目、`recovered` と `newestSectionUnreadable` は `true` で、オブジェクトストリームの中の目録からページの木の 1 ページに届く

#### Scenario: 節の中身まで壊れていたら /Root を取って組み直す

- **WHEN** `startxref` も相互参照ストリームの中身も壊れた文書を開く
- **THEN** `reconstructed` は `true`、`sections` は 0、相互参照表は 2 項目で、ページの木には届かない

### Requirement: SPEC-RECOVER-DOCUMENT-003 回復の経過は、渡された関数にだけ知らせ、stdout に書かない

`openDocument` は、回復に入った文書では、`onDebug` に渡された関数を文脈（`document` など）と文とともに呼ぶ（SHALL）。条文どおりの文書では呼ばない（SHALL）。`onDebug` を渡さなくても同じ `scope` を返し、経過はどこにも出さない（SHALL）。どちらの場合も stdout に 1 バイトも書かない（SHALL。このパッケージを使う MCP サーバーでは、stdout のバイトが JSON-RPC のメッセージとして読まれるため）。

#### Scenario: 回復に入った文書では渡した関数が呼ばれる

- **WHEN** 相互参照節が読めない文書を、`onDebug` を渡して開く
- **THEN** 関数は 1 回以上呼ばれ、文脈に `document` がある

#### Scenario: 条文どおりの文書では呼ばれない

- **WHEN** 条文どおりの文書を、`onDebug` を渡して開く
- **THEN** 関数は呼ばれない

#### Scenario: 渡さなくても同じ射程を返す

- **WHEN** 相互参照節が読めない文書を、`onDebug` を渡した場合と渡さない場合で開く
- **THEN** 2 つの `scope` は同じ

#### Scenario: stdout には 1 バイトも書かない

- **WHEN** 相互参照節が読めない文書を、`onDebug` を渡した場合と渡さない場合で開く
- **THEN** その間に stdout へ書かれたバイトは 0

### Requirement: SPEC-RECOVER-DOCUMENT-004 openDocument は読み口を受け取り、Uint8Array と同じ答えを返し、壊れていない文書では全体を読まない

`openDocument` は、`Uint8Array` と、normativepdf の読み口（`ByteSource`）のどちらも受け取る（SHALL）。読み口を受け取ったときも、同じバイト列の `Uint8Array` を受け取ったときと同じ `scope`（`DocumentScope` の全項目）と、同じオブジェクトを読める文書を返す（SHALL）。条文どおりに読めて目録に届く文書では、ヘッダー・ファイルの末尾・相互参照節・`/Encrypt` 辞書など要る範囲だけを読み、ファイル全体を読まない（SHALL）。入口が読めない文書と、チェーンが止まった文書では、ファイル全体を 1 度だけ読んで回復に使う（SHALL）。根拠は R-7.5.5-1（ファイルは末尾から読むべき）。

#### Scenario: 読み口で開いた文書は Uint8Array で開いた文書と同じ

- **WHEN** 条文どおり・`cyclic`・`malformed`・表が読めない・相互参照ストリームだけ（入口が無事・入口が読めない・中身も壊れた）・`/Prev 0` で切れた文書を、`Uint8Array` と、`blockSize` が 7・65,536 の読み口で開く
- **THEN** どれも `scope` とすべてのオブジェクトが同じ

#### Scenario: 壊れていない大きな文書では全体を読まない

- **WHEN** 8 MiB の詰め物のストリームを持つ、条文どおりの文書を `blockSize` が 65,536 の読み口で開き、目録を読む
- **THEN** 読み口が読んだ量は 1 MiB 未満で、`recovered` は `false`

#### Scenario: 壊れた文書では全体を 1 度だけ読む

- **WHEN** 相互参照節が読めない文書を読み口で開く
- **THEN** `reconstructed` は `true` で、読み口が `read(0, length)` を呼んだのは 1 回だけ

### Requirement: SPEC-RECOVER-DOCUMENT-005 最後の %%EOF より後ろにあるバイトとオブジェクトの数を scope で返す

`openDocument` は、ファイルの中で最後の `startxref` の後ろにある最初の `%%EOF` の直後を起点にして、`scope.afterEof` を返す（SHALL）。`afterEof.bytes` は、起点より後ろで最初に現れる空白（§7.2.3）でないバイトからファイルの末尾までの長さで、後ろが空白だけなら 0 にする（SHALL）。`afterEof.objects` は、起点より後ろにある `N G obj` の数にする（SHALL）。ファイルに `startxref` が無いとき、または最後の `startxref` の後ろに `%%EOF` が無いときは、`afterEof` を `null` にし、0 を返さない（SHALL）。`afterEof` は、コアがそのまま読んだ文書・節を歩いて組み立てた文書・表を組み直した文書のどれでも同じ意味で返し、`Uint8Array` と読み口で同じ値にする（SHALL）。`afterEof` の値によって、`scope` のほかの項目と、文書から読めるオブジェクトを変えない（SHALL）。`toReadingScope` は `afterEof` を写す（SHALL）。根拠は §7.5.5（ファイルの最後の行は `%%EOF` だけ）と §7.5.6（足した trailer はそれぞれ自分の `%%EOF` で終わる）。これは観測で、適合の判定でも「増分更新が途中で切れた」という判定でもない。

#### Scenario: 条文どおりの文書では bytes も objects も 0

- **WHEN** `%%EOF` と行末で終わる文書と、増分更新が 1 つ完結している文書を開く
- **THEN** どちらも `afterEof` は `{ bytes: 0, objects: 0 }`

#### Scenario: 増分更新の途中で切れた文書では objects が 1 以上

- **WHEN** 増分更新を足した文書を、足した分の 2 つ目の `startxref` より前で切って開く（相互参照表の形と、相互参照ストリームの形）
- **THEN** `afterEof.objects` は切れ目より前に始まる `N G obj` の数と同じで 1 以上、`afterEof.bytes` は 1 つ目の `%%EOF` の後ろの空白を除いた長さ、`recovered` は `false`、`chainStop.kind` は `complete`

#### Scenario: オブジェクトでないバイトが後ろにある文書では bytes だけが正

- **WHEN** `%%EOF` と行末の後ろに `SomeData` と書いてある文書を開く
- **THEN** `afterEof` は `{ bytes: 8, objects: 0 }`

#### Scenario: 最後の startxref の後ろに %%EOF が無い文書では null

- **WHEN** 増分更新を足した文書の、最後の `%%EOF` だけを取り除いて開く
- **THEN** `afterEof` は `null`

#### Scenario: 表を組み直した文書でも同じ起点で数える

- **WHEN** `xref` キーワードが壊れていて表を組み直す文書の、`%%EOF` の後ろに `N G obj` を 1 つ書き足して開く
- **THEN** `reconstructed` は `true`、`afterEof.objects` は 1

#### Scenario: 読み口で開いても同じ値で、壊れていない文書では全体を読まない

- **WHEN** 上の文書を `Uint8Array` と読み口（`blockSize` 7・65,536）で開く。1 MiB を超える条文どおりの文書も読み口で開く
- **THEN** `afterEof` はどれも同じ。1 MiB を超える文書では、読んだ範囲がファイル全体より小さい

#### Scenario: toReadingScope が afterEof を写す

- **WHEN** 増分更新の途中で切れた文書の `scope` を `toReadingScope` に渡す
- **THEN** 返り値の `afterEof` は `scope.afterEof` と同じ値
