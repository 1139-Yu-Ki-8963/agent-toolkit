#!/usr/bin/env node
// 目的: 担当が読んで決めた表(読んだ行-<番号>.tsv)を、登録のときに読む 1 つの表(読んだ行.tsv)にまとめる(設計.md の章 97)
// 使い方: node 読んだ行をまとめる.mjs [--skills <skills のフォルダ>] [--db <取り込んだ DB>] [--出す <まとめた表>] <読んだ行-<番号>.tsv...>
//   入る列: 決まり、場所、当たった文(タブは \t、改行は \n と書いた形。\ は、そのままでも \\ でもよい)、分け方(通す か 直す)、種類、わけ。担当は、ファイルの名前の番号から取る。--db がないときは、skills を一時の DB に取り込む
//   場所の前に、スキルの名前と空白を付けると、そのスキルの行だけを指す(同じ文が 2 つ以上のスキルにあるときは、付ける)
// 書くもの: まとめた表(始めの値は 読んだ行.tsv)。分け方が「直す」の行、当たらない行、どのスキルか決まらない行は入れない。標準出力に、当たらない行、決まらない行、表の間で合わない行、当たるのに表にない行の全部
// 終了コード: 0 は、当たる行と表がちょうど同じ。1 は、合わない行がある(当たった「通す」の行は書いてある)。2 は、引数か表の形の誤り
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { loadAll, readCommon, readOne } from './共通.mjs'; import { openForms } from './文の形.mjs'; import { READ_FILE, READ_HEAD, pack } from './読んだ行.mjs';
const quit = (m) => { console.error(m); process.exit(2); }; const files = []; const opt = { '--skills': fileURLToPath(new URL('../../../../../skills', import.meta.url)), '--db': null, '--出す': READ_FILE };
for (let a = process.argv.slice(2); a.length;) { const x = a.shift(); if (x in opt) opt[x] = a.shift() ?? quit(`${x} の値がない`); else files.push(x); } if (!files.length) quit('引数が足りない: <読んだ行-<番号>.tsv...>');
const HEAD = ['決まり', '場所', '当たった文', '分け方', '種類', 'わけ']; const read = [];
for (const f of files) { const no = path.basename(f).normalize('NFC').match(/^読んだ行-(\d+)\.tsv$/)?.[1] ?? quit(`${f} の名前が、読んだ行-<番号>.tsv でない`); const [head, ...ls] = fs.readFileSync(f, 'utf8').split('\n').map((l) => l.replace(/\r$/, '')).filter(Boolean); if (head !== HEAD.join('\t')) quit(`${f} の 1 行目が、${HEAD.join('、')} でない`);
  ls.forEach((l, i) => { const c = l.split('\t'); if (c.length !== HEAD.length || !['通す', '直す'].includes(c[3])) quit(`${f} の ${i + 2} 行目が、6 列でないか、分け方が 通す か 直す でない`); read.push({ rule: c[0], place: c[1], body: c[2], how: c[3], kind: c[4], reason: c[5], reader: `雲-${no}` }); }); }
