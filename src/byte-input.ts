/**
 * 読み口（normativepdf の `ByteSource`）と `Uint8Array` の違いを、ここで吸収する
 * （change byte-source、SPEC-RECOVER-DOCUMENT-004・XREF-WALK-002）。
 *
 * 壊れていない文書の経路は、要る範囲だけを読む。壊れた文書の経路（節を探す・表を
 * 組み直す）は、ファイル全体を見ないと成り立たないので、`wholeOf` で全体を 1 度だけ
 * 読み、同じ読み口に対しては使い回す。
 */

import { type ByteInput, DEFAULT_BLOCK_SIZE, isByteSource } from 'normativepdf';

export type { ByteInput };

/** `[start, end)` を返す。`Uint8Array` なら複製しない。 */
export function readRange(input: ByteInput, start: number, end: number): Uint8Array {
  const length = input.length;
  const s = Math.max(0, Math.min(start, length));
  const e = Math.max(s, Math.min(end, length));
  return isByteSource(input) ? input.read(s, e) : input.subarray(s, e);
}

const wholeFiles = new WeakMap<object, Uint8Array>();

/**
 * ファイル全体。読み口なら最初の 1 回だけ `read(0, length)` で読み、以後は使い回す。
 * 壊れた文書の経路だけが呼ぶ。
 */
export function wholeOf(input: ByteInput): Uint8Array {
  if (!isByteSource(input)) return input;
  let whole = wholeFiles.get(input);
  if (whole === undefined) {
    whole = input.read(0, input.length);
    wholeFiles.set(input, whole);
  }
  return whole;
}

function blockSizeOf(input: ByteInput): number {
  if (!isByteSource(input)) return input.length;
  const size = input.blockSize ?? DEFAULT_BLOCK_SIZE;
  return Number.isInteger(size) && size >= 1 ? size : DEFAULT_BLOCK_SIZE;
}

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function matchAt(buf: Uint8Array, i: number, seq: Uint8Array): boolean {
  for (let j = 0; j < seq.length; j += 1) {
    if (buf[i + j] !== seq[j]) return false;
  }
  return true;
}

/**
 * `needle`（latin1）が `from` 以降で最初に現れる位置。読み口なら塊ごとに読み、
 * 隣の塊と `needle.length − 1` バイト重ねて、境目にまたがる一致も見つける。
 */
export function indexOfInput(input: ByteInput, needle: string, from: number): number {
  if (!isByteSource(input)) {
    return Buffer.from(input.buffer, input.byteOffset, input.byteLength).indexOf(
      needle,
      Math.max(0, from),
      'latin1',
    );
  }
  const seq = latin1(needle);
  const size = blockSizeOf(input);
  const length = input.length;
  const start0 = Math.max(0, from);
  for (let start = start0 - (start0 % size); start < length; start += size) {
    const buf = input.read(start, Math.min(length, start + size + seq.length - 1));
    const last = Math.min(size - 1, buf.length - seq.length);
    for (let i = Math.max(0, start0 - start); i <= last; i += 1) {
      if (matchAt(buf, i, seq)) return start + i;
    }
  }
  return -1;
}

/** `needle`（latin1）が最後に現れる位置。読み口なら末尾から塊ごとに探す。 */
export function lastIndexOfInput(input: ByteInput, needle: string): number {
  if (!isByteSource(input)) {
    return Buffer.from(input.buffer, input.byteOffset, input.byteLength).lastIndexOf(
      needle,
      undefined,
      'latin1',
    );
  }
  const seq = latin1(needle);
  const size = blockSizeOf(input);
  const length = input.length;
  if (length < seq.length) return -1;
  for (let start = length - 1 - ((length - 1) % size); start >= 0; start -= size) {
    const buf = input.read(start, Math.min(length, start + size + seq.length - 1));
    for (let i = Math.min(size - 1, buf.length - seq.length); i >= 0; i -= 1) {
      if (matchAt(buf, i, seq)) return start + i;
    }
  }
  return -1;
}
