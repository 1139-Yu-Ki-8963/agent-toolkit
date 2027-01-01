#!/usr/bin/env node
// 目的: AI が決める step が一時フォルダに書いた結果のうち、形のファイルとつながりの一覧では見られない決まり(件数、欄どうしの食い違い、期待する結果の語、追加するファイルのパス)を確かめ、直せる外れと、「いいえ」か「決まらない」での中止を、別の終了コードで分ける
// 引数: <2-8 か 3-1> "<一時フォルダのパス>"
// 読むもの: 2-8 は <一時フォルダのパス>/種別の表.json。3-1 は <一時フォルダのパス>/直しの案.json と、読んだ判定の記録.json、読んだテスト計画書.json、実行の記録の中止の理由.json、種別の表.json と、期待の根拠のファイル。形の確かめのための references/ の、同じ名前の .schema.json と .つながり.json と、load-ajv.mjs が読む Ajv 一式
// 書くもの: なし。外れのときは、標準エラーに「<欄の場所>: <外れ>。直し方: <直し方>」の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は決まりのとおり。1 は、書いた結果に外れがある(実行者が直して、もう一度確かめる)か、前の step のスクリプトが書いた JSON を読めない。2 は引数の誤りか、形の確かめを実行できない(Ajv 一式がない)。5 は、種別の表の有無が「はい」でないか、結果が「決まらない」を持つか、行の「判定」が決まった 2 つの値のどちらでもない
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, readJson, misfits, joinList } from './lib-plan.mjs';

const [step, tmp] = process.argv.slice(2);
if (!['2-8', '3-1'].includes(step) || !tmp) usage('node scripts/check-result.mjs <2-8 か 3-1> "<一時フォルダのパス>"');

const errors = [];
const err = (where, what, how) => errors.push(`${where}: ${what}。直し方: ${how}`);
const finish = () => {
  if (errors.length === 0) return;
  for (const e of errors) console.error(e);
  process.exit(1);
};
// 実行者が書いた結果を読む。形かつながりの外れは、実行者が直せるように、2 行の中止にせず、外れの行のまま終了コード 1 で出す
const readResult = (name) => {
  let value = null;
  try { value = JSON.parse(fs.readFileSync(path.join(tmp, name), 'utf8')); } catch (e) { err(name, `JSON として読めない(${e.code ?? e.message})`, 'リファレンス「テスト計画書の修正の決まり」の章「結果の JSON の形」の形で書き直す'); }
  finish();
  errors.push(...misfits(tmp, name));
  finish();
  return value;
};

if (step === '2-8') {
  const r = readResult(FILES.kinds);
  if (r['種別の表の有無'] !== 'はい') {
    stop(`規約集 skill-template-rule の規則「テストケースは種別を 1 つ持つ」の表が、文脈にあると決められない(種別の表の有無: ${r['種別の表の有無']})。`, 'テスト計画書が output/<スキルの名前>/tests フォルダか skills/tests フォルダの下にあるか、規約集の `paths` がテスト計画書の場所に当たるかを確かめてから、もう一度実行する。', { code: 5 });
  }
  if (r['種別の表'].length === 0) err('/種別の表', '「種別の表の有無」が「はい」なのに、行が 0 件', '文脈にある規則の表の行を、すべて写す');
  finish();
  process.exit(0);
}

// ---- 3-1 直しの案 ----
const fix = readResult(FILES.fix);
const record = readJson(tmp, FILES.record);
const plan = readJson(tmp, FILES.plan);
const runs = readJson(tmp, FILES.runs);
readJson(tmp, FILES.kinds);
const numbers = record['直すケースの番号'];
const undecided = [];
const listed = (n, item) => fix['ユーザーに見せる一覧'].some((x) => x['ケースの番号'] === n && x['直せない項目'] === item);

