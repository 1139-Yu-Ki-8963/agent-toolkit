#!/usr/bin/env node
// 目的: AI が決める step(3-2、3-3、3-4、3-6)が一時フォルダに書いた結果を、リファレンスの「結果の JSON の形」の章の形で確かめ、位置の行の番号と引用が置き場のファイルの行と一致するかを確かめる。step 3-2 で依頼が規約の一式を書き換える形でないときは、中止の理由を出す
// 引数: <step の番号> "<結果のファイルのパス>"(3-2 は仕分けの結果.json、3-3 は変更の位置.json、3-4 は規則の文の案.json、3-6 は書き直し後の規則の文.json。ほかの JSON は同じフォルダから読む)
// 読むもの: <結果のファイルのパス>、同じフォルダの入力の一覧.json(3-3、3-4、3-6)と変更の位置.json(3-4、3-6)、位置が指す規約の一式のファイル(3-3、3-4、3-6)
// 書くもの: なし(合わないときと中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は形に合う。1 は形に合わないか、「決まらない」を持つ。2 は引数の誤り。3 は依頼が規約の一式を書き換える形でない(step 3-2 だけ)
import fs from 'node:fs';
import path from 'node:path';
import { readJson, toLines, anchorOk, termFileKey } from './lib-change.mjs';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const str = (v) => typeof v === 'string' && v.trim() !== '';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const strList = (v) => Array.isArray(v) && v.every(str);

// 閉じた選択肢
const TYPES = ['規約集にも雛形にもしないもの', '設計書に置くもの', '規約集の章「はじめに」に置くもの', '雛形に置くもの', '規約の規則'];
const FORMS = ['書き換える形', '種類 1 か種類 2 だけ', '置き場が決まらない', '既にある規則が依頼の内容をすべて持つ'];
const PLACES = ['規約集', '雛形の規約集', '雛形'];
const KINDS = ['追加する', '直す', '消す'];
const CHECKS = [
  '置き場の既にある規則と重なるか',
  '置き場の既にある規則と食い違うか',
  '同じことを 2 か所に書くことになるか',
  '規約集の章「はじめに」の節「この規約集が満たすこと」に反するか',
  '判定の仕方(機械的か AI の推論か)を決められるか',
  '成果物を見て合否が決まる文にできるか',
];
const CHECK_VALUES = ['合う', '合わない', '該当なし'];
const DELETE_RECORD = ['消した日', '規約集と観点', '原文', '理由', '根拠にした事実', '置き換え先', '決めた人'];
const UNDECIDED = '決まらない';

const [step, file] = process.argv.slice(2);
if (!['3-2', '3-3', '3-4', '3-6'].includes(step) || !file) {
  console.error('引数の誤り。node scripts/check-result.mjs <3-2|3-3|3-4|3-6> "<結果のファイルのパス>" の形で実行してください。');
  process.exit(2);
}
const dir = path.dirname(file);
const NAMES = { '3-2': '仕分けの結果', '3-3': '変更の位置', '3-4': '規則の文の案', '3-6': '書き直し後の規則の文' };
const name = NAMES[step];
const redo = `step ${step} の「${name}」を、リファレンス references/規約の改訂.md の「結果の JSON の形」の章の形に直して書き直してから、確かめをもう一度実行する。`;

let data;
try { data = readJson(file); } catch (e) { stop(1, `${file} を JSON として読めない(${e.message.split('\n')[0]})。`, redo); }

// JSON の中の「決まらない」は、どの欄にあっても中止する
const undecided = [];
const scan = (v, at) => {
  if (v === UNDECIDED) undecided.push(at);
  else if (Array.isArray(v)) v.forEach((x, i) => scan(x, `${at}[${i}]`));
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) scan(x, at ? `${at}.${k}` : k);
};
scan(data, '');
if (undecided.length > 0) stop(1, `step ${step} の「${name}」に「決まらない」がある(${undecided.join('、')})。`, '依頼の文に、追加する、直す、消したい決まりと、置き場か置く位置を追記してから、もう一度実行する。');

const errors = [];
const need = (ok, msg) => { if (!ok) errors.push(msg); };
const lines = (p) => toLines(fs.readFileSync(p, 'utf8'));
const pos = (v) => isObj(v) && Number.isInteger(v.行の番号) && str(v.引用);
const inputsOf = () => readJson(path.join(dir, '入力の一覧.json'));

