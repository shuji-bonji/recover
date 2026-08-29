/**
 * `@normativepdf/recover` —— 壊れた相互参照チェーンを読むための回復方針。
 *
 * normativepdf は §7.5 を条文どおりに読み、条文に反する文書を受け取らない
 * （[DESIGN §4.2](https://github.com/shuji-bonji/normativepdf) の「自前で検証器を持たない」）。
 * その「消費者側に残した回復方針」がここにある。
 *
 * 🔴 **判定は書かない。** `DocumentScope` / `ReadingScope` は「どこまで読んだか」で
 * あって、「条文に適合しているか」ではない。適合の判定は消費者の仕事である
 * （ADR-0010）。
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
  type IndirectEntry,
  integerOf,
  type Lookup,
  nameOf,
  numberOf,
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
