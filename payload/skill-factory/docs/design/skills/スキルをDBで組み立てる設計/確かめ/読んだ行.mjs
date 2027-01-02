// 目的: 読んで「通す」と決めた行(読んだ行.tsv)を読み、表 need_read に入れる(設計.md の章 97)。引数: なし(部品)
// 書くもの: 渡された DB の表 need_read。値の形、同じ行の 2 度書き、わけの空は、表の制約が断る。もう当たらない行は、ビュー need_violation が違反に出し、登録を断る
import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
export const READ_FILE = process.env.READ_FILE ?? fileURLToPath(new URL('./読んだ行.tsv', import.meta.url));
export const READ_HEAD = ['決まり', 'スキル', '場所', '当たった文', '数', '種類', 'わけ', '担当'];
export const pack = (s) => String(s).replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
export const unpack = (s) => s.replace(/\\([\\trn])/g, (_, c) => ({ '\\': '\\', t: '\t', r: '\r', n: '\n' })[c]);
export function readRead(file = READ_FILE) {
  const [head, ...lines] = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); if (head !== READ_HEAD.join('\t')) throw new Error(`${file} の 1 行目が、${READ_HEAD.join('、')} でない`);
  return lines.map((l, i) => { const c = l.split('\t').map(unpack); if (c.length !== READ_HEAD.length || !/^[1-9]\d*$/.test(c[4])) throw new Error(`${file} の ${i + 2} 行目の、列の数か、数の列が違う`); return { rule: c[0], skill: c[1], place: c[2], body: c[3], times: Number(c[4]), kind: c[5], reason: c[6], reader: c[7] }; });
}
// part が true(手元の確かめか、スキルの一部だけの取り込み)のときは、DB にないスキルと、DB にない共通の部品の行を入れない。全部を登録するときは、全部を入れる(なくなった場所の行は、断る理由になる)
export function loadRead(db, rows, part = false) {
  const skill = db.prepare('SELECT 1 FROM skill WHERE name = ?'); const file = db.prepare('SELECT 1 FROM component WHERE name = ?'); const ins = db.prepare('INSERT INTO need_read(rule, skill, place, body, times, kind, reason, reader) VALUES(?,?,?,?,?,?,?,?)'); let n = 0;
  for (const r of rows) { if (r.skill === '(共通の step)') continue; // 共通の step の文。一部だけを取り込むときの、下の照らし合わせにだけ使う
    if (part && !(r.skill === '(共通)' ? file.get(r.place) : skill.get(r.skill))) continue;
    try { ins.run(r.rule, r.skill, r.place, r.body, r.times, r.kind, r.reason, r.reader); n++; } catch (e) { e.message = `読んだ行を入れられない(${r.skill} | ${r.place}: ${r.body.slice(0, 80)}): ${e.message}`; throw e; } }
  // スキルの一部だけのときは、共通の step にまとまらないので、(共通)の行として読んだ文が、スキルの step の行に出る。文と決まりが同じ行だけを、読んだ行として入れる
  if (part) { const bare = (t) => t.replace(/⟦\d+⟧/g, '⟦⟧'); const seen = new Map(rows.filter((r) => /^step/.test(r.place) || r.skill.startsWith('(共通')).map((r) => [`${r.rule}\t${bare(r.body)}`, r]));
    for (const f of db.prepare("SELECT f.rule, f.skill, f.place, f.body, count(*) AS times FROM need_found f WHERE f.place GLOB 'step:*' AND NOT EXISTS (SELECT 1 FROM need_read r WHERE r.rule = f.rule AND r.skill = f.skill AND r.place = f.place AND r.body = f.body) GROUP BY f.rule, f.skill, f.place, f.body").all()) {
      const r = seen.get(`${f.rule}\t${bare(f.body)}`); if (r) { ins.run(f.rule, f.skill, f.place, f.body, f.times, r.kind, r.reason, r.reader); n++; } }
    // 2 本以上のスキルが持つ同じファイルは、全部を取り込むと、部品 shared/<パス> の 1 つになる。一部だけのときは、部品 <スキル>/<パス> になるので、パス、文の全文、文の数が同じ行だけを、読んだ行として入れる
    const files = new Map(rows.filter((r) => r.skill === '(共通)').map((r) => [`${r.rule}\t${r.place}\t${r.body}`, r]));
    for (const f of db.prepare("SELECT f.rule, f.skill, f.place, f.body, count(*) AS times FROM need_found f WHERE f.place GLOB f.skill || '/*' AND NOT EXISTS (SELECT 1 FROM need_read r WHERE r.rule = f.rule AND r.skill = f.skill AND r.place = f.place AND r.body = f.body) GROUP BY f.rule, f.skill, f.place, f.body").all()) {
      const r = files.get(`${f.rule}\tshared/${f.place.slice(f.skill.length + 1)}\t${f.body}`); if (r && r.times === f.times) { ins.run(f.rule, f.skill, f.place, f.body, f.times, r.kind, r.reason, r.reader); n++; } } }
  return n;
}
