---
approved: 2026-12-26
pr: 8
implementation: required
targets: [document]
---

# Proposal

## Why

増分更新（ISO 32000-2 §7.5.6）の途中で切れたファイルを `openDocument` で開くと、`scope` は壊れていない文書と同じ値になります（`recovered: false`・`chainStop.kind: complete`・`newestSectionUnreadable: false`）。切れた増分に入っていた内容（署名など）は読まれず、読まれなかったことを知らせる項目もありません（pdf-reader-mcp#151）。

測定（2026-12-26 JST、verify 0.47.1・reader 0.49.0）: 1 つ目の版に pyHanko で署名を足した 87,750 バイトのファイルを、増分の途中の 6 か所で切りました。6 個とも、`verify_signatures` は署名 0 個、`verify_integrity` は `revisionChain: complete`、`evaluate_policy` は `use_with_caution`（`POL-CAUTION-UNSIGNED`）、reader の `inspect_signatures` は `totalFields: 0` を返しました。相互参照ストリームの形の増分と、暗号化された文書の増分でも同じ結果でした。

原因は読み方にあります。normativepdf の `readStartxref` は、ファイルの中で最後の `startxref` を入口にし、その後ろの `%%EOF` より後ろのバイトを見ません。増分が 2 つ目の `startxref` の手前で切れると、最後の `startxref` は 1 つ目の版のものになり、1 つ目の版がそのまま読まれます。normativepdf がここで断らないのは意図した設計です（`%%EOF` の後ろにバイトがあるファイルを断ると、writer のテスト 13 件とコーパスの検体が読めなくなる、と `src/file/file-parser.ts` に書いてあります）。そこで、読んだうえで「後ろに何があったか」を recover が返します。

条文（Mac の pdf-spec-mcp 0.15.0 で ISO 32000-2 を確認）:

- §7.5.5 は、ファイルの最後の行が `%%EOF` だけであること、その前の 2 行が `startxref` と最後の相互参照節のオフセットであることを shall で求めます（主語はファイル）。
- §7.5.6 は、増分更新で足した trailer がそれぞれ自分の `%%EOF` で終わることを shall で求めます。
- `%%EOF` の後ろにバイトがあるファイルや、完結していない更新を、読む側がどう扱うかを定めた文はありません。

つまり、「最後の `startxref` の後ろの `%%EOF` より後ろに、空白でないバイトがある」ファイルは §7.5.5 の shall を満たしません。この変更は、その観測（バイト数と、そこにある `N G obj` の数）を返します。「増分更新が途中で切れた」は原因の見立てで、規格が定める状態ではありません。recover はこの見立てを値にせず、数だけを返します。

コーパスでの数（normativepdf のコーパス 2,914 個）: 空白だけが 2,912 個、空白でないバイトがあり `N G obj` が無いものが 2 個（どちらも PDF/A の 6.1.3 の不適合の検体。39 バイトと 8 バイト）、`N G obj` があるものは 0 個。切った検体では `N G obj` が 10 個ありました。

## What Changes

- `DocumentScope` と `ReadingScope` に `afterEof` を足す。値は `{ bytes: number, objects: number }` か `null`。
  - 起点は、ファイルの中で最後の `startxref` の後ろにある最初の `%%EOF` の直後。
  - `bytes`: 起点より後ろで最初に現れる、空白（§7.2.3 の white-space）でないバイトから、ファイルの末尾までの長さ。空白だけなら 0。
  - `objects`: 起点より後ろにある `N G obj` の数（数え方は、表を組み直すときの `N G obj` の数え上げと同じ）。
  - `null`: 起点が無い（ファイルに `startxref` が無い、または最後の `startxref` の後ろに `%%EOF` が無い）。
- `afterEof` は、`openDocument` が文書を返す 3 つの経路（コアがそのまま読んだ・節を歩いて組み立てた・表を組み直した）のどれでも、同じ意味で返す。
- 読む範囲は、最後の `startxref` からファイルの末尾まで。条文どおりの文書では数十バイトで、DOCUMENT-004（壊れていない文書では全体を読まない）を保つ。

### 変わる振る舞い

- `scope` に `afterEof` が増える。

### 変わらない振る舞い

- `scope` のほかの項目、文書から読めるオブジェクト、`walkXrefChain` の返り値。増分の途中で切れたファイルは、これまでどおり前の版として読み、`recovered` は `false` のまま。
- SPEC-RECOVER-DOCUMENT-001〜004、SPEC-RECOVER-XREF-WALK-001〜003。

### 対象外

- 「増分更新が途中で切れた」という判定を返すこと。`objects` が 1 以上のときにどう答えるかは、利用側（pdf-verify-mcp・pdf-reader-mcp）の仕様で決める。verify は `evaluate_policy` を `human_review_required` にし、reader は数を変えずに `scope` と `note` に書く（2026-12-26 に本人が決定。それぞれ別の提案）。
- 後ろにあるオブジェクトを読んで文書に足すこと。相互参照節に載っていないオブジェクトを足すのは推測で、署名の検証の対象（`/ByteRange`）も欠けている。
- 最後の `startxref` の後ろに `%%EOF` が無いこと自体を、別の項目で返すこと。`afterEof: null` になる。この形のファイルは増分の相互参照節まで読めるので、verify は署名を `invalid` と答えている（測定済み）。
- 1 つ目の版の `%%EOF` ちょうどで切れたファイル。後ろにバイトが無いので、壊れていない 1 版のファイルと見分けられない。

## Capabilities

- `document`（ADDED: 005）

## 公開 API

`DocumentScope` と `ReadingScope` に必須の項目 `afterEof` が増える。`toReadingScope` はそれを写す。型を自分で組み立てている利用側は、項目を足すまで型検査が落ちる。minor の版上げ（案 0.3.0）。

## 人が判断すること

- **項目の名前と形。** 案は `afterEof: { bytes, objects } | null`。
- **`objects` を「相互参照節に載っていないもの」に絞らないこと。** 案は、起点より後ろの `N G obj` を全部数える。起点は最後の `startxref` より後ろなので、読んだ相互参照節がそこを指すのは、節が自分の `%%EOF` より後ろを指す形のファイルだけで、コーパスに例はない。絞らないほうが、表を組み直した経路（表が recover の作ったもの）でも同じ意味になる。
- **`bytes` の数え方。** 案は「最初の空白でないバイトから末尾まで」。空白でないバイトの個数にする案もある。
- **`null` に 2 つの場合（`startxref` が無い・後ろに `%%EOF` が無い）を入れること。** 分けるなら項目が増える。
- **版。** 案は 0.3.0。
