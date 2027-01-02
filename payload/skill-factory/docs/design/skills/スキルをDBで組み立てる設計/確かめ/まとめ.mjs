// 目的: フォルダごとに 1 本にまとめた決まりのファイル「まとめ.sql」を、DB では、決まり 1 つを 1 つのファイル(道「…/まとめ.sql/<名前>.sql」)として扱う。読むときに開き、書くときに 1 本に戻す
// 引数: なし(部品)。読むものと書くもの: 渡されたフォルダの まとめ.sql。終了コード: なし
import fs from 'node:fs'; import path from 'node:path';
export const HEAD = '-- このフォルダの決まりを 1 本にまとめた物。行「-- ■ 名前.sql」から次の「-- ■」の前までが、道「まとめ.sql/名前.sql」の指す決まりになる\n';
const PART = /^(.*(?:^|[\\/])まとめ\.sql)[\\/]([^\\/]+)$/;
const isBundle = (p) => /(^|[\\/])まとめ\.sql$/.test(p.normalize('NFC')); const byName = ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0);
export const partOf = (p) => { const m = PART.exec(p.normalize('NFC')); return m && { file: m[1], name: m[2] }; };
// 1 本の字を、[名前, 中身] の並びに開く。DB から書き戻すと 1 字でも変わる形(頭の行の違い、並びの違い、同じ名前)は、断る
export function split(text, at = 'まとめ.sql') {
  const rows = text.split(/^-- ■ /m).slice(1).map((s) => { const i = s.indexOf('\n'); return [s.slice(0, i).normalize('NFC'), s.slice(i + 1)]; });
  if (new Set(rows.map((r) => r[0])).size !== rows.length || rows.some(([n]) => !/^[^\t\r\n\\/]+\.sql$/.test(n)) || join(rows) !== text) throw new Error(`${at} が、決まりのファイルをまとめた形でない(頭の行、名前の並び、同じ名前のどれかが違う)`);
  return rows;
}
export const join = (rows) => HEAD + [...rows].sort(byName).map(([n, body]) => `-- ■ ${n}\n${body}`).join('');
// 道 → 中身の並びの中の まとめ.sql を、決まり 1 つずつの道に開く
export const unpack = (files) => new Map([...files].flatMap(([p, b]) => (isBundle(p) ? split(b.toString('utf8'), p).map(([n, body]) => [`${p}/${n}`, Buffer.from(body)]) : [[p, b]])));
// 決まり 1 つずつの道を、まとめ.sql 1 本に戻す
export function pack(files) {
  const out = new Map(); const all = new Map(); for (const [p, b] of files) { const m = partOf(p); if (!m) { out.set(p, b); continue; } if (!all.has(m.file)) all.set(m.file, []); all.get(m.file).push([m.name, Buffer.from(b).toString('utf8')]); }
  for (const [f, rows] of all) out.set(f, Buffer.from(join(rows))); return out;
}
// 1 つのファイルを書く。決まりの道のときは、まとめ.sql の中のその決まりだけを入れ替える
export function putFile(to, body) {
  const m = partOf(to); const file = m ? m.file : to; fs.mkdirSync(path.dirname(file), { recursive: true }); if (!m) { fs.writeFileSync(file, body); return file; }
  const text = Buffer.from(body).toString('utf8'); if (/^-- ■ /m.test(text) || (text && !text.endsWith('\n'))) throw new Error(`${to} を まとめ.sql に入れられない(行「-- ■ 」があるか、最後の行に改行がない)`);
  const rows = new Map(fs.existsSync(file) ? split(fs.readFileSync(file, 'utf8'), file) : []); rows.set(m.name, text); fs.writeFileSync(file, join(rows)); return file;
}
// 1 つのファイルを読む(決まりの道も読める)。ないときは null
export function getFile(p) { const m = partOf(p); if (!m) return fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p) : null; if (!fs.existsSync(m.file)) return null; const r = split(fs.readFileSync(m.file, 'utf8'), m.file).find(([n]) => n === m.name); return r ? Buffer.from(r[1]) : null; }
// 文の中で決まりを呼ぶ名前。まとめ.sql の中の決まりは「まとめ.sql/<名前>」、ほかはフォルダを除いた名前
export const nameOf = (p) => { const m = partOf(p); return m ? `まとめ.sql/${m.name}` : p.split('/').pop(); };
