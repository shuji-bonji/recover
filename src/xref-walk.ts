/**
 * 相互参照チェーンの歩きと、その**回復方針**。
 *
 * normativepdf は §7.5 を条文どおりに読み、回復方針を持たない —— `readXrefSectionAt` の
 * doc コメントが「自分で歩く消費者のために公開している。第 1 消費者は pdf-verify-mcp の
 * revision diff」と名指ししているとおり、ここがその方針の置き場である。
 *
 * **なぜ 1 か所なのか**（2026-08-28 の実測。ADR-0010 が器を決めた）:
 * この方針は revision diff だけのものではない。文書を開く入口（`pdf-parser.ts`）も
 * 同じ判断を要る —— コーパス 2,947 検体のうち 17 件は、入口の節や `startxref` が
 * 条文に反していて `parsePdf` が受け取らない。方針が 2 か所にあると、
 * 「この文書をどこまで読んだか」の答えがツールによって割れる。
 *
 * 方針は 4 つ:
 *   1. 最後の `startxref` が読めなければ、古い入口を順に試す（試したことは申告する）
 *   2. `/Prev` が正の整数でなければ、そこで打ち切る —— 「きれいに終わった」とは言わない
 *   3. 巡回と `MAX_REVISIONS` で止める
 *   4. 線形化（Annex F）の 2 節は 1 リビジョンに畳む
 *
 * ここに判定は書かない。どこまで読めたかを返すだけで、それをどう読むかは呼び出し側が決める。
 */

import {
  ByteCursor,
  type CosDict,
  type CosObject,
  dictGet,
  parseIndirectObject,
  parseObject,
  readXrefSectionAt,
  TokenReader,
  type XrefChainStop,
  type XrefEntry,
  type XrefSection,
} from 'normativepdf';
import {
  type ByteInput,
  indexOfInput,
  lastIndexOfInput,
  readRange,
  wholeOf,
} from './byte-input.js';
import type { DebugSink, XrefKind } from './types.js';

const CONTEXT = 'xref-walk';

/** Guard against a malformed `/Prev` cycle. */
const MAX_REVISIONS = 200;
/** How far into the file the linearisation dictionary is looked for. */
const LINEARIZED_HEADER_SCAN = 1024;

export const LATIN1 = new TextDecoder('latin1');

/**
 * 歩いて読めた 1 つの相互参照節。offset は絶対位置に直してあり、entries は
 * 線形化の畳み込みのために可変にしてある。`trailer` は文書を組み立てる側が要る。
 */
export interface WalkedSection {
  /** Absolute byte offset of the cross-reference section (`origin + offset`) */
  offset: number;
  kind: XrefKind;
  entries: Map<number, XrefEntry>;
  /** Object number of the cross-reference stream itself, when it is one */
  selfObjectNumber: number | null;
  /** Trailer dictionary of this section (§7.5.5 Table 15; Table 17 for streams) */
  trailer: CosDict;
}

/** 歩いた結果。`sections` は古い順。 */
export interface WalkOptions {
  /**
   * チェーンが途中で止まったあと、**まだ読んでいない `startxref` の値**から読み続ける。
   *
   * 既定は false —— リビジョンの一覧（`revision-diff`）はチェーンが言うとおりに
   * 読むべきで、続きを勝手に足すと「歩き切った」と同じ顔になる。
   * true にするのは**文書を組み立てられないとき**だけである（目録に届かない、など）。
   * そのときは「ここから先は `/Prev` ではなく `startxref` を頼りに読んだ」という
   * 別の事実になるので、`continuedPastStop` で申告する。
   */
  continuePastStop?: boolean;
  /**
   * 読めなかった節の申告先。既定は「どこにも出さない」。
   * 🔴 stdout に書く実装を渡さないこと（`DebugSink`）。
   */
  onDebug?: DebugSink;
}

export interface WalkedChain {
  /** §7.5.2 の原点（`%PDF-` の位置）。節の offset は絶対、エントリの offset は原点相対 */
  origin: number;
  sections: WalkedSection[];
  /**
   * 歩きがどこで止まったか。normativepdf と同じ 5 値
   * （`complete` / `prev-zero` / `unreadable` / `cyclic` / `malformed`）。
   * 🔴 「終わりまで来た」と「これ以上行けなかった」は別の事実である。
   */
  stop: XrefChainStop;
  /** チェーンを最後まで辿れなかった（巡回・上限・辿れない `/Prev`） */
  truncated: boolean;
  /** 最後の `startxref` が読めず、古い入口から入った = 末尾のバイトはどの節にも代表されていない */
  newestSectionUnreadable: boolean;
  /** 線形化（Annex F）の 2 節を 1 リビジョンに畳んだ */
  linearized: boolean;
  /** 止まったあと、`startxref` の値から読み続けた（`continuePastStop`） */
  continuedPastStop: boolean;
}

