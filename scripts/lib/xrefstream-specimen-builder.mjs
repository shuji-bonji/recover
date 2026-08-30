/**
 * 相互参照ストリーム（§7.5.8）だけを持つ文書を組み立てる。
 *
 * `xref-specimen-builder.mjs` は古い形式の表（latin1 の本文）しか作れない。
 * こちらが要るのは:
 *
 * - `trailer` キーワードが無い —— `/Root` は相互参照ストリームの辞書にある（§7.5.8.2）
 * - カタログがオブジェクトストリームの中にいる（§7.5.7）—— 上位の `N G obj` 走査に映らない
 * - `startxref` が壊せる —— 入口が読めない文書を作る
 *
 * この 3 つが揃った文書を、0.1.1 は 1 件も読めなかった。
 */

import { deflateSync } from 'node:zlib';

const L1 = (s) => Buffer.from(s, 'latin1');

/** オブジェクトストリーム（§7.5.7）。中身は `objnum offset` の対の並び + 本体。 */
function makeObjStm(objects) {
  const bodies = objects.map(([, text]) => `${text} `);
  const offsets = [];
  let at = 0;
  for (const b of bodies) { offsets.push(at); at += Buffer.byteLength(b, 'latin1'); }
  const header = objects.map(([n], i) => `${n} ${offsets[i]}`).join(' ') + '\n';
  const payload = Buffer.concat([L1(header), L1(bodies.join(''))]);
  return { first: Buffer.byteLength(header, 'latin1'), n: objects.length, payload };
}

/** 相互参照ストリームのデータ。W = [1 2 1]。 */
function makeXrefData(rows) {
  const buf = Buffer.alloc(rows.length * 4);
  rows.forEach(([t, f2, f3], i) => {
    buf[i * 4] = t;
    buf.writeUInt16BE(f2, i * 4 + 1);
    buf[i * 4 + 3] = f3;
  });
  return buf;
}

/**
 * 検体を 1 つ組み立てる。
 *
 * @param {{ startxref?: 'valid' | 'out-of-range', corruptXrefStream?: boolean }} opts
 */
export function buildXrefStreamPdf(opts = {}) {
  const { startxref = 'valid', corruptXrefStream = false } = opts;

  // 2 = Catalog / 3 = Pages / 4 = Page —— すべてオブジェクトストリーム 1 の中
  const stm = makeObjStm([
    [2, '<< /Type /Catalog /Pages 3 0 R >>'],
    [3, '<< /Type /Pages /Kids [4 0 R] /Count 1 >>'],
    [4, '<< /Type /Page /Parent 3 0 R /MediaBox [0 0 612 792] >>'],
  ]);
  const stmData = deflateSync(stm.payload);

  const header = L1('%PDF-1.5\n%\x81\x81\x81\x81\n');
  const obj1 = Buffer.concat([
    L1(`1 0 obj\n<< /Type /ObjStm /N ${stm.n} /First ${stm.first} /Length ${stmData.length} /Filter /FlateDecode >>\nstream\n`),
    stmData,
    L1('\nendstream\nendobj\n'),
  ]);
  const offset1 = header.length;
  const offset5 = header.length + obj1.length;

  const xrefData = deflateSync(
    makeXrefData([
      [0, 0, 255], // 0: 未使用の連鎖の先頭
      [1, offset1, 0], // 1: オブジェクトストリーム
      [2, 1, 0], // 2: ストリーム 1 の 0 番目
      [2, 1, 1], // 3
      [2, 1, 2], // 4
      [1, offset5, 0], // 5: この相互参照ストリーム自身
    ]),
  );
  const xrefPayload = corruptXrefStream ? Buffer.alloc(xrefData.length, 0x41) : xrefData;

  const obj5 = Buffer.concat([
    L1(`5 0 obj\n<< /Type /XRef /Size 6 /W [1 2 1] /Index [0 6] /Root 2 0 R /Length ${xrefPayload.length} /Filter /FlateDecode >>\nstream\n`),
    xrefPayload,
    L1('\nendstream\nendobj\n'),
  ]);

  const body = Buffer.concat([header, obj1, obj5]);
  const target = startxref === 'valid' ? offset5 : body.length + 8_000;
  return new Uint8Array(Buffer.concat([body, L1(`startxref\n${target}\n%%EOF`)]));
}

export const specimens = {
  /** 空振り検査の対。入口も中身も無事な、相互参照ストリームだけの文書。 */
  intact: () => buildXrefStreamPdf(),
  /** `startxref` がファイルの外を指す。節そのものは無事。 */
  brokenStartxref: () => buildXrefStreamPdf({ startxref: 'out-of-range' }),
  /** 入口も読めず、節の中身（deflate）も壊れている。辞書だけが読める。 */
  brokenStartxrefAndStream: () =>
    buildXrefStreamPdf({ startxref: 'out-of-range', corruptXrefStream: true }),
};
