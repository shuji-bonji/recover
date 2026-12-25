# @normativepdf/recover

相互参照表が ISO 32000-2 §7.5 のとおりでない PDF を、読める範囲まで読む。

`startxref` から `/Prev` を順に辿る。辿れなければ 1 つ前の `startxref` を試す。
それでも節が 1 つも読めなければ、ファイルの中の `N G obj` を数え上げて表を組み直す。
そして **どこまで読んだかを返り値に入れて返す。**

> 🔴 **このパッケージは適合を判定しない。** `DocumentScope` と `ReadingScope` が
> 答えるのは「どこまで読んだか」だけで、「条文に適合しているか」ではない。
> 適合の判定は利用する側が行う。

## なぜコアと別のパッケージなのか

[normativepdf](https://github.com/shuji-bonji/normativepdf) は §7.5 を条文どおりに
読み、条文に反する文書は受け取らずに例外を投げる。それは正しい。
ただし監査に持ち込まれる文書は壊れていることが多く、受け取らないだけで終わると、
その文書に何が書いてあるかを誰も見ないまま終わる。

このパッケージはコアの外側にある。コアが「条文に反するので受け取らない」と言い、
こちらが「受け取らなかった文書をどう読むか」を持つ。読み直す手順には推測が入る
（1 つ前の `startxref` を試す・巡回を検出する・表を組み直す）ので、
条文どおりに読むことを 2,907 件の検体で検査しているコアには入れない。
決めた経緯は [ADR-0010](https://github.com/shuji-bonji/normativepdf/blob/main/docs/adr/0010-recover-package.md)。

## インストール

```sh
npm install @normativepdf/recover
```

依存しているのは `normativepdf` 1 つだけである。

## 使い方

```ts
import { openDocument, toReadingScope } from '@normativepdf/recover';

const { doc, scope } = await openDocument(bytes);

if (scope.reconstructed) {
  // このとき相互参照表は、ファイルが持っているものではなく、
  // このパッケージが組み直したものである。報告の読み手に伏せてよい事実ではない。
}

// 出力に載せる形（COS 辞書を落としたもの）
const declared = toReadingScope(scope);
```

`openDocument` は 2 段になっている。

1. まず `parsePdf` に渡す。読めたらその結果をそのまま使う（**手を加えない**）
2. 断られたら、下の手順で読み直して文書を組み立てる

pdf-verify-mcp の検体 2,947 件では、2,930 件が 1 で読める。2 に入るのは残り 17 件
だけで、その 17 件だけが「ライブラリが読んだ結果」ではなくなる。
どちらだったかは `scope.recovered` が持っている。

### ファイル全体をメモリーに置かずに読む

`openDocument`・`walkXrefChain`・`findOrigin` は、バイト列の代わりに normativepdf の
読み口（`ByteSource`。`length`・同期の `read(start, end)`・任意の `blockSize` を持つ
オブジェクト）も受け取る（0.2.0）。壊れていない文書で読むのは、ヘッダー・ファイルの
末尾・相互参照節・求めたオブジェクトの範囲だけになる。最後の `startxref` を、ファイルの
末尾から探して先に試すため（ISO 32000-2 R-7.5.5-1）。読み直しが要る文書は、節を探す・
表を組み直すのにすべてのバイトを見る必要があるので、全体を 1 度だけ読む。バイトの読み方と
塊の保存は、呼び出し側が決める。normativepdf のコーパス（2,925 件）で、答え（`scope`・
相互参照表・全オブジェクト）は、0.1.3 に全体を渡したときと同じ（`scripts/source-corpus.mjs`）。

## 読み直す手順は 4 つ

1. 最後の `startxref` が読めなければ、1 つ前の `startxref` を順に試す
   （試したことは `newestSectionUnreadable` に入れる）
2. `/Prev` が正の整数でなければ、そこで辿るのをやめる。
   このとき「最後まで辿れた」とは言わない
3. 巡回している場合と、200 リビジョンを超えた場合は止める
4. 線形化（Annex F）の 2 つの節は、1 リビジョンとして数える

辿るのをやめた理由は `scope.chainStop.kind` に入る。値は normativepdf と同じ 5 つ
（`complete` / `prev-zero` / `unreadable` / `cyclic` / `malformed`）。
**「最後まで辿れた」と「これ以上辿れなかった」は別の値になる。**

## 最後の `%%EOF` より後ろにあるバイト

増分更新（ISO 32000-2 §7.5.6）の途中で切れたファイルは、エラーなく読めます。最後の `startxref` が前の版のものになるので、前の版がそのまま読まれ、`scope.recovered` は `false`、`chainStop.kind` は `complete` になります。足しかけの分（署名など）は読まれません。このことは `scope.afterEof` に出ます。

| 項目 | 意味 |
| --- | --- |
| `afterEof.bytes` | 最後の `startxref` の後ろにある `%%EOF` より後ろで、最初の空白でないバイトからファイルの末尾までの長さ。空白だけなら `0` |
| `afterEof.objects` | そこにある `N G obj` の数 |
| `afterEof: null` | 測る起点が無い（ファイルに `startxref` が無い、または最後の `startxref` の後ろに `%%EOF` が無い） |

§7.5.5 は、ファイルの最後の行が `%%EOF` だけであることを求めています。`bytes` が 0 でないファイルは、この要求を満たしていません。`objects` が 1 以上のファイルは、更新が完結していない見込みがあります。recover は数を返すだけで、そう読むかどうかは利用側が決めます。normativepdf のコーパス（2,914 個）では、2,912 個が `{ bytes: 0, objects: 0 }`、2 個がバイトだけで、オブジェクトがあるものは 0 個でした。

## デバッグ出力

既定では何も出力しない。要るなら出力する関数を渡す。

```ts
await openDocument(bytes, {
  onDebug: (context, message) => process.stderr.write(`[${context}] ${message}\n`),
});
```

> 🔴 **stdout に書く関数を渡さないこと。** このパッケージを最初に使うのは
> MCP サーバで、そこでは stdout に書いたバイトが JSON-RPC のメッセージとして
> 読まれ、パースに失敗する。

## 入っているもの

| ファイル | 中身 |
|---|---|
| `cos.ts` | COS を読むための関数（`asDict` / `asRef` / `tryResolve` / `enumerateObjects` / `decodedBytes` など）。**ここに判定は書かない** |
| `xref-walk.ts` | `walkXrefChain` と `reconstructXref`、および上の 4 つの手順。`findOrigin` / `readToken` などのバイト操作も |
| `document.ts` | `openDocument` / `DocumentScope` / `toReadingScope` |

pdf-verify-mcp 0.21.1 の `src/services/` から、1,189 行をそのまま移したものである。
移したときに出力が変わっていないことは、検体 2,950 件 × ツール 7 本 =
20,650 回の呼び出しで差が 0 件であることを確かめてある。

## ライセンス

MIT
