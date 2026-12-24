#!/usr/bin/env node
// 目的: 最後の回の査読の返り値 2 つを、形、つながり、見たファイルの数え方、引用の決まりで確かめ、問題があれば 1 つにまとめて裏取りの指示文を書く。裏取りの指示文があるときは、裏取りの返り値を確かめ、「起きない」の問題だけを外し、残りがなければ合格を記録し、残れば書き直す行を出す(step 3-5)。reviewKey(直しの案)と editKey(直しの組 1 つ)と instruction(指示文の章の名前, 返す書式の章の名前, 空欄の値)を export し、直接実行したときだけ本体を動かす
// 引数: "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス>/直しの案.json と、その「書く」のファイルの画面のファイルと直しの組の json、<一時フォルダのパス>/査読/<回>/(回の数が最も大きいフォルダ)の 材料.json、査読-1.json、査読-2.json、問題.json、裏取り.json、材料が指す直したあとの中身と差分と DESIGN.md、references/直しの査読.md の「裏取りの指示文」と「裏取りの返す書式」の章。形の確かめのための references/ の 直しの案.schema.json、直しの材料.schema.json、直しの査読.schema.json、直しの裏取り.schema.json、直しの問題.schema.json、査読の合格.schema.json、査読のつながりの確かめ.schema.jsonと、つながりの一覧 直しの査読.つながり.json、直しの裏取り.つながり.json(check-shape.mjs と check-links.mjs が読む)。部品の verify-data.js、checked-json.js
// 書くもの: 査読/<回>/つながりの確かめ/(材料.json と DESIGN.md の写しと、numbers と rule を 1 件ずつの並びにした返り値の写し。査読-1.json と 査読-2.json)。問題があるときの 査読/<回>/問題.json、裏取りの指示文.md、作業-裏取り/。合格のときの <一時フォルダのパス>/査読/合格.json({"回", "直し"})。JSON は、書いた直後に形を確かめる。標準出力に「裏取りの指示文のファイル: 」か「合格: 」の行。標準エラーに、返り値の外れの行(「<返り値のファイルの名前>: 」で始まる)か「書き直す: 」の行。終了コード 0 と 7 のほかは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は合格。1 は査読の返り値の外れ。2 は呼び出しの誤り、読めないファイル、前提ツールがない、査読のあとに直しの組か画面のファイルが変わった、スクリプトが書いた JSON の形の外れ、想定していない誤り。5 は裏取りの返り値の外れ。6 は起きる問題か決まらない問題が残る。7 は裏取りが要る
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const V = require('./verify-data.js');
const { TOOLS_NEXT, misfits, onUnexpected, readChecked, stop, writeBytes, writeChecked } = require('./checked-json.js');
const HERE = path.dirname(fileURLToPath(import.meta.url));

const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
// 改行の種類だけが違う中身を、査読のあとに変わった中身としないために、apply-fixes.js と同じ形(LF、末尾の "\r" なし)にそろえる
const lf = (s) => String(s ?? '').replace(/\r\n/g, '\n').replace(/\r$/, '');

// 直しの案の「書く」のファイルごとの、画面のファイルと直しの組の json の、パスと中身から作る sha256。読めないファイルがあるときは、例外を投げる
export function reviewKey(plan) {
  return sha(JSON.stringify(plan.files.filter((f) => f.status === '書く').map((f) => [f.path, sha(fs.readFileSync(f.path)), f.edits, sha(fs.readFileSync(f.edits))])));
}

// 直しの組 1 つの中身から作る sha256。numbers は、同じ組にほかの番号が増えても値が変わらないように、入れない
export function editKey(e) {
  return sha(JSON.stringify([e.kind ?? 'replace', lf(e.quote), e.occurrence ?? 1, lf(e.before), lf(e.insert_after), lf(e.after)]));
}

