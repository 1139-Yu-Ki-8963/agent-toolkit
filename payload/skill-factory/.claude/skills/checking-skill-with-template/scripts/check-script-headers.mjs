#!/usr/bin/env node
// 目的: スキルの scripts/ と scripts/tests/ の直下のスクリプトが、1 行目のシェバンと実行の権限と、2 行目から 6 行目の決まった見出しの頭の説明を持つかと、scripts/ の直下のスクリプトごとにテストがあり、一時フォルダを作るテストが消すコードを持つかと、章「## 使用するスクリプト」(SKILL.md か assets/guide/構成.md の一方)の表か「なし」と、表の使う step が SKILL.md か assets/手順の進め方/流れ.md の [固定] の step 1 つ(結果を確かめるスクリプトは [AI] の step、ユーザーに実行してもらうスクリプトは [ユーザー確認] の step、手順の進め方 next.mjs は「SKILL.md にない番号の step のすべて」、部品は「なし(ほかのスクリプトが読む)」か「なし(ほかのスクリプトが実行する)」、全体の決まりが使うスクリプトは「なし(全体の決まりが使う)」)かと、SKILL.md と流れ.md がスクリプトを node "<SKILL.md があるフォルダ>/scripts/<名前>" の形で実行するかを確かめる。
// 引数: "<対象のスキルのフォルダ>/SKILL.md"
// 読むもの: <対象のスキルのフォルダ>/SKILL.md、assets/guide/構成.md と assets/手順の進め方/流れ.md(あるときだけ)、<対象のスキルのフォルダ>/scripts/ と scripts/tests/ の直下のファイル(scripts/tests/ の下のテストの見本のフォルダは読まない)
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

const readLines = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n').split('\n');
const md = readLines(F);
const LAYOUT = path.join(path.dirname(F), 'assets', 'guide', '構成.md');
const FLOW = path.join(path.dirname(F), 'assets', '手順の進め方', '流れ.md');
const layout = fs.existsSync(LAYOUT) ? readLines(LAYOUT) : null;
const flow = fs.existsSync(FLOW) ? readLines(FLOW) : null;
// 章「## 使用するスクリプト」は、SKILL.md か assets/guide/構成.md の一方にあり、scripts/ を持つスキルでは表を、持たないスキルでは「なし」の 1 行を持つ。
const secOf = (ls) => (ls ? ls.findIndex((l) => l.trim() === '## 使用するスクリプト') : -1);
const sSkill = secOf(md), sLayout = secOf(layout);
if (sSkill !== -1 && sLayout !== -1) out('使用するスクリプトの章', HEAD_RULE, `${LAYOUT}:${sLayout + 1}`, '章「## 使用するスクリプト」が、SKILL.md と assets/guide/構成.md の両方にある(一方に置く)');
const [TF, TL, st] = sSkill !== -1 ? [F, md, sSkill] : sLayout !== -1 ? [LAYOUT, layout, sLayout] : [F, md, -1];
const firstOf = st === -1 ? '' : (TL.slice(st + 1).find((l) => l.trim() !== '') || '').trim();
if (st === -1 || (fs.existsSync(scripts) ? !firstOf.startsWith('|') : firstOf !== 'なし')) out('使用するスクリプトの章', HEAD_RULE, st === -1 ? F : `${TF}:${st + 1}`, st === -1 ? '章「## 使用するスクリプト」が、SKILL.md にも assets/guide/構成.md にもない' : fs.existsSync(scripts) ? '章「## 使用するスクリプト」に、スクリプトの表がない' : '章「## 使用するスクリプト」が「なし」の 1 行でない');