if (step === '3-2') {
  need(isObj(data), '結果が JSON のオブジェクトでない');
  need(Array.isArray(data.依頼の決まりの一覧) && data.依頼の決まりの一覧.length > 0 && data.依頼の決まりの一覧.every((r) => isObj(r) && str(r.文) && TYPES.includes(r.種類)), `欄「依頼の決まりの一覧」が、欄「文」と欄「種類」(${TYPES.join('、')} のどれか)を持つ 1 件以上の一覧でない`);
  need(FORMS.includes(data.書き換える形か), `欄「書き換える形か」が ${FORMS.join('、')} のどれでもない`);
  need(strList(data['種類 2 の文']), '欄「種類 2 の文」が文の一覧でない');
  need(strList(data.この回で扱わない決まり), '欄「この回で扱わない決まり」が文の一覧でない');
  need(strList(data.依頼を変える案), '欄「依頼を変える案」が文の一覧でない');
  if (data.書き換える形か === '書き換える形') {
    const t = data.扱う決まり;
    need(isObj(t) && str(t.文) && PLACES.includes(t.置き場のファイル) && str(t.置き場の章) && KINDS.includes(t.変更の種類), `欄「扱う決まり」が、欄「文」「置き場のファイル」(${PLACES.join('、')})「置き場の章」「変更の種類」(${KINDS.join('、')})を持たない`);
    const c = data.確かめた結果;
    need(Array.isArray(c) && c.length === CHECKS.length && CHECKS.every((k) => c.filter((r) => isObj(r) && r.確かめること === k && CHECK_VALUES.includes(r.結果)).length === 1), `欄「確かめた結果」が、6 つの確かめること(${CHECKS.join('、')})を 1 件ずつ、結果(${CHECK_VALUES.join('、')})と持つ一覧でない`);
  } else if (FORMS.includes(data.書き換える形か)) {
    need(str(data.中止の決まりの文), '書き換える形でないのに、欄「中止の決まりの文」がない');
    if (data.書き換える形か === '既にある規則が依頼の内容をすべて持つ') need(str(data.既にある規則の観点) && data.既にある規則の観点 !== 'なし', '欄「既にある規則の観点」がない');
  }
  if (errors.length > 0) stop(1, `step 3-2 の「仕分けの結果」が形に合わない(${errors.join('。')})。`, redo);
  if (data.書き換える形か !== '書き換える形') {
    const what = data.書き換える形か === '既にある規則が依頼の内容をすべて持つ' ? `既にある規則「${data.既にある規則の観点}」が依頼の内容をすべて持つ` : data.書き換える形か;
    stop(3, `依頼が規約の一式を書き換える形でない(${what}。${data.中止の決まりの文})。`, '1 回だけの作業はその場で依頼し、スキルの手順はそのスキルを直し、設計書に置くものは設計書に書き、置き場が決まらないものは規約の一式を手で直す。');
  }
  console.log('仕分けの結果: 形に合う');
  process.exit(0);
}