// references/直しの査読.md の指示文の章の text のコードブロックの空欄を values で埋め、「## 返す書式」の見出しと返す書式の章を続けた文を返す。章か空欄が決めた形と違うときは、例外を投げる
export function instruction(name, formName, values) {
  const file = path.join(HERE, '..', 'references', '直しの査読.md');
  // 章の見出しの行「## <名前>」で、名前と中身が交互に並ぶ配列に分ける。CRLF のファイルでも同じに分けるために、LF にそろえる
  const parts = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split(/^## (.+)$/m);
  const chapter = (n) => {
    const i = parts.indexOf(n);
    if (i < 0) throw new Error(`${file} に「## ${n}」の章がない`);
    return parts[i + 1].trim();
  };
  // 指示文の雛形は、章の中の text のコードブロックにだけあるため
  const block = /^```text\n([\s\S]*?)\n```$/m.exec(chapter(name));
  if (!block) throw new Error(`${file} の「${name}」の章に、text のコードブロックがない`);
  // 埋める値(パス)が { } や「$」を持つことがあるので、空欄の名前は埋める前の雛形で確かめ、1 回の置き換えで埋める
  const names = new Set([...block[1].matchAll(/\{([^{}\n]*)\}/g)].map((m) => m[1]));
  const unknown = [...names].filter((n) => !Object.hasOwn(values, n));
  const unused = Object.keys(values).filter((n) => !names.has(n));
  if (unknown.length || unused.length) throw new Error(`${file} の「${name}」の章の空欄が、埋める値と合わない(値のない空欄: ${unknown.join('、') || 'なし'}。空欄のない値: ${unused.join('、') || 'なし'})`);
  // 値の中の「$」を置き換えの記号として読まないように、関数で返す
  return `${block[1].replace(/\{([^{}\n]*)\}/g, (_, n) => values[n])}\n\n## 返す書式\n\n${chapter(formName)}\n`;
}

const REVIEW_AGAIN = 'step 3-3 の査読から、もう一度実行する。';
const AGAIN = { next: REVIEW_AGAIN };
// 「理由: 」と外れの行を 1 行に収めるため
const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim();
const RULE_KIND = '別の決まりに反する';

// 字下げと空の行だけの違いを、直しの違いとして数えないために、前後の空白と空の行を除いて比べる
const solid = (s) => String(s).split(/\r?\n/).map((l, i) => ({ text: l.trim(), line: i + 1 })).filter((l) => l.text !== '');

// 直したあとの中身での、引用のすべての出現を、引用が行の全文を持つ行の番号の配列にして返す(出現がないときは空の配列)
function places(content, quote) {
  const lines = solid(content);
  const starts = [];
  let at = 0;
  for (const l of lines) { starts.push(at); at += l.text.length + 1; }
  const all = lines.map((l) => l.text).join('\n');
  const q = solid(quote).map((l) => l.text).join('\n');
  const out = [];
  for (let i = q ? all.indexOf(q) : -1; i >= 0; i = all.indexOf(q, i + 1)) {
    out.push(lines.filter((l, k) => i <= starts[k] && starts[k] + l.text.length <= i + q.length).map((l) => l.line));
  }
  return out;
}

// 差分の「+」の行の、直したあとの中身での行の番号の集まり
function plusLines(diff) {
  const out = new Set();
  let line = 0;
  for (const l of diff.split('\n')) {
    // 指摘の行を、直したあとの中身の行の番号で言えるように、差分の塊の頭から始めの番号を取り出す
    const head = /^@@ -\d+,\d+ \+(\d+),\d+ @@$/.exec(l);
    if (head) line = Number(head[1]);
    else if (l.startsWith('+')) out.add(line++);
    else if (l.startsWith(' ')) line++;
  }
  return out;
}

function main(argv) {
  if (argv.length !== 1 || !argv[0]) stop(2, 'check-fix-review.mjs の引数が、一時フォルダのパス 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/check-fix-review.mjs" "<一時フォルダのパス>" の形で、もう一度実行する。');
  const tmp = path.resolve(argv[0]);
  const reviews = path.join(tmp, '査読');
  // 回のフォルダの名前は、数として比べる(文字の順では 10 が 9 より前になるため)
  let rounds = [];
  // 同じフォルダの、つながりの確かめなどのフォルダを回に数えないために、名前が数字だけのものを回のフォルダとする
  try { rounds = fs.readdirSync(reviews, { withFileTypes: true }).filter((e) => e.isDirectory() && /^\d+$/.test(e.name)).map((e) => Number(e.name)).sort((a, b) => a - b); } catch { rounds = []; }
  if (!rounds.length) stop(2, `${reviews} に、査読の回のフォルダがない。`, REVIEW_AGAIN);
  const round = rounds.at(-1);
  const dir = path.join(reviews, String(round));
  const at = (name) => path.join(dir, name);
  const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return stop(2, `${file} を読めない。`, REVIEW_AGAIN); } };
  // 確かめを実行できない(終了コード 2。前提ツールがないなど)ことを、返り値の外れと分けて止める
  const linesOf = (r) => (r.code === 2 ? stop(2, 'つながりの確かめを実行できない。', TOOLS_NEXT, r.lines) : r.lines);
  const material = readChecked(at('材料.json'), '直しの材料', AGAIN);

  // 返り値のファイルを読み、読めて形に合えば中身を、外れれば外れの行を返す
  const readReturn = (name, schema) => {
    let data;
    try { data = fs.readFileSync(at(name), 'utf8'); } catch { return { lines: [`${name}: 返り値のファイル ${at(name)} がないか、読めない。直し方: 返す書式の JSON を、このファイルに書く`] }; }
    try { data = JSON.parse(data); } catch (e) { return { lines: [`${name}: JSON として読めない(${oneLine(e.message)})。直し方: 返す書式の JSON だけを書く`] }; }
    return { data, lines: misfits(at(name), schema).map((l) => `${name}: ${l}`) };
  };

  const pass = (raised) => {
    // 直しの案を読み直し、査読した中身と今の中身が同じときだけ合格にする
    let key = null;
    const plan = readChecked(path.join(tmp, '直しの案.json'), '直しの案', AGAIN);
    try { key = reviewKey(plan); } catch { stop(2, '直しの組か画面のファイルを読めないので、査読した中身と同じかを確かめられない。', REVIEW_AGAIN); }
    if (key !== material.直し) stop(2, '査読のあとに、直しの組か画面のファイルが変わった。', REVIEW_AGAIN);
    // 形に外れた合格の記録を残すと、write-fixes.mjs が読むので、外れたら消す
    const passed = path.join(reviews, '合格.json');
    try { writeChecked(passed, { 回: round, 直し: key }, '査読の合格', AGAIN); } catch (e) { fs.rmSync(passed, { force: true }); throw e; }
    console.log(`合格: 査読の ${round} 回目で、画面のファイル ${material.files.length} 件の直しに、起きる問題が残らない(挙がった問題 ${raised} 件)`);
    process.exit(0);
  };

  if (!fs.existsSync(at('裏取りの指示文.md'))) {
    const design = readText(material.design);
    const linkDir = at('つながりの確かめ');
    try { fs.mkdirSync(linkDir, { recursive: true }); } catch { stop(2, `${linkDir} を作れない。`, '一時フォルダに書けるかを確かめてから、もう一度返事をする。'); }
    writeChecked(path.join(linkDir, '材料.json'), material, '直しの材料', AGAIN);
    writeBytes(path.join(linkDir, 'DESIGN.md'), design);
    const contents = material.files.map((f) => ({ file: f.file, after: readText(f.after), plus: plusLines(readText(f.diff)) }));

    const errors = [];
    const problems = [];
    for (const name of ['査読-1.json', '査読-2.json']) {
      const r = readReturn(name, '直しの査読');
      errors.push(...r.lines);
      if (r.lines.length) continue;
      const ng = (where, what, fix) => errors.push(`${name}: ${where}: ${what}。直し方: ${fix}`);
      const ps = r.data.problems;
      // つながりの確かめは、配列の 1 件ごとの欄しか見られないので、numbers と rule を 1 件ずつの並びにした写しで行い、外れの行の場所を返り値の場所に戻す
      const numbers = ps.flatMap((p, i) => p.numbers.map((number, j) => ({ number, where: `/problems/${i}/numbers/${j}` })));
      const rules = ps.flatMap((p, i) => (p.rule === undefined ? [] : [{ rule: p.rule, where: `/problems/${i}/rule` }]));
      const copy = path.join(linkDir, name);
      writeChecked(copy, { files: r.data.files, problems: ps, numbers, rules }, '査読のつながりの確かめ', AGAIN);
      for (const l of linesOf(V.links('直しの査読.つながり.json', copy, linkDir))) {
        // 1 件ずつの並びの場所(/numbers/<番目> と /rules/<番目>)を、査読者が直す返り値の場所に置き換える
        errors.push(`${name}: ${l.replace(/^\/numbers\/(\d+)\/number/, (_, i) => numbers[i].where).replace(/^\/rules\/(\d+)\/rule/, (_, i) => rules[i].where)}`);
      }
      for (const file of new Set(contents.map((c) => c.file))) {
        const n = r.data.files.filter((f) => f.file === file).length;
        if (n !== 1) ng('/files', `材料の files の ${file} を ${n} 回持つ`, `${file} の before と after を全文読み、files に 1 回だけ書く`);
      }
      ps.forEach((p, i) => {
        const targets = contents.filter((c) => c.file === p.file);
        // 材料にないファイルは、つながりの確かめが外れの行を出す
        const found = targets.map((c) => ({ c, at: places(c.after, p.quote) }));
        if (targets.length && !found.some((x) => x.at.length)) ng(`/problems/${i}/quote`, `引用が、${p.file} の直したあとの中身(after)にない`, 'after のファイルの行を、字のとおりに写す');
        else if (targets.length && p.kind === RULE_KIND && !found.some((x) => x.at.some((lines) => lines.some((l) => x.c.plus.has(l))))) ng(`/problems/${i}/quote`, '引用が、差分(diff)の「+」の行を 1 行も持たない', '反する文を持つ「+」の行の全文を、頭の「+」を除いて写す。直しが書いた文でない問題は、problems から除く');
        if (p.kind === RULE_KIND && p.rule === undefined) ng(`/problems/${i}/rule`, `kind が「${RULE_KIND}」なのに rule がない`, '反した DESIGN.md の規則の番号を書く');
        if (p.kind !== RULE_KIND && p.rule !== undefined) ng(`/problems/${i}/rule`, `kind が「${p.kind}」なのに rule がある`, `rule を消すか、kind を「${RULE_KIND}」にする`);
      });
      problems.push(...ps);
    }
    if (errors.length) stop(1, `査読者の返り値が、決めた書式か材料と合わない(${errors.length} 件。${oneLine(errors[0])})。`, 'もう一度返事をして、直しの査読をやり直す。', errors);
    if (!problems.length) pass(0);
    writeChecked(at('問題.json'), { problems: problems.map((p, i) => ({ id: i + 1, ...p })) }, '直しの問題', AGAIN);
    const work = at('作業-裏取り');
    try { fs.mkdirSync(work, { recursive: true }); } catch { stop(2, `${work} を作れない。`, '一時フォルダに書けるかを確かめてから、もう一度返事をする。'); }
    let body;
    try { body = instruction('裏取りの指示文', '裏取りの返す書式', { 作業用のフォルダのパス: work, 材料のパス: at('材料.json'), 問題のパス: at('問題.json'), プロジェクトのフォルダ: material.project, 返り値のパス: at('裏取り.json') }); } catch (e) { stop(2, `裏取りの指示文を作れない(${oneLine(e.message)})。`, 'スキルのフォルダの references/直しの査読.md を確かめてから、もう一度返事をする。'); }
    // 裏取りの指示文があることを、裏取りに進んだ印にするので、最後に書く
    writeBytes(at('裏取りの指示文.md'), body);
    console.log(`裏取りの指示文のファイル: ${at('裏取りの指示文.md')}`);
    process.exit(7);
  }

  const { problems } = readChecked(at('問題.json'), '直しの問題', AGAIN);
  const name = '裏取り.json';
  const r = readReturn(name, '直しの裏取り');
  const errors = r.lines;
  if (!errors.length) {
    errors.push(...linesOf(V.links('直しの裏取り.つながり.json', at(name), dir)).map((l) => `${name}: ${l}`));
    for (const p of problems) {
      const n = r.data.answers.filter((a) => a.id === p.id).length;
      if (n !== 1) errors.push(`${name}: /answers: 問題.json の id ${p.id} の答えを ${n} 件持つ。直し方: id ${p.id} の答えを 1 件だけ書く`);
    }
  }
  if (errors.length) stop(5, `裏取りの返り値が、決めた書式か挙げられた問題と合わない(${errors.length} 件。${oneLine(errors[0])})。`, 'もう一度返事をして、直しの査読をやり直す。', errors);
  // 「決まらない」は、壊れた直しを書き込まないために、「起きる」と同じに残す
  const left = problems.filter((p) => r.data.answers.find((a) => a.id === p.id).answer !== '起きない');
  if (!left.length) pass(problems.length);
  for (const p of left) {
    const list = `番号 ${p.numbers.join('、')}`;
    const fix = round >= 3 ? `${list} の組をすべての直しの組から除き、unresolved に理由「査読で見つかった問題を直せない」で入れる` : oneLine(p.fix);
    console.error(`書き直す: ${p.file}(${list})は、${p.kind}: ${oneLine(p.result)}(直し方: ${fix})`);
  }
  stop(6, `直しを書き込むと起きる問題か、起きるかが決まらない問題が残る(${left.length} 件)。`, '標準エラーの「書き直す: 」の行の直し方で、直しの組の json と直しの案.json を書き直し、step 3-2 の確かめから、もう一度実行する。');
}

// スキルのフォルダがリンク越しに呼ばれても本体が動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  onUnexpected('check-fix-review.mjs');
  main(process.argv.slice(2));
}
