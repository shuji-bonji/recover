/**
 * `@normativepdf/recover`
 *
 * 相互参照表が ISO 32000-2 §7.5 のとおりでない PDF を、読める範囲まで読む。
 *
 * normativepdf は §7.5 を条文どおりに読み、条文に反する文書は受け取らずに
 * 例外を投げる（DESIGN §4.2「自前で検証器を持たない」）。受け取らなかった文書を
 * どう読むかは、そこでは決めずに利用側へ残してある。それをここに置いた。
 *
 * 🔴 **このパッケージは適合を判定しない。** `DocumentScope` と `ReadingScope` が
 * 答えるのは「どこまで読んだか」だけで、「条文に適合しているか」ではない。
 * 適合の判定は利用する側が行う（ADR-0010）。
 */

export {
  asArray,
  asDict,
  asRef,
  asStream,
  boolOf,
  bytesOf,
  decodedBytes,
  dictOfStream,
  enumerateDicts,
  enumerateObjects,
  get,
  has,
  hasRawKey,
  type IndirectEntry,
  integerOf,
  type Lookup,
  nameOf,
  numberOf,
  numbersOf,
  refKey,
  resolved,
  textOf,
  tryGet,
  tryResolve,
} from './cos.js';
export {
  type DocumentScope,
  type OpenedDocument,
  type OpenOptions,
  openDocument,
  toReadingScope,
} from './document.js';
export type { DebugSink, ReadingScope, XrefKind } from './types.js';
export {
  findOrigin,
  indexOfBytes,
  isDelimiter,
  isWhitespace,
  LATIN1,
  readToken,
  reconstructXref,
  skipWhitespace,
  type WalkedChain,
  type WalkedSection,
  type WalkOptions,
  walkXrefChain,
} from './xref-walk.js';
