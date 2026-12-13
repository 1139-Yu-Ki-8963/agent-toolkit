#!/usr/bin/env node
// 目的: AI が決める step 3-1、3-2、3-3、3-4、3-6 が一時フォルダに書いた結果の JSON(全体の案、step の案、受け渡す値と中間成果物の表、合格の条件、構成の案)を、references/構成の案の結果の形.md の「結果の JSON の形」の章の形(欄、選択肢、件数、「決まらない」の値、結果の間の phase の番号の食い違い)で確かめる
// 引数: "<一時フォルダのパス>" <結果の名前>(全体の案、step の案、受け渡す値と中間成果物の表、合格の条件、構成の案のどれか)
// 読むもの: <一時フォルダのパス>/<結果の名前>.json と、食い違いを見るときの <一時フォルダのパス>/全体の案.json(あるときだけ)
// 書くもの: 標準出力に「<結果の名前>.json: 合う」の 1 行。外れたときは、標準エラーに「理由: 」(直す箇所の一覧)と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は形に合う。1 は形に外れる箇所があるか、「決まらない」の値を持つか、JSON として読めない。2 は引数の誤りか、結果のファイルがない
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const NAMES = ['全体の案', 'step の案', '受け渡す値と中間成果物の表', '合格の条件', '構成の案'];
const args = process.argv.slice(2);
if (args.length !== 2 || !NAMES.includes(args[1])) {
  stop(2, `結果を確かめるスクリプトの引数が、"<一時フォルダのパス>" と結果の名前(${NAMES.join('、')} のどれか)の 2 つでない。`, 'node "<SKILL.md があるフォルダ>/scripts/check-plan-result.mjs" "<一時フォルダのパス>" <結果の名前> の形で、もう一度実行する。');
}
const [tmp, name] = args;
const file = path.join(tmp, `${name}.json`);
if (!fs.existsSync(file)) {
  stop(2, `${file} がない。`, `step で「${name}」を ${file} に書いてから、もう一度実行する。`);
}
let data;
try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
  stop(1, `${file} を JSON として読めない(${e.message})。`, `「${name}」を決め直して JSON の形で書き直すため、もう一度実行する。`);
}

const errors = [];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// 空でない文か数を、空でない値とする(番号は "1" と 1 のどちらでもよい)。
const text = (v) => (typeof v === 'string' && v.trim() !== '') || typeof v === 'number';
const need = (cond, msg) => { if (!cond) errors.push(msg); };

// どの欄でも、値が「決まらない」なら外れとする。
const undecided = (v, at) => {
  if (v === '決まらない') errors.push(`${at} が「決まらない」`);
  else if (Array.isArray(v)) v.forEach((x, i) => undecided(x, `${at}[${i}]`));
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) undecided(x, `${at}.${k}`);
};
undecided(data, name);

const rows = (v, at, keys, min) => {
  if (!Array.isArray(v)) { errors.push(`${at} が配列でない`); return []; }
  need(v.length >= min, `${at} が ${min} 行以上でない`);
  v.forEach((r, i) => {
    if (!isObj(r)) { errors.push(`${at}[${i}] が組でない`); return; }
    for (const k of keys) need(text(r[k]), `${at}[${i}] の欄「${k}」が空`);
  });
  return v.filter(isObj);
};
const phasesOf = () => {
  const f = path.join(tmp, '全体の案.json');
  if (!fs.existsSync(f)) return null;
  try { return (JSON.parse(fs.readFileSync(f, 'utf8'))['phase の一覧'] || []).map((p) => String(p['番号'])); } catch { return null; }
};

