# Tasks

## 0. 前提

- [x] 0.1 測定（pdf-reader-mcp#151）: 増分更新の途中で切れた検体（相互参照表・相互参照ストリーム・暗号化）で、verify と reader が署名 0 個と答えることを確かめた
- [x] 0.2 条文の確認（pdf-spec-mcp 0.15.0、ISO 32000-2 §7.5.5・§7.5.6・§7.5.8・Annex C.4）
- [x] 0.3 起点の定義でコーパス 2,914 個を数えた（空白だけ 2,912・バイトだけ 2・`N G obj` あり 0）

## 1. 承認（人が判断する）

- [ ] 1.1 人が `proposal.md` の front matter に `approved: YYYY-MM-DD` と `pr: N` を書く

## 2. 受入テスト

- [ ] 2.1 `tests/unit/after-eof.test.ts`: DOCUMENT-005 の Scenario 7 件（検体はテストの中で組む）
- [ ] 2.2 変更前の `src/` で落ちることを確かめる

## 3. 実装

- [ ] 3.1 `src/document.ts`: `DocumentScope.afterEof`、3 つの経路で同じ関数から値を入れる、`toReadingScope`
- [ ] 3.2 `src/types.ts`: `ReadingScope.afterEof`
- [ ] 3.3 `src/xref-walk.ts` か `src/byte-input.ts`: 最後の `startxref` から末尾までを読んで数える関数（`N G obj` の数え方は `scanIndirectObjects` と同じ）

## 4. 確かめる

- [ ] 4.1 公開版 0.2.3 とこの版で、normativepdf のコーパス 2,914 個と pdf-reader-mcp#151 の検体 7 個の `scope` を比べる。差は `afterEof` の追加だけ。`afterEof` の内訳が 0.3 の数と合う
- [ ] 4.2 CI の一覧（check:engines・check・typecheck・typecheck:tests・build・test・`openspec validate --all`・`spec-ids check`）が終了コード 0
- [ ] 4.3 CHANGELOG（`[Unreleased]`）・README（英・日）

## 5. 取り込み

- [ ] 5.1 `openspec archive bytes-after-eof`
- [ ] 5.2 `record.md`
