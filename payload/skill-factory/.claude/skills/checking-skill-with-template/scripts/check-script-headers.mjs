#!/usr/bin/env node
// 目的: スキルの scripts/ と scripts/tests/ の直下のスクリプトが、1 行目のシェバンと実行の権限と、2 行目から 6 行目の決まった見出しの頭の説明を持つかと、scripts/ の直下のスクリプトごとにテストがあり、一時フォルダを作るテストが消すコードを持つかと、章「## 使用するスクリプト」の表か「なし」と、表の使う step が 1 つの固定の手順の step かと、SKILL.md がスクリプトを node "<SKILL.md があるフォルダ>/scripts/<名前>" の形で実行するかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <対象のスキルのフォルダ>/SKILL.md と、<対象のスキルのフォルダ>/scripts/ と scripts/tests/ の直下のファイル(scripts/tests/ の下のテストの見本のフォルダは読まない)
// 書くもの: なし(外れた箇所を、雛形の照合の表の行の形で標準出力に出す)
// 終了コード: 0 は外れなし。1 は外れあり。2 は引数の誤りか、SKILL.md がない
import fs from 'node:fs';
import path from 'node:path';

const F = process.argv[2];
if (process.argv.length !== 3 || !fs.existsSync(F)) {
  console.error('使い方: node "<SKILL.md があるフォルダ>/scripts/check-script-headers.mjs" "<対象のスキルのフォルダ>/SKILL.md"。SKILL.md のパスを確かめてください。');
  process.exit(2);
}
const LABELS = ['目的', '引数', '読むもの', '書くもの', '終了コード'];
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const scripts = path.join(path.dirname(F), 'scripts');
const tests = path.join(scripts, 'tests');
const direct = (d) => (fs.existsSync(d) ? fs.readdirSync(d).sort(byCode).filter((n) => !n.startsWith('.') && fs.statSync(path.join(d, n)).isFile()).map((n) => path.join(d, n)) : []);
let n = 0;
const out = (item, rule, where, what) => { console.log(`| ${item} | 規約集 ${rule} | ${where} | ${what} |`); n++; };
const HEAD_RULE = 'skill-writing-rule の規則「スクリプト 1 本ごとに添える頭の説明とテスト」';
const FOLDER_RULE = 'skill-writing-rule の規則「スキルのフォルダの中のファイルとフォルダ」';

for (const file of [...direct(scripts), ...direct(tests)]) {
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
  if (!lines[0].startsWith('#!')) out('スクリプトのシェバン', FOLDER_RULE, `${file}:1`, '1 行目にシェバンがない');
  // Windows では実行の権限の印を持たないので、権限は macOS と Linux でだけ確かめる。
  if (process.platform !== 'win32' && (fs.statSync(file).mode & 0o111) === 0) out('スクリプトの実行の権限', FOLDER_RULE, file, '実行の権限がない');
  if (!/\.(mjs|cjs|js)$/.test(file)) continue;
  LABELS.forEach((label, k) => {
    // 見出しは 2 行目から順に 1 行ずつ置くので、k 番目(0 から数える)の見出しは k + 2 行目にある。
    if (!new RegExp(`^// ${label}: \\S`).test(lines[k + 1] || '')) out('スクリプトの頭の説明', HEAD_RULE, `${file}:${k + 2}`, `「// ${label}: <値>」の行がない`);
  });
}
// テストのファイル名は、スクリプトの名前(拡張子を除く)を持つ。
const testNames = direct(tests).map((p) => path.basename(p));
for (const file of direct(scripts)) {
  const stem = path.basename(file).replace(/\.[^.]+$/, '');
  if (!testNames.some((t) => t.includes(stem))) out('スクリプトのテスト', HEAD_RULE, file, `scripts/tests/ に、名前に「${stem}」を持つテストがない`);
}

