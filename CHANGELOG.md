# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
