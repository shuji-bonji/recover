# record: byte-source

PDF family の OpenSpec + spec-ids 導入（pdf-agent-stack `docs/specs/31`）のもとでの、recover の 1 件目の記録です。書式は計画 §8 です。時刻は JST です。

| 項目 | 記録 |
| --- | --- |
| 版 | OpenSpec 1.14.1 / spec-ids 0.5.0 / @normativepdf/recover 0.1.3 → 0.2.0（2026-12-05 に人が決定）/ normativepdf 0.9.1 → 0.10.0 / Claude（claude.ai、モデル claude-opus-5-5）/ 2026-12-05 |
| きっかけ | pdf-reader-mcp#59 の段階 4。`openDocument` が、壊れていない文書でも `walkXrefChain` の `collectStartxrefTargets` でファイル全体を走査していた |
| 前提の確認 | #59 の手順 0。最初の形（入口だけ末尾で決め、`startxref` の一覧を作らない）は、`/Prev 0` で切れた検体で答えを変えた（リビジョン 8 → 2）。チェーンが止まったら一覧を集め直す形で、コーパス 2,917 件と qpdf の 8 種類で差 0 件 |
| PR の切り方 | 4 本。OpenSpec の導入 `chore/openspec-init`（#1）→ 初版起こし `spec-init/document`（#2）・`spec-init/xref-walk`（#3）→ 実装 PR `feat/byte-source`（#4、1 PR 運用） |
| 人が判断した箇所 | (1) recover に OpenSpec を起こす。(2) 版 0.2.0。(3) Claude の GitHub App に recover を足す（最初は push が 403）。(4) `approved`・`pr` の記入。capability の切り方（`document`・`xref-walk`・`cos`）と ID の接頭辞（`RECOVER`）はエージェントの案のまま |
| 仕様の確認 | pdf-spec-mcp で R-7.5.5-1・R-7.5.5-3・§7.5.6・§7.5.8.1・§7.5.8.2 を引いた。この変更は読むバイトの範囲と順番を変えるだけで、解釈は変えない |
| 仕様と実装のずれ | 0 件 |
| エージェントが仕様に無い振る舞いを実装した件数 | 0 件。`src/byte-input.ts`（読み口と `Uint8Array` の違いの吸収・全体を 1 度だけ読んで使い回す）は design.md の「1 回の `openDocument` の中で全体を読むのは 1 度だけ」の実装 |
| テスト | 19 → 25 件。受入テスト 6 件は変更前の `src/` で全件落ちた（読み口を `Buffer.from` に渡せない）。計器の確認として、(a) チェーンが止まっても一覧を集め直さない形にすると XREF-WALK-003 が落ち、(b) 全体の使い回しを外すと DOCUMENT-004「1 度だけ」が落ち、(c) 末尾を先に試すのをやめると「全体を読まない」の 2 件が落ちた |
| 🔴 計器の限界 | (a) の壊し方では、DOCUMENT-004「読み口で開いた文書は `Uint8Array` で開いた文書と同じ」は落ちなかった。両方が同じ誤りを通ると答えがそろって変わる。そのためコーパスの比較は、変更前の版（npm の 0.1.3）を基準に置いた。基準との比較は (a) の形のビルドで `dss-pades-5sigs-doctimestamp-w2.pdf` を差として出し、読み口どうしの比較は出さなかった |
| テストの作りの誤り（1 件、直した） | DOCUMENT-004「1 度だけ」を最初 `blockSize` 65,536 で書き、64 KiB 未満の検体では塊読み 1 回が `read(0, length)` と同じ形になって 11 回と数えた。`blockSize` 7 にした |
| コーパス | `scripts/source-corpus.mjs`。基準 0.1.3 に `Uint8Array` を渡した答え・この版に `Uint8Array` を渡した答え・この版に読み口（`blockSize` 7・65,536）を渡した答えを比べた。veraPDF-corpus 2,907 件と qpdf の 8 種類で 3 つとも差 0 件。pdf20examples と `_wout`（10 件）は `blockSize` 1 も加えて差 0 件。読み口に渡すバイト列の末尾 4 KiB を 0 で埋めると 10 件中 10 件で差が出た |
| 測定 | 10.37 MiB の検体を `blockSize` 65,536 の読み口で開いてページの木まで読むと、元・AES-256・オブジェクトストリーム・線形化は 192 KiB、末尾の `startxref` を壊したものは全体 |
| 公開 API | `openDocument`・`walkXrefChain`・`findOrigin` の第 1 引数が `ByteInput` に広がった。ほかの公開の関数の型は変わらない |
| CI の一覧 | check:engines・check・typecheck・typecheck:tests・build・test が終了コード 0。`openspec validate --all`・`spec-ids check` は archive の後に回す |
| 実装後に仕様を読み返した回数 | 1 回（DOCUMENT-004 の「全体を 1 度だけ読む」をテストに写すとき） |
