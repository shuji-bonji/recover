# Tasks

## 0. 前提

- [x] 0.1 pdf-reader-mcp#59 の手順 0（`Proxy` の代役をコーパス 2,917 件と qpdf で作った 8 種類で回し、チェーンが止まったら一覧を集め直す形で答えの差 0 件）
- [x] 0.2 normativepdf 0.10.0 の公開（読み口 `ByteSource`）
- [x] 0.3 `document`・`xref-walk` の初版起こし（#2・#3）

## 1. 受入テスト

- [ ] 1.1 `tests/unit/byte-source.test.ts`: DOCUMENT-004 の 3 件・XREF-WALK-002 の 2 件・XREF-WALK-003 の 1 件（読んだ範囲を記録するテストの読み口と、`/Prev 0` で切れた 3 リビジョンの検体を作る）
- [ ] 1.2 変更前の `src/` で落ちることを確かめる。XREF-WALK-003 は変更前に通る（いまの振る舞いを固定するテスト）ので、手順 0 の最初の形（一覧を集め直さない）にすると落ちることで確かめる

## 2. 実装

- [ ] 2.1 `package.json`: normativepdf を 0.10.0 に
- [ ] 2.2 `src/xref-walk.ts`: 末尾の `startxref` を先に試す・チェーンが止まったら一覧を集める・`findOrigin` と線形化の判定を範囲読みに・壊れた経路は全体を 1 度だけ読む
- [ ] 2.3 `src/document.ts`: `openDocument` が `ByteInput` を受け取る・`headerVersionOf` と `readEncryptDict` を範囲読みに・`reconstructXref` に渡す全体を使い回す

## 3. 確かめる

- [ ] 3.1 `scripts/source-corpus.mjs`: 変更前の recover 0.1.3（npm）と変更後（`Uint8Array`・読み口 7・65,536）の答えを、normativepdf のコーパス 2,917 件で比べ、差 0 件。計器を壊すと差が出ることを先に確かめる
- [ ] 3.2 CI の一覧（check:engines・check・typecheck・typecheck:tests・build・test・`openspec validate --all`・`spec-ids check`）が終了コード 0
- [ ] 3.3 CHANGELOG・版（0.2.0）・README（英・日）

## 4. 承認と取り込み（人が判断する）

- [ ] 4.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く
- [ ] 4.2 `openspec archive byte-source`