let db; if (opt['--db']) { db = openForms(opt['--db'], { readOnly: true }); } else db = loadAll(fs.readdirSync(opt['--skills'], { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.normalize('NFC') !== '共通').map((e) => readOne(path.join(opt['--skills'], e.name))).sort((a, b) => (a.name < b.name ? -1 : 1)), undefined, { common: readCommon(opt['--skills']), stamp: false }).db;
const found = db.prepare('SELECT rule, skill, place, body, count(*) AS times FROM need_found GROUP BY rule, skill, place, body').all(); const ok = new Set(db.prepare('SELECT rule FROM need_rule').all().map((r) => r.rule).filter((r) => r !== '中止の所に、理由の番号がない'));
// 担当の表は、\ をそのまま書いた物と、\\ と書いた物がある。どちらの書き方でも、DB の行の全文と比べる
const light = (s) => s.replace(/\t/g, '\\t').replace(/\r/g, '\\r').replace(/\n/g, '\\n'); const same = new Map(found.map((r) => [JSON.stringify([r.rule, r.place, pack(r.body)]), light(r.body)])); const plain = new Set(found.map((r) => JSON.stringify([r.rule, r.place, light(r.body)])));
for (const r of read) { const k = JSON.stringify([r.rule, r.place, r.body]); if (!plain.has(k) && same.has(k)) r.body = same.get(k); }
// 場所の書き方だけが違う行を、DB の名前にそろえる: 「<スキル> step:…」と「<スキル> <章>」は、読んだスキルを決める。shared/共通/ と shared/、章の名前と 本文の節 は、決まりと文の全文が同じ DB の行が 1 つの場所だけのときに、その場所にする
const names = new Set(found.map((r) => r.skill)); const form = (p) => (p.includes('/') && !p.startsWith('step:') ? p.replace(/^shared\/共通\//, 'shared/') : p.startsWith('step:') ? p : '本文の節'); let moved = 0;
const exact = new Set(found.map((r) => JSON.stringify([r.rule, r.place, light(r.body)]))); const near = Map.groupBy(found, (r) => JSON.stringify([r.rule, form(r.place), light(r.body)]));
for (const r of read) { const head = r.place.match(/^(\S+) (.+)$/); if (head && names.has(head[1])) { r.skill = head[1]; r.place = head[2]; moved++; } if (exact.has(JSON.stringify([r.rule, r.place, r.body]))) continue;
  const to = [...new Set((near.get(JSON.stringify([r.rule, form(r.place), r.body])) ?? []).filter((x) => !r.skill || x.skill === r.skill).map((x) => x.place))]; if (to.length === 1) { r.place = to[0]; moved++; } }
const key = (r) => JSON.stringify([r.rule, r.place, r.body]); const at = Map.groupBy(found.filter((r) => ok.has(r.rule)), (r) => key({ ...r, body: light(r.body) })); for (const r of read) if (!r.skill && at.get(key(r))?.length === 1) r.skill = at.get(key(r))[0].skill;
const miss = []; const vague = []; const clash = []; const out = new Map();
for (const [, rows] of Map.groupBy(read, (r) => JSON.stringify([key(r), r.skill ?? '']))) { const k = key(rows[0]);
  // 「直す」とした行は、直した後の文を「通す」と書く。同じ行に両方があれば、どちらも通さない
  if (rows.some((r) => r.how === '直す')) { if (rows.some((r) => r.how === '通す')) clash.push(rows[0]); continue; }
  // 「通す」どうしで種類が違うときは、番号の一番大きい担当が 1 行だけ書いた種類とわけにする(読み直して決めた行)。それでも決まらないときは、通さない
  const last = rows.filter((r) => r.reader === rows.map((x) => x.reader).sort().at(-1)); if (new Set(rows.map((r) => r.kind)).size > 1) { if (last.length > 1 || last.length === rows.length) { clash.push(rows[0]); continue; } rows.unshift(last[0]); } const hit = at.get(k)?.filter((h) => !rows[0].skill || h.skill === rows[0].skill); if (!hit?.length) { miss.push(rows[0]); continue; }
  // 場所にスキルの名前がない行(step と章)が、2 つ以上のスキルに当たるときは、読んだ人がどのスキルを見たかが決まらないので、通さない
  if (hit.length > 1) { vague.push({ ...rows[0], skill: hit.map((h) => h.skill).join('、'), all: hit.map((h) => JSON.stringify([k, h.skill])) }); continue; } out.set(JSON.stringify([k, hit[0].skill]), { ...hit[0], kind: rows[0].kind, reason: rows[0].reason, reader: rows[0].reader });
}
// 当たるスキルの全部に、スキルの名前を付けて読んだ行があるときは、もう決まっている
for (let i = vague.length; i--;) if (vague[i].all.every((k) => out.has(k))) vague.splice(i, 1);
const rows = [...out.values()].sort((a, b) => { const o = (r) => [r.skill, r.place, r.rule, r.body].join('\0'); return o(a) < o(b) ? -1 : 1; }); const left = [...at].flatMap(([k, v]) => v.filter((h) => !out.has(JSON.stringify([k, h.skill]))));
fs.writeFileSync(opt['--出す'], [READ_HEAD, ...rows.map((r) => [r.rule, r.skill, r.place, r.body, r.times, r.kind, r.reason, r.reader])].map((r) => r.map(pack).join('\t')).join('\n') + '\n');
console.log(`読んだ行 ${read.length}、場所の書き方をそろえた行 ${moved}、まとめた行 ${rows.length}(${opt['--出す']})`); const line = (r) => `  - ${r.skill ? `${r.skill} | ` : ''}${r.rule} | ${r.place}: ${pack(r.body)}`;
for (const [name, l] of [['当たらない行', miss], ['どのスキルの行か決まらない行', vague], ['分け方か種類が、表の間で合わない行', clash], ['当たるのに表にない行', left]]) console.log([`${name}: ${l.length}`, ...l.map(line)].join('\n'));
const many = rows.filter((r) => r.times > 1); console.log([`同じ場所に同じ文が 2 つ以上ある行(全部を読んだかを確かめる): ${many.length}`, ...many.map((r) => `${line(r)}(${r.times} か所)`)].join('\n')); process.exit(miss.length || vague.length || clash.length || left.length ? 1 : 0);
