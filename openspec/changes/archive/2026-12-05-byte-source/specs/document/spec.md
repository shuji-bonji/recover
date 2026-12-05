## ADDED Requirements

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