/* ------------------------------------------------------------------ *
 * byte helpers
 * ------------------------------------------------------------------ */

export function isWhitespace(byte: number): boolean {
  return (
    byte === 0x20 ||
    byte === 0x0a ||
    byte === 0x0d ||
    byte === 0x09 ||
    byte === 0x0c ||
    byte === 0x00
  );
}

export function isDelimiter(byte: number): boolean {
  return (
    byte === 0x28 || // (
    byte === 0x29 || // )
    byte === 0x3c || // <
    byte === 0x3e || // >
    byte === 0x5b || // [
    byte === 0x5d || // ]
    byte === 0x7b || // {
    byte === 0x7d || // }
    byte === 0x2f || // /
    byte === 0x25 // %
  );
}

/** Zero-copy Buffer view, so keyword scans use the native search. */
function asBuffer(bytes: Uint8Array): Buffer {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function indexOfBytes(hay: Uint8Array, needle: string, from: number): number {
  return asBuffer(hay).indexOf(needle, Math.max(0, from), 'latin1');
}

export function skipWhitespace(bytes: Uint8Array, index: number): number {
  let i = index;
  while (i < bytes.length) {
    if (isWhitespace(bytes[i])) {
      i += 1;
      continue;
    }
    // A comment runs to the end of the line and counts as whitespace.
    if (bytes[i] === 0x25) {
      while (i < bytes.length && bytes[i] !== 0x0a && bytes[i] !== 0x0d) i += 1;
      continue;
    }
    break;
  }
  return i;
}

/** Read the next whitespace/delimiter-terminated token. */
export function readToken(
  bytes: Uint8Array,
  index: number,
): { token: string; next: number } | null {
  const start = skipWhitespace(bytes, index);
  if (start >= bytes.length) return null;
  let end = start;
  if (isDelimiter(bytes[end])) {
    // Names and dictionary markers are handled by their own readers.
    return { token: String.fromCharCode(bytes[end]), next: end + 1 };
  }
  while (end < bytes.length && !isWhitespace(bytes[end]) && !isDelimiter(bytes[end])) end += 1;
  return { token: LATIN1.decode(bytes.subarray(start, end)), next: end };
}

/* ------------------------------------------------------------------ *
 * cross-reference sections — read by normativepdf, recovered here
 * ------------------------------------------------------------------ */

/**
 * §7.5.2 — "byte offsets shall be calculated from the PERCENT SIGN" of the
 * `%PDF-` header, which need not be at byte 0. A file with no header at all is
 * not dismissed here (that is the validator's verdict, not this module's): the
 * origin falls back to 0 so the chain can still be described.
 */
export function findOrigin(bytes: ByteInput): number {
  return Math.max(0, indexOfInput(bytes, '%PDF-', 0));
}

/**
 * Read the single cross-reference section addressed at `offset`, or `null` when
 * normativepdf cannot read it. The library throws by design — an unreadable
 * section is an error there, because merging a partial chain would silently
 * lose objects. Here it is a fact to report, so the throw is caught and the
 * caller turns it into `truncated` / `newestSectionUnreadable`.
 */
interface SectionRead {
  revision: WalkedSection;
  prev: PrevLink;
}

async function readSection(
  bytes: ByteInput,
  origin: number,
  offset: number,
  onDebug?: DebugSink,
): Promise<SectionRead | null> {
  if (offset <= 0 || origin + offset >= bytes.length) return null;
  let section: XrefSection;
  try {
    section = await readXrefSectionAt(bytes, offset, origin);
  } catch (error) {
    onDebug?.(CONTEXT, `cross-reference section at ${offset} is unreadable: ${String(error)}`);
    return null;
  }
  return {
    revision: {
      offset: origin + section.offset,
      kind: section.kind,
      entries: new Map(section.entries),
      selfObjectNumber: section.selfObjectNumber ?? null,
      trailer: section.trailer,
    },
    prev: readPrev(section),
  };
}

/**
 * The `/Prev` of a section's trailer (§7.5.5 Table 15; Table 17 for streams).
 *
 * Three outcomes, deliberately distinguished: `end` (no entry — the chain is
 * complete), an offset to follow, or `malformed`. normativepdf rejects a
 * non-integer `/Prev` outright; this module reports it as a chain that could
 * not be followed to the end, which is what the DocMDP assessment has to know.
 */
type PrevLink =
  | { kind: 'end' }
  | { kind: 'zero' }
  | { kind: 'malformed' }
  | { kind: 'at'; offset: number };

function readPrev(section: XrefSection): PrevLink {
  const prev = dictGet(section.trailer, 'Prev');
  if (prev === undefined) return { kind: 'end' };
  if (prev.kind === 'integer' && prev.value > 0) return { kind: 'at', offset: prev.value };
  // `/Prev 0` と「整数ですらない `/Prev`」は別の事実として運ぶ（§7.5.5 Table 15）。
  if (prev.kind === 'integer') return { kind: 'zero' };
  return { kind: 'malformed' };
}

/** Every `startxref` value in the file, in the order they appear. */
function collectStartxrefTargets(bytes: Uint8Array): number[] {
  const targets: number[] = [];
  let from = 0;
  for (;;) {
    const at = indexOfBytes(bytes, 'startxref', from);
    if (at < 0) break;
    const token = readToken(bytes, at + 'startxref'.length);
    if (token) {
      const value = Number.parseInt(token.token, 10);
      if (!Number.isNaN(value)) targets.push(value);
    }
    from = at + 'startxref'.length;
  }
  return targets;
}

/**
 * The value of the LAST `startxref` in the file, if it parses as a number —
 * found from the end, without reading the rest of the file (R-7.5.5-1:
 * "PDF processors should read a PDF file from its end"). `null` sends the
 * caller to {@link collectStartxrefTargets}, which reads everything; so a value
 * that cannot be read here (a token longer than the window, say) only costs
 * time, never a different answer.
 */
function lastStartxrefTarget(bytes: ByteInput): number | null {
  const at = lastIndexOfInput(bytes, 'startxref');
  if (at < 0) return null;
  const from = at + 'startxref'.length;
  const window = readRange(bytes, from, from + TOKEN_WINDOW);
  const token = readToken(window, 0);
  if (!token) return null;
  // The token reached the end of the window while the file goes on: it may be
  // cut short, so do not trust it.
  if (token.next >= window.length && from + window.length < bytes.length) return null;
  const value = Number.parseInt(token.token, 10);
  return Number.isNaN(value) ? null : value;
}

/** Bytes read after `startxref` to find its value (comments may sit in between). */
const TOKEN_WINDOW = 1024;

/**
 * Walk `startxref` → `/Prev` → … and return the revisions oldest first.
 *
 * Reading each section is normativepdf's job; everything below is the recovery
 * policy that library deliberately leaves to its consumer.
 */
export async function walkXrefChain(
  bytes: ByteInput,
  origin: number = findOrigin(bytes),
  options: WalkOptions = {},
): Promise<WalkedChain | null> {
  // SPEC-RECOVER-XREF-WALK-002: the last `startxref` first. Collecting every
  // `startxref` means scanning the whole file, so it is done only when the last
  // one does not lead to a readable section. The answer is the same either way:
  // the loop below would try exactly this value first (the last numeric target)
  // and stop there if it reads.
  let targets: number[] | null = null;
  let fastEntry: { value: number; section: SectionRead } | null = null;
  const last = lastStartxrefTarget(bytes);
  if (last !== null && last > 0) {
    const section = await readSection(bytes, origin, last, options.onDebug);
    if (section) fastEntry = { value: last, section };
  }
  if (fastEntry === null) targets = collectStartxrefTargets(wholeOf(bytes));

  // Normally the last `startxref` is the entry point. When it does not point
  // at a parseable section the file still has to be described rather than
  // dismissed, so an older entry point is tried — and the fact is reported,
  // because it means the trailing bytes are NOT represented in the diff.
  // The probe's result is kept: re-reading the entry section would decode the
  // same (possibly Flate + predictor) cross-reference stream twice.
  let entry: number | null = fastEntry?.value ?? null;
  let entrySection: SectionRead | null = fastEntry?.section ?? null;
  let newestSectionUnreadable = false;
  for (let i = (targets?.length ?? 0) - 1; entry === null && targets !== null && i >= 0; i -= 1) {
    const probe =
      targets[i] > 0 ? await readSection(bytes, origin, targets[i], options.onDebug) : null;
    if (probe) {
      entry = targets[i];
      entrySection = probe;
      newestSectionUnreadable = i !== targets.length - 1;
      break;
    }
  }
  // 🔴 `startxref` がどれも読めなかった。**それでもこの文書は相互参照節を持っている
  // かもしれない。** 相互参照ストリームは `N G obj` で書かれた普通の間接オブジェクト
  // なので（§7.5.8.1）、走査すれば見つかる。古い形式の表も `xref` キーワードで見つかる。
  //
  // ここで見つけたものは**ファイルが持っている表そのもの**であって、
  // `reconstructXref` の推測ではない。入口を自分で決めた点だけが違うので、
  // `newestSectionUnreadable` を立てて「末尾のバイトを代表していない」と申告する。
  //
  // 出自: 2026-08-30、`ua-broken-startxref.pdf`。`startxref 9999` がファイル長 1,317 の
  // 外を指しており、`targets` は 1 個・それが読めないので null を返していた。
  // 実際には 1105 バイト目に `/Type /XRef` があり、そこを読むと 11 件（うち 7 件は
  // オブジェクトストリームの中）が取れる。組み直しでは上位の 3 件しか見えず、
  // カタログ（オブジェクト 2）に届かない。
  if (entry === null) {
    const scanned = findXrefSectionOffsets(wholeOf(bytes), origin);
    for (let i = scanned.length - 1; i >= 0; i -= 1) {
      const probe = await readSection(bytes, origin, scanned[i], options.onDebug);
      if (probe) {
        entry = scanned[i];
        entrySection = probe;
        newestSectionUnreadable = true;
        options.onDebug?.(CONTEXT, `no startxref target could be read; entered at ${scanned[i]}`);
        break;
      }
    }
  }
  if (entry === null) return null;
  let next: number | null = entry;
  let pending: SectionRead | null = entrySection;

  const sections: WalkedSection[] = [];
  const visited = new Set<number>();
  let stop: XrefChainStop = { kind: 'complete' };
  while (next !== null && next > 0) {
    if (visited.has(next)) {
      stop = { kind: 'cyclic', offset: next };
      break;
    }
    visited.add(next);
    const read: SectionRead | null =
      pending ?? (await readSection(bytes, origin, next, options.onDebug));
    pending = null;
    if (!read) {
      stop = { kind: 'unreadable', offset: next, reason: 'no cross-reference section here' };
      break;
    }
    sections.push(read.revision);
    if (sections.length >= MAX_REVISIONS) {
      stop = {
        kind: 'unreadable',
        offset: next,
        reason: `stopped at ${MAX_REVISIONS} revisions`,
      };
      break;
    }
    if (read.prev.kind === 'end') {
      next = null;
    } else if (read.prev.kind === 'at') {
      next = read.prev.offset;
    } else {
      // A `/Prev` that is present but not a direct positive integer means the
      // chain does not end here — it just cannot be followed. Reporting that as
      // a clean end would let `assessDocMdp` treat an unwalkable tail as "no
      // older revisions", which is the mistake this whole module exists to
      // avoid. [[revision-diff-lies-linearized-and-full-save]]
      stop =
        read.prev.kind === 'zero'
          ? { kind: 'prev-zero', offset: 0 }
          : { kind: 'malformed', offset: 0 };
      next = null;
    }
  }
  let continuedPastStop = false;
  if (options.continuePastStop && stop.kind !== 'complete') {
    // SPEC-RECOVER-XREF-WALK-003: the entry may have been chosen from the last
    // `startxref` alone. Reading on past the stop needs every `startxref`, so
    // collect them now — the same list the entry loop would have used.
    if (targets === null) targets = collectStartxrefTargets(wholeOf(bytes));
    // まだ訪ねていない `startxref` の値を、新しいものから順に試す。
    // ここで足した節は `/Prev` が繋いだものではないので、そう申告する。
    for (let i = targets.length - 1; i >= 0; i -= 1) {
      const target = targets[i];
      if (target <= 0 || visited.has(target)) continue;
      const read = await readSection(bytes, origin, target, options.onDebug);
      if (!read) continue;
      visited.add(target);
      sections.push(read.revision);
      continuedPastStop = true;
      let follow: number | null = read.prev.kind === 'at' ? read.prev.offset : null;
      while (follow !== null && follow > 0 && !visited.has(follow)) {
        visited.add(follow);
        const more = await readSection(bytes, origin, follow, options.onDebug);
        if (!more) break;
        sections.push(more.revision);
        follow = more.prev.kind === 'at' ? more.prev.offset : null;
      }
    }
  }
  const truncated = stop.kind !== 'complete';
  if (sections.length === 0) return null;
  const ordered = sections.reverse();

  // A linearised file (ISO 32000-2 Annex F) carries TWO cross-reference
  // sections for a single save: the first-page section near the top of the
  // file, whose /Prev points at the main section at the bottom. Walking the
  // chain naively turns one save into two "revisions" and reports every object
  // as added. The giveaway is that the newer section sits at a LOWER offset.
  const linearized =
    ordered.length >= 2 &&
    ordered[ordered.length - 1].offset < ordered[ordered.length - 2].offset &&
    /\/Linearized\b/.test(LATIN1.decode(readRange(bytes, origin, origin + LINEARIZED_HEADER_SCAN)));
  if (linearized) {
    const firstPage = ordered.pop();
    const main = ordered[ordered.length - 1];
    if (firstPage && main) {
      for (const [key, entry] of firstPage.entries) main.entries.set(key, entry);
    }
  }

  return {
    origin,
    sections: ordered,
    stop,
    truncated,
    newestSectionUnreadable,
    linearized,
    continuedPastStop,
  };
}

/* ------------------------------------------------------------------ *
 * 相互参照節が 1 つも読めない文書 —— オブジェクトを数え上げて組み直す
 * ------------------------------------------------------------------ */

/**
 * ファイルの中の `N G obj` を数え上げて、相互参照表を組み直す。
 *
 * 🔴 **これは推測である。** ファイルが持っていない表をこちらが作るのだから、
 * 使った文書ではそう申告しなければならない（`DocumentScope.reconstructed`）。
 * それでも refuse より良いのは、監査に持ち込まれる文書こそ壊れているからで、
 * 「読めません」だけを返すと**中に何が書いてあるかを誰も見ないまま終わる**。
 *
 * 呼ぶのは `walkXrefChain` が 1 節も読めなかったときだけ。
 * 後ろにある定義が前の定義を上書きする（増分更新は後ろが新しい・§7.5.6）。
 */
/**
 * ファイルの中の `N G obj` を数え上げる。後ろにある定義が前を上書きする
 * （増分更新は後ろが新しい・§7.5.6）。返すオフセットは `origin` 相対。
 */
function scanIndirectObjects(bytes: Uint8Array, origin: number): Map<number, XrefEntry> {
  const entries = new Map<number, XrefEntry>();
  for (const found of eachIndirectObject(bytes, origin)) {
    entries.set(found.objectNumber, {
      type: 'in-use',
      offset: found.at - origin,
      generation: found.generation,
    });
  }
  return entries;
}

/**
 * `from` 以降にある `N G obj` を、ファイルに現れる順に返す。`at` は `N` の位置（絶対）。
 * `N G` を遡って読むときも `from` より前は見ない。
 */
function* eachIndirectObject(
  bytes: Uint8Array,
  from: number,
): Generator<{ objectNumber: number; generation: number; at: number }> {
  for (let i = from; i + 3 <= bytes.length; i += 1) {
    if (bytes[i] !== 0x6f || bytes[i + 1] !== 0x62 || bytes[i + 2] !== 0x6a) continue; // "obj"
    if (i + 3 < bytes.length && !isWhitespace(bytes[i + 3]) && !isDelimiter(bytes[i + 3])) continue;
    // 直前を遡って `N G` を読む
    let j = i - 1;
    while (j >= from && isWhitespace(bytes[j])) j -= 1;
    const genEnd = j + 1;
    while (j >= from && bytes[j] >= 0x30 && bytes[j] <= 0x39) j -= 1;
    const genStart = j + 1;
    if (genStart === genEnd) continue;
    while (j >= from && isWhitespace(bytes[j])) j -= 1;
    const numEnd = j + 1;
    while (j >= from && bytes[j] >= 0x30 && bytes[j] <= 0x39) j -= 1;
    const numStart = j + 1;
    if (numStart === numEnd) continue;
    const objectNumber = Number.parseInt(LATIN1.decode(bytes.subarray(numStart, numEnd)), 10);
    const generation = Number.parseInt(LATIN1.decode(bytes.subarray(genStart, genEnd)), 10);
    if (!Number.isFinite(objectNumber) || !Number.isFinite(generation)) continue;
    yield { objectNumber, generation, at: numStart };
  }
}

const EOF_MARKER = '%%EOF';

/**
 * ファイルの中で最後の `startxref` の後ろにある最初の `%%EOF` より後ろを測る
 * （SPEC-RECOVER-DOCUMENT-005）。
 *
 * §7.5.5 は、ファイルの最後の行が `%%EOF` だけであることを求める。増分更新（§7.5.6）の
 * 途中で切れたファイルは、最後の `startxref` が前の版のものになり、その `%%EOF` の後ろに
 * 足しかけのオブジェクトが残る。前の版はそのまま読めるので、ほかの項目には何も出ない。
 *
 * - `bytes`: 最初の空白でないバイトから、ファイルの末尾までの長さ。空白だけなら 0
 * - `objects`: そこにある `N G obj` の数（数え方は表を組み直すときと同じ）
 * - `null`: 起点が無い（`startxref` が無い・最後の `startxref` の後ろに `%%EOF` が無い）
 *
 * 🔴 **観測であって、判定ではない。**「増分更新が途中で切れた」と言うのは利用側である。
 * 読むのは最後の `startxref` から末尾までで、条文どおりの文書では数十バイト。
 */
export function measureAfterEof(bytes: ByteInput): { bytes: number; objects: number } | null {
  const lastStartxref = lastIndexOfInput(bytes, 'startxref');
  if (lastStartxref < 0) return null;
  const eof = indexOfInput(bytes, EOF_MARKER, lastStartxref);
  if (eof < 0) return null;
  const tail = readRange(bytes, eof + EOF_MARKER.length, bytes.length);
  let first = 0;
  while (first < tail.length && isWhitespace(tail[first])) first += 1;
  let objects = 0;
  for (const _found of eachIndirectObject(tail, first)) objects += 1;
  return { bytes: tail.length - first, objects };
}

/**
 * 相互参照節の位置をファイルの中から探す。`origin` 相対のオフセットを昇順で返す。
 *
 * `startxref` を一切見ない。**入口が読めない文書でも、節そのものはファイルにある**
 * ことが多い。探し方は 2 通り:
 *
 * - 古い形式の表 —— `xref` キーワード（§7.5.4）。`startxref` の一部は除く
 * - 相互参照ストリーム —— `/Type /XRef` の間接オブジェクト（§7.5.8.1）。
 *   ストリームは普通のオブジェクトなので `N G obj` の走査で見つかる
 *
 * ここで返すのは**推測ではない** —— 読むのはファイルが持っている表である。
 * 推測が入るのは入口の選び方だけで、それは呼び出し側が
 * `newestSectionUnreadable` として申告する。
 */
export function findXrefSectionOffsets(bytes: Uint8Array, origin: number): number[] {
  const offsets = new Set<number>();
  for (const at of findAll(bytes, 'xref', origin)) {
    // `startxref` の中の `xref` を拾わない
    if (at >= 5 && LATIN1.decode(bytes.subarray(at - 5, at)) === 'start') continue;
    offsets.add(at - origin);
  }
  for (const entry of scanIndirectObjects(bytes, origin).values()) {
    if (entry.type !== 'in-use') continue;
    try {
      const reader = new TokenReader(new ByteCursor(bytes, origin + entry.offset));
      const object = parseIndirectObject(reader).object;
      // ストリームは辞書ではない。辞書を取り出してから見る
      const dict = object.kind === 'stream' ? object.dict : null;
      if (!dict) continue;
      const type = dictGet(dict, 'Type');
      if (type?.kind === 'name' && type.value === 'XRef') offsets.add(entry.offset);
    } catch {
      // 読めないオブジェクトは飛ばす
    }
  }
  return [...offsets].sort((a, b) => a - b);
}

export function reconstructXref(
  bytes: Uint8Array,
  origin: number,
): { entries: Map<number, XrefEntry>; trailer: CosDict } | null {
  const entries = scanIndirectObjects(bytes, origin);
  if (entries.size === 0) return null;

  // trailer は後ろにあるものが新しい。読めたものを新しい順に重ねる。
  const merged = new Map<string, CosObject>();
  for (const at of [...findAll(bytes, 'trailer', origin)].reverse()) {
    try {
      const reader = new TokenReader(new ByteCursor(bytes, at + 'trailer'.length));
      const dict = parseObject(reader);
      if (dict.kind !== 'dict') continue;
      for (const [key, value] of dict.entries) if (!merged.has(key)) merged.set(key, value);
    } catch {
      // 読めない trailer は飛ばす —— ここは推測の上の推測にしない
    }
  }
  // trailer キーワードが無くても、この文書に trailer が無いとは限らない。
  //
  // 🔴 **PDF の trailer には形が 2 つある。** `trailer` キーワードに続く辞書（§7.5.5）と、
  // 相互参照ストリームの辞書（§7.5.8.2）である。後者について条文はこう言う ——
  // 「Cross-reference streams shall contain the required entries ... in addition to
  //  the entries common to all streams ... **and trailer dictionaries
  //  (Table 15 — Entries in the file trailer dictionary)**」。
  // つまり `/Root` は `/Type /XRef` の辞書に書いてある。
  //
  // 出自: 2026-08-30、`ua-broken-startxref.pdf`。`startxref` がファイル長の外を
  // 指しており、`trailer` キーワードが無く、カタログはオブジェクトストリーム
  // （§7.5.7）の中にいた。下の `/Type /Catalog` 走査は上位の `N G obj` しか見ない
  // ので映らず、`/Root` を目の前の相互参照ストリームの辞書に持ったまま null を
  // 返していた。verify のコーパス 2,953 件で組み直せなかった 3 件はすべてこの形。
  if (!merged.has('Root')) {
    // 後ろにあるものが新しい（§7.5.6）ので、オフセットの大きい順に重ねる
    const inUseByOffsetDesc = [...entries.values()]
      .filter((e): e is Extract<XrefEntry, { type: 'in-use' }> => e.type === 'in-use')
      .sort((a, b) => b.offset - a.offset);
    for (const entry of inUseByOffsetDesc) {
      try {
        const reader = new TokenReader(new ByteCursor(bytes, origin + entry.offset));
        const object = parseIndirectObject(reader).object;
        // ストリームは辞書ではない。辞書を取り出してから見る
        const dict = object.kind === 'stream' ? object.dict : null;
        if (!dict) continue;
        const type = dictGet(dict, 'Type');
        if (type?.kind !== 'name' || type.value !== 'XRef') continue;
        // Table 15 の項目だけを取る。`/Prev` は組み直しでは意味を持たない
        // （表はいま数え上げたもので、前の節を歩き直させると推測が二重になる）。
        // `/W` `/Index` `/Length` `/Filter` は相互参照ストリーム自身の項目で、
        // trailer の項目ではない（Table 17 / Table 5）。
        for (const key of ['Size', 'Root', 'Encrypt', 'Info', 'ID']) {
          const value = dictGet(dict, key);
          if (value !== undefined && value !== null && !merged.has(key)) merged.set(key, value);
        }
      } catch {
        // 読めないオブジェクトは飛ばす
      }
    }
  }
  if (!merged.has('Root')) {
    // それでも無ければ、上位の `N G obj` から /Type /Catalog を探す
    for (const [objectNumber, entry] of entries) {
      if (entry.type !== 'in-use') continue;
      try {
        const reader = new TokenReader(new ByteCursor(bytes, origin + entry.offset));
        const { object } = parseIndirectObject(reader);
        if (object.kind !== 'dict') continue;
        const type = dictGet(object, 'Type');
        if (type?.kind === 'name' && type.value === 'Catalog') {
          merged.set('Root', { kind: 'ref', objectNumber, generationNumber: entry.generation });
          break;
        }
      } catch {
        // 読めないオブジェクトは飛ばす
      }
    }
  }
  if (!merged.has('Root')) return null;
  return { entries, trailer: { kind: 'dict', entries: merged } };
}

/** バイト列に現れる `needle` の位置を全部返す。 */
function* findAll(bytes: Uint8Array, needle: string, from: number): Generator<number> {
  let at = from;
  for (;;) {
    at = indexOfBytes(bytes, needle, at);
    if (at < 0) return;
    yield at;
    at += needle.length;
  }
}