// 一時フォルダを作るテストは、終わる前に消すコードを持つ。
for (const file of direct(tests)) {
  const t = fs.readFileSync(file, 'utf8');
  if (/mkdtemp/.test(t) && !/rmSync|\brm\(/.test(t)) out('スクリプトのテスト', HEAD_RULE, file, '一時フォルダを作るのに、終了時に消すコードがない');
}

const md = fs.readFileSync(F, 'utf8').replace(/\r\n/g, '\n').split('\n');
// 章「## 使用するスクリプト」は、scripts/ を持つスキルでは表を、持たないスキルでは「なし」の 1 行を持つ。
const sec = md.findIndex((l) => l.trim() === '## 使用するスクリプト');
const firstOf = sec === -1 ? '' : (md.slice(sec + 1).find((l) => l.trim() !== '') || '').trim();
if (sec === -1 || (fs.existsSync(scripts) ? !firstOf.startsWith('|') : firstOf !== 'なし')) out('使用するスクリプトの章', HEAD_RULE, `${F}:${sec + 1}`, fs.existsSync(scripts) ? '章「## 使用するスクリプト」に、スクリプトの表がない' : '章「## 使用するスクリプト」が「なし」の 1 行でない');

// 使用するスクリプトの表の使う step は、種別が「固定の手順」の step 1 つか、「なし(見本を作るコマンド)」か、
// 同じスクリプトを引数の違いで別の step から呼ぶ形(「3-1(<引数>)、3-3(<引数>)」のように step ごとに括弧の引数を持つ形)とする。
const kind = {};
md.forEach((l, i) => {
  const m = l.match(/^#### ── step ([0-9]+-[0-9]+) の情報 ──$/);
  if (m) { const k = md.slice(i + 1).find((x) => x.startsWith('- 種別: ')); kind[m[1]] = k ? k.slice(6).trim() : ''; }
});
const STEP_RULE = 'skill-template-rule の規則「スクリプト 1 本が受け持つ step」';
const st = md.findIndex((l) => l.trim() === '## 使用するスクリプト');
let head = null;
for (let i = st + 1; st >= 0 && i < md.length && !md[i].startsWith('## '); i++) {
  if (!md[i].startsWith('|')) continue;
  const cells = md[i].split('|').slice(1, -1).map((c) => c.trim());
  if (!head) { head = cells; continue; }
  if (/^-+$/.test(cells[0])) continue;
  const v = cells[head.indexOf('使う step')] ?? '';
  if (v === 'なし(見本を作るコマンド)') continue;
  const parts = v.split('、');
  const one = parts.length === 1 && /^[0-9]+-[0-9]+$/.test(v);
  const withArgs = parts.length > 1 && parts.every((p) => /^[0-9]+-[0-9]+[(（].+[)）]$/.test(p));
  // 雛形の本文の「<最後の phase の番号>-1」のような山かっこの値は、書き手が埋める前の形なので確かめない。
  if (/<[^<>]+>/.test(v)) continue;
  if (!one && !withArgs) { out('スクリプトの受け持つ step', STEP_RULE, `${F}:${i + 1}`, `使う step「${v}」が、1 つの step の番号でも、step ごとに引数を持つ形でもない`); continue; }
  for (const p of parts) {
    const s = p.match(/^[0-9]+-[0-9]+/)[0];
    if (!(s in kind)) out('スクリプトの受け持つ step', STEP_RULE, `${F}:${i + 1}`, `使う step ${s} の「#### ── step ${s} の情報 ──」がない`);
    else if (kind[s] !== '固定の手順') out('スクリプトの受け持つ step', STEP_RULE, `${F}:${i + 1}`, `使う step ${s} の種別が「固定の手順」でない(${kind[s]})`);
  }
}

// SKILL.md のスクリプトを実行するコマンドは、node "<SKILL.md があるフォルダ>/scripts/<名前>" の形とする。
// node は、行の頭か、空白かバッククォートの直後にあるものだけを見る。かぎ括弧の中の形の説明は見ない。
// バッククォートの直後の node はバッククォートの閉じまで、ほかは行の終わりまでをコマンドとする。
// 引数は、二重引用符と一重引用符で囲んだ部分を空白で切らずに、シェルと同じく切り出す。
// 名前は英数字と . _ / * - だけで取り、約物(読点など)は名前に入れない。
// 見本を作るコマンドの行は相対パスの形と決まっているので外す。このスキルの scripts/ にないスクリプト(別のリポジトリで流すもの)は外す。
const RIGHT = /^"<SKILL\.md があるフォルダ>\/scripts\/(?:[A-Za-z0-9._/*-]+|<[^<>"]+>)"$/;
const TOKEN = /(?:"[^"]*"|'[^']*'|[^\s`"'])+/g;
const NAME = /scripts[/\\]((?:[A-Za-z0-9._*-]|[/\\](?=[A-Za-z0-9._*-]))+|<[^<>"']+>)/;
const bundled = (rel) => {
  if (/^<.*>$/.test(rel)) return true;
  const p = path.join(scripts, rel.replace(/\\/g, '/'));
  return rel.includes('*') ? fs.existsSync(path.dirname(p)) : fs.existsSync(p);
};
const CALL_RULE = 'skill-writing-rule の規則「実行系は node」';
md.forEach((l, i) => {
  if (l.startsWith('見本を作るコマンド:')) return;
  let bad = false;
  for (const m of l.matchAll(/(^|[\s`])node(?=\s)/g)) {
    const at = m.index + m[0].length;
    const end = m[1] === '`' ? (l.indexOf('`', at) === -1 ? l.length : l.indexOf('`', at)) : l.length;
    const cmd = l.slice(at, end);
    const toks = cmd.match(TOKEN) || [];
    const refs = toks.filter((t) => { const x = t.match(NAME); return x && bundled(x[1]); });
    if (!refs.length) continue;
    // node のあとの空白は 1 つとし、スクリプトのパスの引数は決まった形とする。
    if (!/^ [^ ]/.test(cmd) || refs.some((t) => !RIGHT.test(t))) bad = true;
  }
  if (bad) out('スクリプトの呼び方', CALL_RULE, `${F}:${i + 1}`, 'スクリプトを実行するコマンドが、node "<SKILL.md があるフォルダ>/scripts/<名前>" の形(パスを二重引用符で囲む形)でない');
});
process.exit(n ? 1 : 0);
