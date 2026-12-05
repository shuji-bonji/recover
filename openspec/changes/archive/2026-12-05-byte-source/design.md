# Design

## 入口の選び方（`walkXrefChain`）

いまの形:

1. `collectStartxrefTargets(bytes)`: ファイルの先頭から末尾まで `startxref` を全部集める（ファイル全体を走査する）
2. 新しいもの（後ろ）から順に `readSection` で試し、最初に読めたものを入口にする。最後のものでなければ `newestSectionUnreadable: true`
3. どれも読めなければ、`findXrefSectionOffsets` で節を探す（`newestSectionUnreadable: true`）
4. `/Prev` を辿る
5. チェーンが止まり、`continuePastStop` なら、1 の一覧のうち訪ねていない値を新しい順に試して読み進める

変えた後の形:

1. ファイルの末尾から `startxref` を 1 つ探し、その値を `readSection` で試す。読めたら、それを入口にする（`newestSectionUnreadable: false`）。一覧はまだ作らない
2. 読めなかった・見つからなかったときだけ、いまの 1〜3 を行う
3. `/Prev` を辿る（いまと同じ）
4. チェーンが止まり、`continuePastStop` なら、一覧がまだ無ければここで全部集め、いまと同じく読み進める

答えが同じになる理由: いまの 2 で最初に試すのは「ファイルの中で最後に現れる、数として読める `startxref`」です。末尾から探して最初に見つかる `startxref` は「最後に現れる `startxref`」で、その値が数として読めて節が読めれば、いまの 2 と同じ節を入口にします。値が数として読めないときや節が読めないときは、いまの 1〜3 に進むので同じです。5 の一覧は 4 で集め直すので同じです。

## 読み口を受け取る関数

normativepdf 0.10.0 の `ByteInput`（`Uint8Array | ByteSource`）を受け取ります。

| 関数 | 読み口のときの読み方 |
| --- | --- |
| `findOrigin` | 先頭から塊ごとに `%PDF-` を探す（境目にまたがる一致も見つける） |
| `walkXrefChain` の最初の `startxref` | 末尾から塊ごとに探す |
| `readSection` | normativepdf の `readXrefSectionAt` に読み口のまま渡す |
| 線形化の判定 | `origin` から 1,024 バイトだけ読む |
| `headerVersionOf` | `origin` から 32 バイトだけ読む |
| `readEncryptDict` | normativepdf の `ByteCursor` に読み口のまま渡す |
| `parsePdf` | 読み口のまま渡す |
| `collectStartxrefTargets`・`findXrefSectionOffsets`・`reconstructXref` | 全体を 1 度だけ読んで（`read(0, length)`）、いまのコードに渡す |

全体を読むのは、入口が読めない文書と、チェーンが止まった文書（`continuePastStop` と穴埋めの `reconstructXref`）だけです。1 回の `openDocument` の中で全体を読むのは 1 度だけにします（読んだ全体を使い回す）。

`PdfDocument` は、受け取った読み口のまま作ります（`new PdfDocument(input, …)`）。

## 確かめ方

### 受入テスト

- DOCUMENT-004: `tests/unit/` の既存の検体（条文どおり・`cyclic`・`malformed`・表が読めない・相互参照ストリームだけの 3 種）と、`/Prev 0` で切れて古い `startxref` を持つ検体を、`Uint8Array` と `blockSize` 7・65,536 の読み口で開き、`scope` と全オブジェクトが同じであること。8 MiB の詰め物を持つ壊れていない文書を読み口で開き、読んだ量が 1 MiB 未満であること。
- XREF-WALK-002: 8 MiB の詰め物を持つ壊れていない文書で、`walkXrefChain` が読んだ量が 1 MiB 未満であること。末尾の `startxref` が読めない文書では、いまと同じ節を入口にし `newestSectionUnreadable: true` を返すこと。
- XREF-WALK-003: `/Prev 0` で切れ、その前のリビジョンの `startxref` がファイルに残っている文書で、`continuePastStop: true` で歩くと、古い `startxref` から読み進めた節が含まれること（手順 0 の最初の形では含まれなかった）。

### コーパスと実検体

pdf-reader-mcp#59 の手順 0 の計器を `scripts/source-corpus.mjs` として入れ、normativepdf のコーパス（2,917 件。`_wout` を含む）で、変更前の recover 0.1.3 に `Uint8Array` を渡した答えと、変更後に `Uint8Array`・読み口（`blockSize` 7・65,536）を渡した答えを比べます。比べる項目は、`scope` の全項目・版・相互参照表・`chainStop`・目録のキー・ページの木・全オブジェクトです。計器の確認として、読み口に渡すバイト列の末尾を壊すと差が出ることを先に確かめます。

## 条文

- R-7.5.5-1（read from its end）・R-7.5.5-3（`startxref` の位置）
- §7.5.6（`/Prev` で繋ぐ増分更新）・§7.5.8.1（相互参照ストリームでは `startxref` がストリームの位置を指す）
- Annex C.4 は組み直しについての情報で、範囲読みにしない根拠の 1 つ（この変更では引用だけ）