// step の角括弧と本文を、SKILL.md と assets/手順の進め方/流れ.md の「### step <番号> <名前> [<角括弧>]」の見出しから集める。
const stepInfo = {};
for (const [file, ls] of [[F, md], [FLOW, flow]]) {
  if (!ls) continue;
  ls.forEach((l, i) => {
    const m = l.match(/^### step ([0-9]+-[0-9]+) .*\[([^\]]+)\]$/);
    if (!m) return;
    let j = i + 1;
    while (j < ls.length && !/^#{1,3} /.test(ls[j])) j++;
    stepInfo[m[1]] = { kind: m[2], body: ls.slice(i + 1, j).join('\n'), file };
  });
}
// 使用するスクリプトの表の使う step は、角括弧が [固定] の step 1 つか、そのスクリプトを実行する [AI] の step 1 つ(結果を確かめるスクリプト)か、
// そのスクリプトのコマンドを見せる [ユーザー確認] の step 1 つ(ユーザーに実行してもらうスクリプト)か、
// 「なし(見本を作るコマンド)」か、「なし(ほかのスクリプトが読む)」か、「なし(ほかのスクリプトが実行する)」か、「なし(全体の決まりが使う)」か、手順の進め方のスクリプト scripts/next.mjs の「SKILL.md にない番号の step のすべて」か、
// 同じスクリプトを引数の違いで別の step から呼ぶ形(「3-1(<引数>)、3-3(<引数>)」のように step ごとに括弧の引数を持つ形)とする。
const STEP_RULE = 'skill-template-rule の規則「スクリプト 1 本が受け持つ step」';
let head = null;
for (let i = st + 1; st >= 0 && i < TL.length && !TL[i].startsWith('## '); i++) {
  if (!TL[i].startsWith('|')) continue;
  const cells = TL[i].split('|').slice(1, -1).map((c) => c.trim());
  if (!head) { head = cells; continue; }
  if (/^-+$/.test(cells[0])) continue;
  const v = cells[head.indexOf('使う step')] ?? '';
  const name = (cells[0].match(/scripts\/([^`\s|]+)/) || [])[1] || '';
  const where = `${TF}:${i + 1}`;
  if (v === 'なし(見本を作るコマンド)') continue;
  // 全体の決まりが使うスクリプトは、SKILL.md の章「## 全体像」の表の外の行が、そのスクリプトを scripts/<名前> の形で書くときだけ、「なし(全体の決まりが使う)」とする。
  if (v === 'なし(全体の決まりが使う)') {
    const o1 = md.findIndex((l) => l.trim() === '## 全体像');
    const o2 = o1 === -1 ? -1 : md.findIndex((l, x) => x > o1 && l.startsWith('## '));
    const overview = (o1 === -1 ? [] : md.slice(o1 + 1, o2 === -1 ? md.length : o2)).filter((l) => !l.startsWith('|')).join('\n');
    if (!name || !overview.includes(`scripts/${name}`)) out('スクリプトの受け持つ step', STEP_RULE, where, `使う step が「なし(全体の決まりが使う)」なのに、SKILL.md の全体像が「scripts/${name}」を書かない`);
    continue;
  }
  // 子のプロセスで実行する部品は、同梱のほかのスクリプトが、child_process を読み、ファイルの名前だけの文字列('<名前>' か "<名前>" か `<名前>`)を持つときだけ、「なし(ほかのスクリプトが実行する)」とする。
  // 長い文字列の中の名前と、コメントの行の名前は数えない。
  if (v === 'なし(ほかのスクリプトが実行する)') {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const LIT = new RegExp(`(['"\`])(?:\\./)?${esc}\\1`);
    const callers = direct(scripts).filter((p) => {
      if (path.basename(p) === name || !/\.(mjs|cjs|js)$/.test(p)) return false;
      const code = fs.readFileSync(p, 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
      return /child_process/.test(code) && LIT.test(code);
    });
    if (!name || !callers.length) out('スクリプトの受け持つ step', STEP_RULE, where, `使う step が「なし(ほかのスクリプトが実行する)」なのに、scripts/ のほかのスクリプトが「${name}」を子のプロセスで実行しない`);
    continue;
  }
  if (v === 'SKILL.md にない番号の step のすべて') {
    if (name !== 'next.mjs' || !flow) out('スクリプトの受け持つ step', STEP_RULE, where, `使う step「${v}」は、assets/手順の進め方/流れ.md を持つスキルの scripts/next.mjs の行だけが持つ(${name || '名前なし'})`);
    continue;
  }
  // ほかのスクリプトが読む部品は、同梱のほかのスクリプトが、その名前を import するとき(import 文の from と、import( の動的な読み込み。import(new URL('./<名前>', import.meta.url).href) の形を含む)と、CommonJS の require('./<名前>') で読むときだけ、「なし(ほかのスクリプトが読む)」とする。
  // 子のプロセスとして実行するだけの部品は、import に当たらない(規約集 skill-template-rule の規則「スクリプト 1 本が受け持つ step」の例外は、import して使う部品だけ)。
  if (v === 'なし(ほかのスクリプトが読む)') {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const IMPORT = new RegExp(`(?:from\\s+|import\\s*\\(\\s*(?:new URL\\(\\s*)?|require\\s*\\(\\s*)['"]\\./${esc}['"]`);
    const readers = direct(scripts).filter((p) => path.basename(p) !== name && /\.(mjs|cjs|js)$/.test(p) && IMPORT.test(fs.readFileSync(p, 'utf8')));
    if (!name || !readers.length) out('スクリプトの受け持つ step', STEP_RULE, where, `使う step が「なし(ほかのスクリプトが読む)」なのに、scripts/ のほかのスクリプトが「${name}」を import しない`);
    continue;
  }
  const parts = v.split('、');
  const one = parts.length === 1 && /^[0-9]+-[0-9]+$/.test(v);
  const withArgs = parts.length > 1 && parts.every((p) => /^[0-9]+-[0-9]+[(（].+[)）]$/.test(p));
  // 雛形の本文の「<最後の phase の番号>-1」のような山かっこの値は、書き手が埋める前の形なので確かめない。
  if (/<[^<>]+>/.test(v)) continue;
  if (!one && !withArgs) { out('スクリプトの受け持つ step', STEP_RULE, where, `使う step「${v}」が、1 つの step の番号でも、step ごとに引数を持つ形でもない`); continue; }
  for (const p of parts) {
    const s = p.match(/^[0-9]+-[0-9]+/)[0];
    const info = stepInfo[s];
    if (!info) out('スクリプトの受け持つ step', STEP_RULE, where, `使う step ${s} の見出しが、SKILL.md にも assets/手順の進め方/流れ.md にもない`);
    else if (info.kind === 'AI' || info.kind === 'ユーザー確認' ? !(name && info.body.includes(`scripts/${name}`)) : info.kind !== '固定') out('スクリプトの受け持つ step', STEP_RULE, where, `使う step ${s} の角括弧が [固定] でなく、そのスクリプトを実行する [AI] の step でも、そのスクリプトのコマンドを見せる [ユーザー確認] の step でもない([${info.kind}])`);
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
// assets/手順の進め方/流れ.md の step のコマンドも、同じ形とする。
for (const [file, ls] of [[F, md], [FLOW, flow]]) if (ls) ls.forEach((l, i) => {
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
  if (bad) out('スクリプトの呼び方', CALL_RULE, `${file}:${i + 1}`,'スクリプトを実行するコマンドが、node "<SKILL.md があるフォルダ>/scripts/<名前>" の形(パスを二重引用符で囲む形)でない');
});
process.exit(n ? 1 : 0);