if (step === '3-3') {
  const p = data;
  need(isObj(p), '結果が JSON のオブジェクトでない');
  need(PLACES.includes(p.置き場のファイル), `欄「置き場のファイル」が ${PLACES.join('、')} のどれでもない`);
  need(KINDS.includes(p.変更の種類), `欄「変更の種類」が ${KINDS.join('、')} のどれでもない`);
  need(['規則', '行'].includes(p.形), '欄「形」が「規則」か「行」でない');
  need(p.形 !== '規則' || p.置き場のファイル !== '雛形', '置き場のファイルが雛形なのに、欄「形」が「規則」');
  for (const k of ['置く規約か節', '当たる規約か節', '置く位置', '規則の番号', '観点', '直したあとの観点']) need(str(p[k]), `欄「${k}」が空`);
  need(p.規則の番号 === 'なし' || /^\d+-\d+$/.test(p.規則の番号 ?? ''), '欄「規則の番号」が「<規約の番号>-<番号>」か「なし」でない');
  need(p.形 !== '規則' || (p.規則の番号 !== 'なし' && p.観点 !== 'なし'), '欄「形」が「規則」なのに、規則の番号か観点が「なし」');
  need(pos(p.位置), '欄「位置」が「行の番号」と「引用」を持たない');
  need(['要る', '要らない'].includes(p.参照の修正の要否), '欄「参照の修正の要否」が「要る」か「要らない」でない');
  const changes = p.変更の種類 === '消す' || (p.変更の種類 === '直す' && p.直したあとの観点 !== 'なし' && p.直したあとの観点 !== p.観点);
  need(p.参照の修正の要否 === (changes ? '要る' : '要らない'), `欄「参照の修正の要否」が、変更の種類と観点から決まる「${changes ? '要る' : '要らない'}」と違う`);
  const nw = p.新しい規約か節;
  need(nw === 'なし' || (isObj(nw) && str(nw.見出し) && str(nw.場面の文) && p.変更の種類 === '追加する'), '欄「新しい規約か節」が「なし」か、追加するときの「見出し」と「場面の文」を持つオブジェクトでない');
  const fix = p.並べ方の文の直し;
  need(fix === 'なし' || (isObj(fix) && pos(fix.位置) && str(fix.後の文)), '欄「並べ方の文の直し」が「なし」か、「位置」と「後の文」を持つオブジェクトでない');
  if (errors.length === 0) {
    const target = inputsOf().規約の一式のパス[p.置き場のファイル];
    const ls = lines(target);
    need(anchorOk(ls, p.位置), `欄「位置」の ${p.位置.行の番号} 行目が、${target} の行と一致しない`);
    // 規則を追加する位置の次の行は、空行か見出しかファイルの末尾とする(規則の本文の途中に入らないようにするため)
    if (p.変更の種類 === '追加する' && p.形 === '規則' && p.新しい規約か節 === 'なし') { const nx = ls[p.位置.行の番号]; need(nx === undefined || nx.trim() === '' || /^#{1,6} /.test(nx), `規則を追加する位置の ${p.位置.行の番号} 行目の次の行が、空行か見出しでない(規則の本文の途中に入る)`); }
    if (p.変更の種類 !== '追加する' && p.形 === '規則') need(ls[p.位置.行の番号 - 1]?.trim() === `### 規則${p.規則の番号}:${p.観点}`, `直すか消す規則の位置の行が、見出し「### 規則${p.規則の番号}:${p.観点}」でない`);
    if (isObj(fix)) need(anchorOk(ls, fix.位置), `欄「並べ方の文の直し」の位置の ${fix.位置.行の番号} 行目が、${target} の行と一致しない`);
  }
  if (errors.length > 0) stop(1, `step 3-3 の「変更の位置」が形に合わない(${errors.join('。')})。`, redo);
  console.log(`変更の位置: 形に合う。参照の修正の要否: ${p.参照の修正の要否}`);
  process.exit(0);
}

// 3-4 と 3-6
const p = readJson(path.join(dir, '変更の位置.json'));
const d = data;
need(isObj(d), '結果が JSON のオブジェクトでない');
const deleting = p.変更の種類 === '消す';
if (deleting) need(d.規則の文 === 'なし', '変更の種類が消すなのに、欄「規則の文」が「なし」でない');
else need(strList(d.規則の文) && d.規則の文.length > 0, '欄「規則の文」が 1 行以上の文の一覧でない');
if (!deleting && p.形 === '規則' && strList(d.規則の文)) {
  const view = p.変更の種類 === '直す' && p.直したあとの観点 !== 'なし' ? p.直したあとの観点 : p.観点;
  need(new RegExp(`^### 規則\\d+-\\d+:${view.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`).test(d.規則の文[0]), `規則の文の 1 行目が、見出し「### 規則<規約の番号>-<番号>:${view}」でない`);
  need(d.規則の文.some((l) => /^- 判定の仕方: (機械的|AI の推論)$/.test(l)), '規則の文が、「- 判定の仕方: 機械的」か「- 判定の仕方: AI の推論」の行を持たない');
}
const term = d.新しい語;
need(term === 'なし' || (isObj(term) && str(term.語) && str(term.意味) && /^\|.+\|.+\|$/.test(term.行 ?? '') && pos(term.位置)), '欄「新しい語」が「なし」か、「語」「意味」「行」(表の 1 行)「位置」を持つオブジェクトでない');
need(/^\| \d{4}-\d{2}-\d{2} \| .+ \| 決定 \|$/.test(d.決定の記録の行 ?? ''), '欄「決定の記録の行」が「| <日付> | <決定。理由と出どころ> | 決定 |」の形でない');
const rec = d.消した規則の記録;
if (deleting) need(isObj(rec) && DELETE_RECORD.every((k) => str(rec[k])), `変更の種類が消すなのに、欄「消した規則の記録」が ${DELETE_RECORD.join('、')} を持たない`);
else need(rec === 'なし', '変更の種類が消すでないのに、欄「消した規則の記録」が「なし」でない');
if (errors.length === 0 && isObj(term)) {
  const tfile = inputsOf().規約の一式のパス[termFileKey(p)];
  need(anchorOk(lines(tfile), term.位置), `欄「新しい語」の位置の ${term.位置.行の番号} 行目が、${tfile} の行と一致しない`);
}
if (errors.length > 0) stop(1, `step ${step} の「${name}」が形に合わない(${errors.join('。')})。`, redo);
console.log(`${name}: 形に合う`);