// 中止の理由の文の中のパスの語(`/` を含むか拡張子を持つ語)。文の括弧や句読点をパスの一部と取り違えないように、空白と記号で区切り、点のあとに英数字が続いて終わる語を、拡張子を持つ語とする
const pathWords = (reason) => reason.split(/[\s「」『』()()、。,:]+/).filter((w) => w.includes('/') || /\.[A-Za-z0-9]+$/.test(w));
// 理由の文のパスは実行のフォルダの絶対パスで書かれることがあり、直しの案のパスは相対パスなので、ホームを表す記号と前後の / を除き、前の部分を 1 つずつ外した形も、同じパスとして扱う
const pathForms = (w) => {
  const t = (w.startsWith('~') ? w.slice(1) : w).replace(/^\/+/, '').replace(/\/+$/, '');
  const parts = t.split('/');
  return parts.map((_, k) => parts.slice(k).join('/')).filter((x) => x !== '');
};
const underReason = (p, reasons) => {
  // フォルダのパスの末尾の / の有無で、同じパスを違うパスとしないために除く
  const q = p.replace(/\/+$/, '');
  return reasons.some((r) => pathWords(r).some((w) => pathForms(w).some((f) => q === f || q.startsWith(`${f}/`))));
};

const base = record['テスト対象のスキルのフォルダの絶対パス'];
fix['期待の根拠'].forEach((g, i) => {
  if (!path.resolve(g['ファイル']).startsWith(path.resolve(base) + path.sep)) err(`/期待の根拠/${i}/ファイル`, `${g['ファイル']} が、テスト対象のスキルのフォルダの下にない`, `${base} の下のファイルの絶対パスを書く`);
});

