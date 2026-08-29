# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.1] - 2026-08-29

**`has()` が ISO 32000-2 §7.3.7 を当てていなかった。**

### Fixed

- `has(dict, key)` は `dict.entries.has(key)` を見ていた。§7.3.7 は
  「値が `null` のエントリは、エントリが存在しないのと同じものとして扱う」
  （*A dictionary entry whose value is null shall be treated the same as if the
  entry does not exist*）と定めている。`get` は `dictGet` 経由でこれを当てて
  いたので、**同じファイルの中で `has` と `get` が違う答えを返していた。**

  消費者は `has(descriptor, 'FontFile')` のように**「宣言されているか」**として
  読む。`/FontFile null` の文書に「埋め込まれている」と答えていた。

  向きは 2 つある。「在るべき鍵」の検査は**厳しくなり**、「在ってはならない鍵」
  （`/AA`・`/XFA` など）の検査は**緩くなる**。どちらも条文どおりである。

  🔴 **検体では測れない。** pdf-verify-mcp のコーパス 2,950 件を全部走査して、
  値が `null` のエントリを持つ検体は **0 件**だった。A/B の差 0 件は
  「変わらなかった」ではなく「その形が集合に無い」である。
  `tests/unit/null-valued-entry.test.ts` で 6 件を対にして固定した。

### Added

- `hasRawKey(dict, key)` —— 字面どおり「鍵が書かれているか」。値が `null` でも
  `true` を返す。🔴 これは条文の読み方ではないので判定に使わない。
  コアが `dictGet` / `dictGetRaw` で引いているのと同じ線をここでも引く。
- `refKey(ref)` と `numbersOf(doc, value)` —— `@shuji-bonji/pdf-constraints` の
  `src/facts/cos.ts` が別に持っていた 2 つ。COS の読み口を family に 1 つへ
  寄せる（ADR-0010 の受入 2）ために移した。

## [0.1.0] - 2026-08-29

### Added

- 最初の版。pdf-verify-mcp 0.21.1 の `src/services/` から 3 ファイル 1,189 行を
  そのまま移した（ADR-0010）。`cos.ts` / `xref-walk.ts` / `document.ts`。
  中身は 1 行も書き換えていない。
- `onDebug` を足した。切り出すときに落とした `logger` の代わりで、
  渡さなければ何も出力しない。🔴 stdout に書く関数を渡さないこと。
- `XrefKind` と `ReadingScope` をこのパッケージで定義して export する
  （消費者は再 export で受ける）。

### 受入

- pdf-verify-mcp の A/B が **差 0 件**（2,950 検体 × 7 ツール = 20,650 呼び出し）。
  同じコードの置き場所が変わるだけなので、差が出たら移し方を間違えている。
