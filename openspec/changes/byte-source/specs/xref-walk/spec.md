## ADDED Requirements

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
