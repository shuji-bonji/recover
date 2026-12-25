## ADDED Requirements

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
