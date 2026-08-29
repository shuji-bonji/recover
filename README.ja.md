# @normativepdf/recover

壊れた相互参照チェーンを読むための**回復方針**。`startxref` → `/Prev` を歩き、
1 節も読めなければ `N G obj` を数え上げて表を組み直し、**どこまで読んだかを申告する**。

[normativepdf](https://github.com/shuji-bonji/normativepdf) は ISO 32000-2 §7.5 を
条文どおりに読み、条文に反する文書を受け取らない。それは正しいが、監査に持ち込まれる
文書こそ壊れている。このパッケージはその隣に立つ ——
**コアが「受け取らない」と言い、こちらが「受け取らなかったときにどうするか」を持つ。**

> 🔴 **判定は入っていない。** `DocumentScope` / `ReadingScope` は「どこまで読んだか」で
> あって、「条文に適合しているか」ではない。適合の判定は消費者の仕事である。

## インストール

```sh
npm install @normativepdf/recover
```

依存は `normativepdf` 1 つだけ。

## 使う

```ts
import { openDocument, toReadingScope } from '@normativepdf/recover';

const { doc, scope } = await openDocument(bytes);

if (scope.reconstructed) {
  // 相互参照表はファイルが持っているものではなく、こちらが組み直したものである。
  // 報告の読み手に伏せてよい事実ではない。
}

// 出力に載せる形（COS 辞書を落とす）
const declared = toReadingScope(scope);
```

`openDocument` は 2 段である。

1. `parsePdf` に渡す。読めたらそれをそのまま使う（**方針を挟まない**）
2. 断られたら回復方針で歩き、読めた節から文書を組み立てる

pdf-verify-mcp のコーパス 2,947 検体では、2,930 件が 1 で読める。
回復方針が当たるのは残り 17 件だけで、そこだけが「ライブラリの答え」ではない。
どちらだったかは `scope.recovered` が申告する。

## 回復方針は 4 つ

1. 最後の `startxref` が読めなければ、古い入口を順に試す（試したことは申告する）
2. `/Prev` が正の整数でなければ、そこで打ち切る —— 「きれいに終わった」とは言わない
3. 巡回と `MAX_REVISIONS` で止める
4. 線形化（Annex F）の 2 節は 1 リビジョンに畳む

止まり方は normativepdf と同じ 5 値（`complete` / `prev-zero` / `unreadable` /
`cyclic` / `malformed`）で `scope.chainStop.kind` に出る。
**「終わりまで来た」と「これ以上行けなかった」は別の事実である。**

## デバッグ

このパッケージは既定でどこにも出さない。要るなら届け先を渡す。

```ts
await openDocument(bytes, {
  onDebug: (context, message) => process.stderr.write(`[${context}] ${message}\n`),
});
```

> 🔴 **stdout に書く実装を渡さないこと。** 第 1 消費者は MCP サーバであり、
> stdout は JSON-RPC の通り道である。

## 何が入っているか

| 出すもの | 中身 |
|---|---|
| `cos.ts` | COS の読み口（`asDict` / `asRef` / `tryResolve` / `enumerateObjects` / `decodedBytes` …）。**判定は書かない** |
| `xref-walk.ts` | `walkXrefChain` / `reconstructXref` と回復方針。`findOrigin` / `readToken` などのバイト操作も |
| `document.ts` | `openDocument` / `DocumentScope` / `toReadingScope` |

## 決裁

[ADR-0010](https://github.com/shuji-bonji/normativepdf/blob/main/docs/adr/0010-recover-package.md)
—— なぜコアにも `@normativepdf/document` にも入れないか。

## ライセンス

MIT
