#!/usr/bin/env node
// 目的: AI が決める step(3-2、3-4、4-7)が一時フォルダに書いた結果を、リファレンス「シナリオテストの表の作り方」の章「結果の JSON の形」の形と、閉じた選択肢と、件数と、根拠の行が引用の文字を持つかで確かめ、結果が中止に当たるとき(全文でない前提の状況、正常系のシナリオが通さない phase、却下の理由の 3 つの問いの「はい」がちょうど 1 つでないとき、「決まらない」)に中止の 2 行を出す
// 引数: <step の番号(3-2、3-4、4-7 のどれか)> "<一時フォルダのパス>"
// 読むもの: <一時フォルダのパス> の、3-2 では 前提の状況の判定.json、シナリオの一覧.json、読んだテスト計画書.md、3-4 では 正常系の phase の判定.json、シナリオの表の値.json、読んだテスト計画書.json と、そこにあるテスト対象のスキルの SKILL.md、4-7 では 却下の理由の判定.json
// 書くもの: なし(合うときは標準出力に 1 行。4-7 では、その行は却下の理由が指す実施する範囲。外れたときと中止に当たるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は形のとおりで、中止に当たらない。1 は形と違うか、中止に当たる(「決まらない」を持つときを含む)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { FILES, RANGES, stop, usage, readJson, joinList, byNumber } from './lib-scenarios.mjs';

const [step, tmp] = process.argv.slice(2);
const STEPS = { '3-2': FILES.setupJudge, '3-4': FILES.phaseJudge, '4-7': FILES.rejectJudge };
if (!STEPS[step] || !tmp) usage('引数の誤り。node scripts/check-result.mjs <3-2、3-4、4-7 のどれか> "<一時フォルダのパス>" の形で実行してください。');

const resultFile = path.join(tmp, STEPS[step]);
let r;
try { r = readJson(tmp, STEPS[step]); } catch { stop(`${resultFile} がないか、JSON として読めない。`, 'もう一度実行する。'); }
const problems = [];
const add = (m) => problems.push(m);
const str = (v) => typeof v === 'string' && v.trim() !== '';
const YES_NO = ['はい', 'いいえ', '決まらない'];
const arr = (where, v) => { if (!Array.isArray(v)) { add(`${where} が配列でない`); return []; } return v; };
// 根拠は、ファイルのその行が引用の文字を持つときだけ合う
const fileLines = new Map();
const quoteOk = (where, g, file) => {
  if (!g || typeof g !== 'object') { add(`${where}の根拠がない`); return; }
  if (!fileLines.has(file)) { try { fileLines.set(file, fs.readFileSync(file, 'utf8').split('\n')); } catch { fileLines.set(file, null); } }
  const ls = fileLines.get(file);
  if (!ls) { add(`${where}の根拠のファイル ${file} を読めない`); return; }
  if (!Number.isInteger(g['行']) || g['行'] < 1 || g['行'] > ls.length) { add(`${where}の根拠の行 ${g['行']} が、ファイルの行の範囲(1 から ${ls.length})にない`); return; }
  if (!str(g['引用']) || !ls[g['行'] - 1].includes(g['引用'])) add(`${where}の根拠の引用が、${g['行']} 行目の文字にない`);
};
const finishFormat = () => {
  if (problems.length === 0) return;
  stop(`${resultFile} の結果が、リファレンス「シナリオテストの表の作り方」の章「結果の JSON の形」と合わない(${problems.join('、')})。`, 'もう一度実行する。同じ外れが続くときは、外れた箇所が指すテスト計画書かテスト対象のスキルの行を確かめる。');
};

if (step === '3-2') {
  const toSee = readJson(tmp, FILES.scenarios)['見る中身の組'];
  const list = arr('欄「判定」', r['判定']);
  if (list.length !== toSee.length) add(`欄「判定」の件数 ${list.length} が、シナリオの一覧の欄「見る中身の組」の件数 ${toSee.length} と違う`);
  const planFile = path.join(tmp, FILES.original);
  list.forEach((j, i) => {
    const w = `判定の ${i + 1} 件目`;
    const g = toSee.find((x) => x['前提の状況'] === j['前提の状況'] && x['行'] === j['行']);
    if (!g) { add(`${w}の前提の状況と行の組が、見る中身の組にない`); return; }
    if (!YES_NO.includes(j['全文か'])) add(`${w}の全文かの値「${j['全文か']}」が選択肢(${YES_NO.join('、')})にない`);
    quoteOk(w, j['根拠'], planFile);
    if (j['根拠'] && !g['見る範囲'].some((x) => x['行'] === j['根拠']['行'])) add(`${w}の根拠の行が、見る範囲の行でない`);
  });
  finishFormat();
  const undecided = [...new Set(list.filter((j) => j['全文か'] === '決まらない').map((j) => j['前提の状況']))];
  if (undecided.length > 0) {
    stop(`前提の状況 ${joinList(undecided)} の中身が、置くファイルの全文かを決められない。`, 'テスト計画書の章「前提の状況として置くファイルとコマンド」の中身を、ファイルの全文か、「- 元のファイル:」の行と変える箇所の組の形に直してから、もう一度実行する。');
  }
  const notFull = [...new Set(list.filter((j) => j['全文か'] === 'いいえ').map((j) => j['前提の状況']))];
  if (notFull.length > 0) {
    stop(`前提の状況 ${joinList(notFull)} の中身が、置くファイルの全文でなく、ファイルの説明か元のファイルとの差分で書かれている。`, 'テスト計画書の章「前提の状況として置くファイルとコマンド」の中身を、ファイルの全文か、「- 元のファイル:」の行と変える箇所の組の形に直してから、もう一度実行する。');
  }
  console.log(`前提の状況の判定: ${list.length} 件の組が、すべて全文である。`);
}

