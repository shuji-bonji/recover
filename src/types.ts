/**
 * `@normativepdf/recover` の型。
 *
 * `ReadingScope` は `DocumentScope`（`document.ts`）と対で意味を持つ ——
 * 前者が外に出す形、後者が COS 辞書まで持つ内側の形である。
 */

/**
 * デバッグ出力を受け取る関数。渡さなければ何も出力しない。
 *
 * 🔴 **stdout に書く関数を渡さないこと。** このパッケージを最初に使うのは
 * MCP サーバで、そこでは stdout に書いたバイトが JSON-RPC のメッセージとして
 * 読まれ、パースに失敗する。
 */
export type DebugSink = (context: string, message: string) => void;

/** Which form of cross-reference section a revision used */
export type XrefKind = 'table' | 'stream' | 'hybrid';

/**
 * どこまで読んだか —— **判定ではなく、判定の射程**。
 *
 * 同じ規則を当てても、読めた範囲が違えば答えが違う。この構造体が無いと
 * 「制約に違反していない」と「その対象を観測していない」が同じ顔をする。
 * だから報告の**先頭**に置く（消費者の出力でも）。
 *
 * 🔴 `reconstructed: true` のとき、相互参照表は **このパッケージが組み直したもの**で
 * あって、ファイルが持っているものではない。監査の読み手に伏せてよい事実ではない。
 *
 * `DocumentScope`（内部）から `encryptDict` を落としたもの。
 * COS 辞書は JSON にすると内部表現が出るので外には出さない。
 */
export interface ReadingScope {
  /** true = ライブラリがそのまま読んだのではなく、回復方針で組み立てた */
  recovered: boolean;
  /**
   * 回復に入った理由 —— ライブラリが投げた、条文を名指しするエラーの文面。
   *
   * 🔴 **文面で分岐しないこと。** これは normativepdf のメッセージそのままで、
   * 版が上がれば言い回しが変わる。分岐するなら `recovered` と `chainStop.kind`。
   */
  refusal: string | null;
  /** チェーンの歩きがどこで止まったか（§7.5.6） */
  chainStop: { kind: string; offset?: number; reason?: string };
  /** 最後の `startxref` が読めず、古い入口から入った = 末尾のバイトは代表されていない */
  newestSectionUnreadable: boolean;
  /**
   * 読めた相互参照節の数。数えられなかったときは `null`。
   * `0` は「節が 1 つも読めなかった」という観測結果のときだけ。
   */
  sections: number | null;
  /** チェーンが止まったあと、`startxref` の値も頼りに読み進めた */
  continuedPastStop: boolean;
  /** 表に載っていないオブジェクトを数え上げて埋めた数（表にある定義は上書きしない） */
  filledFromScan: number;
  /** 🔴 相互参照表を組み直した。ファイルが持っている表ではない */
  reconstructed: boolean;
  /** 相互参照表に載っているオブジェクトの数 */
  objects: number;
  /** trailer に `/Encrypt` がある（§7.6） */
  encrypted: boolean;
  /** 暗号化文書の鍵が導けた。false のときオブジェクトは 1 つも読めない（ADR-0008） */
  authenticated: boolean;
  /**
   * 最後の `startxref` の後ろにある最初の `%%EOF` より後ろ（§7.5.5）。
   * `bytes` は最初の空白でないバイトから末尾までの長さ、`objects` はそこにある
   * `N G obj` の数。起点が無いときは `null`。
   *
   * 🔴 `objects` が 1 以上なら、増分更新の途中で切れた見込みがあり、読んでいるのは
   * 前の版である。`recovered` は `false` のままなので、この項目でしか分からない。
   */
  afterEof: { bytes: number; objects: number } | null;
}
