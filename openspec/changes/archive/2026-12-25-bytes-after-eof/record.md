# record: bytes-after-eof

書式は PDF family の計画（pdf-agent-stack `docs/specs/31`）§8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| 版 | OpenSpec 1.14.1 / @normativepdf/recover 0.2.3 → 版は人が決める（案 0.3.0）/ normativepdf 0.15.0（変えない）/ Claude Code（モデル claude-fable-5-2）/ 2026-12-26 |
| きっかけ | pdf-reader-mcp#151。増分更新の途中で切れたファイルを、verify 0.47.1 が署名 0 個（`POL-CAUTION-UNSIGNED`）、reader 0.49.0 が `totalFields: 0` と答えた。recover の `scope` は壊れていない文書と同じ値だった |
| PR の切り方 | 1 本（recover#8）。提案 → 承認 → 実装 → archive |
| 人が判断した箇所 | (1) 対応の案（recover → verify → reader の順に項目を足す）。(2) verify の判定は `human_review_required`、reader は数を変えず `scope` と `note` に書く、`N G obj` の無いバイトも返す。(3) 提案の 5 点（名前と形・`objects` を絞らない・`bytes` の数え方・`null` に 2 つの場合・版の案）は案のまま承認。(4) `approved`・`pr` の記入 |
| 仕様の確認 | Mac の pdf-spec-mcp 0.15.0 で ISO 32000-2 の §7.5.5・§7.5.6・§7.5.8・Annex C.4・§12.8.1 を引いた。`%%EOF` の後ろにバイトがあるファイルや、完結していない更新を、読む側がどう扱うかを定めた文は無かった。未読: §12.8.2.2、EC3 版の正誤表 |
| 仕様と実装のずれ | 0 件 |
| エージェントが仕様に無い振る舞いを実装した件数 | 0 件。`scanIndirectObjects` の中身を `eachIndirectObject`（`N G obj` を順に返す）に分け、表の組み直しと `measureAfterEof` の両方が使う。`measureAfterEof` はパッケージの外に出していない |
| テスト | 25 → 32 件（`tests/unit/after-eof.test.ts` の 7 件）。変更前の `src/` で 6 件が落ちた。落ちなかった 1 件（`toReadingScope`）は、項目が無くても `undefined` どうしで一致していた。期待値を値で書き直した |
| 計器の確認 | (a) 空白を飛ばさない形にすると 6 件が落ちた。(b) 起点を「ファイル全体で最後の `%%EOF`」にすると、「最後の `startxref` の後ろに `%%EOF` が無い文書では null」の 1 件が落ちた |
| コーパス | 公開版 0.2.3（npm）とこの版で、`afterEof` を除いた `scope`・相互参照表・trailer・版を比べた。normativepdf のコーパス 2,914 個で差 0 件、pdf-reader-mcp#151 と pdf-writer-mcp#95 の検体 20 個で差 0 件。`Uint8Array` と読み口（`blockSize` 65,536）の差も 0 件 |
| `afterEof` の内訳 | コーパス 2,914 個: `{0,0}` が 2,912、バイトだけが 2（`isartor-6-1-3-t03-fail-a.pdf` 39 バイト、`veraPDF test suite 6-1-3-t03-fail-a.pdf` 8 バイト）、オブジェクトありが 0、`null` が 0。検体 20 個: `{0,0}` が 16、オブジェクトありが 3（署名の `/Contents` の途中・2 つ目の `startxref` の手前・相互参照ストリームの増分の途中。どれも 10 個）、`null` が 1（最後の `%%EOF` だけが無い） |
| 🔴 この項目で分からないこと | 1 つ目の版の `%%EOF` ちょうどで切れたファイルは、後ろにバイトが無いので `{0,0}` になる。最後の `startxref` の後ろに `%%EOF` が無いファイルは `null` で、`startxref` が無いファイルと同じ値になる |
| 公開 API | `DocumentScope`・`ReadingScope` に必須の項目 `afterEof` が増えた。ほかの型と関数は変わらない |
| CI の一覧 | check:engines・check・typecheck・typecheck:tests・build・test・`openspec validate --all`・`spec-ids check` が終了コード 0 |
| 実装後に仕様を読み返した回数 | 1 回（Scenario の「切れ目より前に始まる `N G obj` の数」をテストの期待値に写すとき） |
| 確かめていないこと | Acrobat での表示（検体は用意済み）。暗号化した検体を切ったものは、recover のテストとコーパスの比較には入れていない（verify と reader の応答は pdf-reader-mcp#151 の調査で測った） |