if (!isObj(data)) errors.push(`${name} が組でない`);
else if (name === '全体の案') {
  for (const k of ['名前', 'description', '題名', '目的']) need(text(data[k]), `欄「${k}」が空`);
  need(Array.isArray(data['全体の決まり']) || text(data['全体の決まり']), '欄「全体の決まり」が配列でも文でもない');
  rows(data['開始時の入力の表'], '開始時の入力の表', [], 1);
  rows(data['最終出力の表'], '最終出力の表', [], 1);
  if (data['前提ツールの表'] !== 'なし') rows(data['前提ツールの表'], '前提ツールの表', [], 0);
  const ph = rows(data['phase の一覧'], 'phase の一覧', ['番号', '名前', 'phase の入力', 'phase の出力'], 2);
  ph.forEach((p, i) => need(String(p['番号']) === String(i + 1), `phase の一覧[${i}] の番号が ${i + 1} でない`));
  // 構成の案を写すときは、この欄を持たないことがある。
  need(data['別のスキルにするもの'] === undefined || Array.isArray(data['別のスキルにするもの']) || text(data['別のスキルにするもの']), '欄「別のスキルにするもの」が配列でも文でもない');
} else if (name === 'step の案') {
  const steps = rows(data['step の一覧'], 'step の一覧', ['番号', '名前', '種別', '流れのパターン'], 1);
  const seen = new Set();
  for (const st of steps) {
    const n = String(st['番号'] ?? '');
    need(/^\d+-\d+$/.test(n), `step「${n}」の番号が <phase の番号>-<phase の中の番号> の形でない`);
    need(!seen.has(n), `step「${n}」の番号が重なる`);
    seen.add(n);
    need(['固定の手順', 'AI による推論'].includes(st['種別']), `step ${n} の種別「${st['種別']}」が「固定の手順」か「AI による推論」でない`);
    need(['直列', '分岐', '繰り返し', 'やり直し', 'ユーザー確認', '委任'].includes(st['流れのパターン']), `step ${n} の流れのパターン「${st['流れのパターン']}」が 6 つのどれでもない`);
    if (st['流れのパターン'] === 'ユーザー確認' && Array.isArray(st['選択肢'])) {
      need(st['選択肢'].length >= 2 && st['選択肢'].length <= 4, `step ${n} の選択肢が 2 つから 4 つでない`);
    }
  }
  const ph = phasesOf();
  if (ph) {
    const used = new Set([...seen].map((n) => n.split('-')[0]));
    for (const n of seen) need(ph.includes(n.split('-')[0]), `step ${n} の phase が全体の案の phase の一覧にない`);
    for (const p of ph) need(used.has(p), `全体の案の phase ${p} が step を持たない`);
  }
  if (data['付属のファイルの一覧'] !== 'なし') rows(data['付属のファイルの一覧'], '付属のファイルの一覧', ['パス', '種類', '内容', '章の本文'], 0);
} else if (name === '受け渡す値と中間成果物の表') {
  const v = data['受け渡す値の表'];
  if (v !== 'なし') rows(v, '受け渡す値の表', ['名前', '出す step', '使う step'], 0);
  const m = data['中間成果物の表'];
  if (m !== 'なし') rows(m, '中間成果物の表', ['名前', '置き場', '作る step', '消す step'], 0);
} else if (name === '合格の条件') {
  const list = rows(data['合格の条件'], '合格の条件', ['phase'], 1);
  for (const c of list) {
    const lines = c['条件'];
    if (!Array.isArray(lines) || lines.length === 0) { errors.push(`phase ${c.phase} の条件が 1 行以上の配列でない`); continue; }
    lines.forEach((l, i) => need(text(l), `phase ${c.phase} の条件[${i}] が空`));
  }
  const ph = phasesOf();
  if (ph) {
    const got = list.map((c) => String(c.phase)).sort();
    need(JSON.stringify(got) === JSON.stringify([...ph].sort()), `合格の条件の phase の番号(${got.join('、')})が、全体の案の phase の一覧の番号(${ph.join('、')})と違う`);
  }
} else if (name === '構成の案') {
  need(text(data['構成の案']), '欄「構成の案」が空');
  const items = Array.isArray(data['項目']) ? data['項目'] : [];
  for (const k of ['名前と description', '題名', '目的', '全体の決まり', '出力先のフォルダ', '前提ツールの表', '書くすべてのファイルのパスの一覧', '全体像の表', 'phase の欄', 'step の一覧', '付属のファイルの一覧', '省ける部分の選択', '別のスキルにするもの']) {
    need(items.includes(k), `欄「項目」が「${k}」を持たない`);
  }
}

if (errors.length > 0) {
  stop(1, `${file} が形に合わない(${errors.join('、')})。`, `「${name}」の外れた箇所を決め直せるときは、もう一度実行する。「決まらない」の値は、依頼の範囲を狭めるか分けてから、もう一度実行する。`);
}
console.log(`${name}.json: 合う`);
process.exit(0);
