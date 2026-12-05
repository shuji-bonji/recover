# CLAUDE.md — @normativepdf/recover

> 仕様の正本は `openspec/specs/`（OpenSpec）。仕様 ID・PR の種類・承認の記録の規則は [AGENTS.md](./AGENTS.md)。

相互参照表が ISO 32000-2 §7.5 のとおりでない PDF と、`/Prev` のチェーンが途中で止まった PDF を、読める範囲まで読むパッケージ。normativepdf（コア）が受け取らない文書をどう読むかの方針を持ち、どこまで読んだかを `DocumentScope`・`ReadingScope` で返す。適合は判定しない。経緯は normativepdf の [ADR-0010](https://github.com/shuji-bonji/normativepdf/blob/main/docs/adr/0010-recover-package.md)。

## モジュール

| ファイル | 役割 |
|---|---|
| `src/document.ts` | `openDocument`・`DocumentScope`・`toReadingScope` |
| `src/xref-walk.ts` | `startxref` → `/Prev` の歩きと回復方針（古い `startxref`・巡回・表の組み直し） |
| `src/cos.ts` | COS の読み口。判定は書かない |

## 開発規律

1. **条文ファースト。** 実装仕様を決める前に、`pdf-spec-mcp` で ISO 32000-2 の原文を確かめる。条項番号を推測で書かない。
2. **推測は申告する。** 回復で補ったことは、必ず `scope` に出す。黙って埋めない。
3. **依存は normativepdf 1 つだけ。**

## コマンド

```bash
npm test               # vitest
npm run check          # biome（lint + format）
npm run typecheck
npm run typecheck:tests
npx openspec validate --all && npx spec-ids check
```