for (const n of numbers) {
  const count = fix['ケース'].filter((c) => c['ケースの番号'] === n).length;
  if (count !== 1) err('/ケース', `直すケース ${n} が、1 件ずつない(${count} 件)`, `ケースの番号が ${n} の件を 1 件にする`);
}
for (const x of fix['ユーザーに見せる一覧']) if (x['直せない項目'] === '決まらない') undecided.push(`ケース ${x['ケースの番号']} の「直せない項目」`);
fix['ケース'].forEach((c, ci) => {
  const at = `/ケース/${ci}`;
  const n = c['ケースの番号'];
  const row = plan['直すケース'].find((r) => r['番号'] === n);
  const run = runs['ケース'].find((r) => r['ケースの番号'] === n);
  const j = c['判断'];
  for (const [k, v] of Object.entries(j)) if (v === '決まらない') undecided.push(`ケース ${n} の「${k}」`);
  const e = c['期待する結果'];
  if (e['直すか'] === '決まらない') { undecided.push(`ケース ${n} の期待する結果の「直すか」`); return; }
  const show = (item) => `期待する結果を「直さない」にし、ユーザーに見せる一覧に「${item}」の行を足す`;
  const needsList = e['直すか'] !== '直さない' || !listed(n, '期待する結果');
  if (row['確かめ方'] === 'スクリプトで確かめる' && needsList) err(`${at}/期待する結果`, `ケース ${n} は確かめ方が「スクリプトで確かめる」なのに、直さない件として一覧にない`, show('期待する結果'));
  if (j['記号を導く値がある'] === 'いいえ' && needsList) err(`${at}/期待する結果`, `ケース ${n} は記号を導く値がないのに、直さない件として一覧にない`, show('期待する結果'));
  if (e['直すか'] === '直す' && e['後の文'] !== undefined) {
    // 期待する結果に合う判定は、比べる{<場所>; <比べ方>; <値>} の形を持つかだけで決まる。値の中の波かっこを終わりと取り違えないように、場所と比べ方の 2 つの区切りまでを見る
    const fit = /比べる\{[^;]*;[^;]*;/.test(e['後の文']) ? '値を比べる' : 'AI が読んで判定する';
    if (!['値を比べる', 'AI が読んで判定する'].includes(row['判定'])) undecided.push(`ケース ${n} の行の「判定」の値「${row['判定']}」`);
    else if (fit !== row['判定'] && !listed(n, '判定')) err('/ユーザーに見せる一覧', `ケース ${n} は、期待する結果に合う判定が「${fit}」で、行の「判定」の値「${row['判定']}」と違うのに、「判定」の行がない`, `「判定」と「期待する結果に対する判定が ${fit} と違う」の行を足す`);
    else if (fit === row['判定'] && listed(n, '判定')) err('/ユーザーに見せる一覧', `ケース ${n} は、期待する結果に合う判定が行の「判定」の値と同じなのに、「判定」の行がある`, '「判定」の行を消す');
  }
  const grounds = [...fix['期待の根拠'], ...fix['種別の表の根拠']].filter((g) => g['ケースの番号'] === n).length;
  if (e['直すか'] === '直す') {
    // 期待の根拠の文から写した <値> の形の記号が、値に置き換わらずに残っていると、判定者が比べる値を決められないので、< と > で囲んだ語句を探す
    const mark = (e['後の文'] ?? '').match(/<[^<>\s][^<>]*>/);
    if (e['後の文'] === undefined) err(`${at}/期待する結果/後の文`, `ケース ${n} は「直す」なのに、後の文がない`, '新しい期待する結果の文を足す');
    else if (mark) err(`${at}/期待する結果/後の文`, `<> で囲んだ語句を持つ(${mark[0]})`, '前提の状況と依頼の文と回答から導いた値に置き換える');
    if (grounds !== 1) err('/期待の根拠', `「直す」のケース ${n} の根拠が 1 件でない(${grounds} 件)`, '欄「期待の根拠」か欄「種別の表の根拠」のどちらかに、1 件だけ書く');
  } else {
    if (e['後の文'] !== undefined) err(`${at}/期待する結果/後の文`, `ケース ${n} は「直さない」なのに、後の文がある`, '欄「後の文」を消す');
    if (grounds > 0) err('/期待の根拠', `「直さない」のケース ${n} の根拠がある(${grounds} 件)`, 'そのケースの根拠の件を消す');
  }
  const files = c['追加するファイル'];
  const reasons = Array.isArray(run['実行の記録']) ? run['実行の記録'].filter((r) => r['中止した step'] !== 'なし').map((r) => r['中止の理由']) : [];
  if (j['追加する対象'] === 'はい' && reasons.length === 0) err(`${at}/判断/追加する対象`, `ケース ${n} は中止した実行の記録がないのに「はい」である`, '「いいえ」にする');
  if (j['追加する対象'] === 'いいえ') {
    if (files.length > 0) err(`${at}/追加するファイル`, `ケース ${n} は追加する対象でないのに、件がある`, '空の配列にする');
    if (j['中止の理由にパスがある'] !== '該当なし' || j['追加するパスの中身を作れる'] !== '該当なし') err(`${at}/判断`, `ケース ${n} は追加する対象でないのに、「中止の理由にパスがある」か「追加するパスの中身を作れる」が「該当なし」でない`, '2 つを「該当なし」にする');
  }
  if (j['中止の理由にパスがある'] === 'いいえ' && (files.length > 0 || !listed(n, '前提の状況'))) err(`${at}/追加するファイル`, `ケース ${n} は中止の理由にパスがないのに、追加する件があるか、一覧に「前提の状況」の行がない`, '空の配列にし、ユーザーに見せる一覧に「前提の状況」の行を足す');
  if (j['追加するパスの中身を作れる'] === 'いいえ' && !listed(n, '前提の状況')) err('/ユーザーに見せる一覧', `ケース ${n} は中身を作れないパスがあるのに、「前提の状況」の行がない`, '「前提の状況」の行を足す');
  files.forEach((f, i) => {
    const where = `${at}/追加するファイル/${i}`;
    if (!underReason(f['パス'], reasons)) err(`${where}/パス`, `パス ${f['パス']} が、実行の記録の中止の理由の文が書くパスか、その下のパスでない`, '中止の理由の文が書くパスにする');
    const [need, extra] = f['既にある'] === 'はい' ? [['元のファイル', '変える箇所'], ['中身']] : [['中身'], ['元のファイル', '変える箇所']];
    if (f['既にある'] === '決まらない') { undecided.push(`ケース ${n} の追加するファイルの ${i + 1} 件目の「既にある」`); return; }
    for (const k of need) if (f[k] === undefined) err(`${where}/${k}`, `「既にある」が「${f['既にある']}」なのに、欄がない`, `欄「${k}」を足す`);
    for (const k of extra) if (f[k] !== undefined) err(`${where}/${k}`, `「既にある」が「${f['既にある']}」なのに、欄がある`, `欄「${k}」を消す`);
  });
});
// 「決まらない」は直しても決まらず中止になるので、直せる外れより先に出す
if (undecided.length > 0) {
  stop(`直しの案に、決まらないものがある(${joinList(undecided)})。`, 'リファレンス「テスト計画書の修正の決まり」の基準で決まらない箇所の、判定の記録、テスト計画書、実行の記録の値を確かめて直してから、もう一度実行する。', { code: 5 });
}
finish();