if (step === '3-4') {
  const skillMd = readJson(tmp, FILES.plan)['テスト対象のスキルの SKILL.md'];
  const list = arr('欄「phase の一覧」', r['phase の一覧']);
  if (list.length === 0) add('欄「phase の一覧」が 0 件');
  const seen = new Set();
  list.forEach((p, i) => {
    const w = `phase の一覧の ${i + 1} 件目`;
    if (!/^[1-9][0-9]*$/.test(String(p['phase']))) add(`${w}の phase「${p['phase']}」が 1 から始まる整数でない`);
    if (seen.has(String(p['phase']))) add(`${w}の phase が、ほかの件と重なる`);
    seen.add(String(p['phase']));
    if (!YES_NO.includes(p['正常系で除くか'])) add(`${w}の正常系で除くかの値「${p['正常系で除くか']}」が選択肢(${YES_NO.join('、')})にない`);
    quoteOk(w, p['根拠'], skillMd);
  });
  finishFormat();
  const undecided = list.filter((p) => p['正常系で除くか'] === '決まらない').map((p) => String(p['phase'])).sort(byNumber);
  if (undecided.length > 0) {
    stop(`テスト対象のスキルの phase ${joinList(undecided)} が、正常系で除く phase かを決められない。`, 'テスト対象のスキルの SKILL.md の、その phase の最初の step へ進む行を確かめてから、もう一度実行する。');
  }
  // 足りない phase は、スキルの phase のうち正常系で除く phase でない番号で、正常系のシナリオの通す phase にないもの
  const normal = readJson(tmp, FILES.values)['シナリオ'].find((s) => s['実施する範囲'] === '正常系だけ');
  const passes = new Set(normal['通す phase'].split('、'));
  const lacking = list.filter((p) => p['正常系で除くか'] === 'いいえ' && !passes.has(String(p['phase']))).map((p) => String(p['phase'])).sort(byNumber);
  if (lacking.length > 0) {
    stop(`正常系のシナリオ ${normal['シナリオの番号']} の通す phase が、phase ${joinList(lacking)} を持たない。`, `designing-skill-test-cases でテスト計画書を作り直し、最初に流すケースと同じ操作で phase ${joinList(lacking)} の合格の条件を期待する結果に持つテストケースを持たせてから、もう一度実行する。`);
  }
  console.log(`正常系の phase の判定: 正常系のシナリオ ${normal['シナリオの番号']} が、正常系で除く phase のほかの phase をすべて通す。`);
}

if (step === '4-7') {
  if (!str(r['却下の理由'])) add('欄「却下の理由」が空');
  // 3 つの問いの答え。却下の理由が指す範囲は、「はい」がちょうど 1 つで「決まらない」がないときの、その問いの範囲
  const answers = RANGES.map((range) => ({ range, v: r[`${range}を指すか`] }));
  for (const a of answers) if (!YES_NO.includes(a.v)) add(`欄「${a.range}を指すか」の値「${a.v}」が選択肢(${YES_NO.join('、')})にない`);
  if (!str(r['根拠']?.['引用']) || (str(r['却下の理由']) && !r['却下の理由'].includes(r['根拠']['引用']))) add('欄「根拠」の引用が、却下の理由の文字にない');
  finishFormat();
  const yes = answers.filter((a) => a.v === 'はい');
  if (yes.length !== 1 || answers.some((a) => a.v === '決まらない')) stop(`却下の理由「${r['却下の理由']}」は、実施する範囲の 3 つの値のどれも指さない。`, '実施するケースの番号を依頼の文に書いて、もう一度実行する。');
  console.log(yes[0].range);
}
