#!/usr/bin/env node
// 目的: AI が決める step が一時フォルダに書いた結果を、リファレンス「テスト計画書の修正の決まり」の章「結果の JSON の形」の形と、閉じた選択肢と、件数と、根拠の引用と、ほかの中間成果物との食い違いで確かめ、結果が中止に当たるときと外れたときに中止の 2 行を出す
// 引数: <2-8 か 3-1> "<一時フォルダのパス>"
// 読むもの: 2-8 は <一時フォルダのパス>/種別の表.json。3-1 は <一時フォルダのパス>/直しの案.json と、読んだ判定の記録.json、読んだテスト計画書.json、実行の記録の中止の理由.json、種別の表.json、根拠のファイル(テスト対象のスキルのフォルダの下)
// 書くもの: なし(外れた箇所を標準エラーに出す)。中止のときは、標準エラーの最後に「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は結果の形と中身が決まりのとおり。1 は中止(「ない」か「決まらない」を持つ、形か中身が外れた)。2 は引数の誤り
import fs from 'node:fs';
import path from 'node:path';
import { FILES, stop, usage, readJson, joinList } from './lib-plan.mjs';

const [step, tmp] = process.argv.slice(2);
if (!['2-8', '3-1'].includes(step) || !tmp) usage('引数の誤り。node scripts/check-result.mjs <2-8 か 3-1> "<一時フォルダのパス>" の形で実行してください。');

const errors = [];
const err = (m) => errors.push(m);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const read = (name) => {
  try { return readJson(tmp, name); } catch { stop(`${path.join(tmp, name)} を JSON として読めない。`, `リファレンス「テスト計画書の修正の決まり」の章「結果の JSON の形」の形で ${name} を書き直してから、step ${step} からもう一度実行する。`); }
  return null;
};
const finish = (todo) => {
  if (errors.length === 0) process.exit(0);
  for (const e of errors) console.error(e);
  stop(`step ${step} の結果が、章「結果の JSON の形」の形と合わない(${errors.length} 件)。`, todo);
};

if (step === '2-8') {
  const r = read(FILES.kinds);
  const has = r?.['種別の表の有無'];
  if (!['ある', 'ない', '決まらない'].includes(has)) err(`欄「種別の表の有無」が「ある」「ない」「決まらない」のどれでもない(${has})。`);
  if (has === 'ない' || has === '決まらない') {
    stop('規約集 skill-template-rule の規則「テストケースは種別を 1 つ持つ」が読み込まれていない。', 'テスト計画書が output/<スキルの名前>/tests フォルダか skills/tests フォルダの下にあるか、規約集の `paths` がテスト計画書の場所に当たるかを確かめてから、もう一度実行する。');
  }
  const rows = r?.['種別の表'];
  if (!Array.isArray(rows) || rows.length === 0) err('欄「種別の表」が、1 件以上の配列でない。');
  else rows.forEach((x, i) => { if (!isText(x?.['性質']) || !isText(x?.['スキルでの期待'])) err(`欄「種別の表」の ${i + 1} 件目が、欄「性質」と欄「スキルでの期待」の文を持たない。`); });
  finish('標準エラーの行が指す欄を直して 種別の表.json を書き直してから、step 2-8 からもう一度実行する。');
}

// ---- 3-1 直しの案 ----
const fix = read(FILES.fix);
const record = read(FILES.record);
const plan = read(FILES.plan);
const runs = read(FILES.runs);
const kinds = read(FILES.kinds);
const numbers = record['直すケースの番号'];
const YES_NO = ['はい', 'いいえ', '決まらない'];
const JUDGES = {
  記号を導く値がある: [...YES_NO, '該当なし'],
  判定が同じ: [...YES_NO, '該当なし'],
  追加する対象: YES_NO,
  中止の理由にパスがある: [...YES_NO, '該当なし'],
  追加するパスの中身を作れる: [...YES_NO, '該当なし'],
};
const ITEMS = ['期待する結果', '前提の状況', '判定'];
const undecided = [];
const list = Array.isArray(fix?.['ユーザーに見せる一覧']) ? fix['ユーザーに見せる一覧'] : (err('欄「ユーザーに見せる一覧」が配列でない。'), []);
list.forEach((x, i) => {
  if (!numbers.includes(String(x?.['ケースの番号']))) err(`ユーザーに見せる一覧の ${i + 1} 件目のケースの番号 ${x?.['ケースの番号']} が、直すケースの番号にない。`);
  if (!ITEMS.includes(x?.['直せない項目'])) err(`ユーザーに見せる一覧の ${i + 1} 件目の直せない項目が、${ITEMS.join('、')} のどれでもない(${x?.['直せない項目']})。`);
  if (!isText(x?.['理由'])) err(`ユーザーに見せる一覧の ${i + 1} 件目が、理由の文を持たない。`);
});
const listed = (n, item) => list.some((x) => String(x?.['ケースの番号']) === n && x?.['直せない項目'] === item);

// 中止の理由の文の中のパスの語(`/` を含むか拡張子を持つ語)。先頭のホームを表す記号と、前の部分を外した形も、同じパスとして扱う
const pathWords = (reason) => reason.split(/[\s「」『』()()、。,:]+/).filter((w) => w.includes('/') || /\.[A-Za-z0-9]+$/.test(w));
const pathForms = (w) => {
  const t = (w.startsWith('~') ? w.slice(1) : w).replace(/^\/+/, '').replace(/\/+$/, '');
  const parts = t.split('/');
  return parts.map((_, k) => parts.slice(k).join('/')).filter((x) => x !== '');
};
const underReason = (p, reasons) => {
  const q = p.replace(/\/+$/, '');
  return reasons.some((r) => pathWords(r).some((w) => pathForms(w).some((f) => q === f || q.startsWith(`${f}/`))));
};

const caseList = Array.isArray(fix?.['ケース']) ? fix['ケース'] : (err('欄「ケース」が配列でない。'), []);
for (const n of numbers) {
  const found = caseList.filter((c) => String(c?.['ケースの番号']) === n);
  if (found.length !== 1) err(`直すケース ${n} が、欄「ケース」に 1 件ずつない(${found.length} 件)。`);
}
for (const c of caseList) {
  const n = String(c?.['ケースの番号']);
  if (!numbers.includes(n)) { err(`欄「ケース」のケースの番号 ${n} が、直すケースの番号にない。`); continue; }
  const row = plan['直すケース'].find((r) => r['番号'] === n);
  const run = runs['ケース'].find((r) => r['ケースの番号'] === n);
  const j = c['判断'] ?? {};
  for (const [k, allowed] of Object.entries(JUDGES)) {
    if (!allowed.includes(j[k])) err(`ケース ${n} の判断「${k}」が、${allowed.join('、')} のどれでもない(${j[k]})。`);
    if (j[k] === '決まらない') undecided.push(`ケース ${n} の「${k}」`);
  }
  const e = c['期待する結果'] ?? {};
  if (!['直す', '直さない'].includes(e['直すか'])) err(`ケース ${n} の期待する結果の欄「直すか」が「直す」か「直さない」でない。`);
  const script = row['確かめ方'] === 'スクリプトで確かめる';
  if (script && (e['直すか'] !== '直さない' || !listed(n, '期待する結果'))) err(`ケース ${n} は確かめ方が「スクリプトで確かめる」なので、期待する結果を「直さない」にし、ユーザーに見せる一覧に「期待する結果」の行を持つ。`);
  if (j['記号を導く値がある'] === 'いいえ' && (e['直すか'] !== '直さない' || !listed(n, '期待する結果'))) err(`ケース ${n} は記号を導く値がないので、期待する結果を「直さない」にし、ユーザーに見せる一覧に「期待する結果」の行を持つ。`);
  if (j['判定が同じ'] === 'いいえ' && !listed(n, '判定')) err(`ケース ${n} は判定が章の選ぶ判定と違うので、ユーザーに見せる一覧に「判定」の行を持つ。`);
  if (e['直すか'] === '直す') {
    if (!isText(e['後の文'])) err(`ケース ${n} の期待する結果の後の文がない。`);
    else if (/<[^<>\s][^<>]*>/.test(e['後の文'])) err(`ケース ${n} の期待する結果の後の文が、<> で囲んだ語句を持つ(${e['後の文'].match(/<[^<>\s][^<>]*>/)[0]})。`);
    const g = e['根拠'] ?? {};
    if (!isText(g['引用'])) err(`ケース ${n} の期待する結果の根拠が、引用を持たない。`);
    else if (g['ファイル'] === '種別の表') {
      if (!(kinds['種別の表'] ?? []).some((k) => String(k['スキルでの期待']).includes(g['引用'].trim()))) err(`ケース ${n} の根拠の引用が、種別の表の「スキルでの期待」にない。`);
    } else {
      const base = record['テスト対象のスキルのフォルダの絶対パス'];
      const full = path.resolve(base, String(g['ファイル'] ?? ''));
      let at = '';
      try { at = fs.readFileSync(full, 'utf8').split('\n')[Number(g['行']) - 1] ?? ''; } catch { at = null; }
      if (at === null || !full.startsWith(path.resolve(base))) err(`ケース ${n} の根拠のファイル ${g['ファイル']} を、テスト対象のスキルのフォルダの下で読めない。`);
      else if (!at.includes(g['引用'].trim())) err(`ケース ${n} の根拠の引用が、${g['ファイル']} の ${g['行']} 行目にない。`);
    }
  }
  const files = Array.isArray(c['追加するファイル']) ? c['追加するファイル'] : (err(`ケース ${n} の欄「追加するファイル」が配列でない。`), []);
  const reasons = Array.isArray(run['実行の記録']) ? run['実行の記録'].filter((r) => r['中止した step'] !== 'なし').map((r) => r['中止の理由']) : [];
  if (j['追加する対象'] === 'はい' && reasons.length === 0) err(`ケース ${n} は中止した実行の記録がないので、追加する対象を「いいえ」にする。`);
  if (j['追加する対象'] === 'いいえ') {
    if (files.length > 0) err(`ケース ${n} は追加する対象でないので、追加するファイルを持たない。`);
    if (j['中止の理由にパスがある'] !== '該当なし' || j['追加するパスの中身を作れる'] !== '該当なし') err(`ケース ${n} は追加する対象でないので、判断「中止の理由にパスがある」と「追加するパスの中身を作れる」を「該当なし」にする。`);
  }
  if (j['中止の理由にパスがある'] === 'いいえ' && (files.length > 0 || !listed(n, '前提の状況'))) err(`ケース ${n} は中止の理由にパスがないので、追加するファイルを持たず、ユーザーに見せる一覧に「前提の状況」の行を持つ。`);
  if (j['追加するパスの中身を作れる'] === 'いいえ' && !listed(n, '前提の状況')) err(`ケース ${n} は中身を作れないパスがあるので、ユーザーに見せる一覧に「前提の状況」の行を持つ。`);
  files.forEach((f, i) => {
    const where = `ケース ${n} の追加するファイルの ${i + 1} 件目`;
    if (!isText(f?.['パス'])) { err(`${where}が、パスを持たない。`); return; }
    if (!underReason(f['パス'], reasons)) err(`${where}のパス ${f['パス']} が、実行の記録の中止の理由の文が書くパスか、その下のパスでない。`);
    if (f['既にある'] === '決まらない') undecided.push(`${where}の「既にある」`);
    else if (f['既にある'] === 'はい') {
      if (!isText(f['元のファイル']) || !f['元のファイル'].startsWith('~')) err(`${where}の元のファイルが、~ から始まるパスでない。`);
      if (!Array.isArray(f['変える箇所']) || f['変える箇所'].some((x) => typeof x?.['変える前の文'] !== 'string' || typeof x?.['変えた後の文'] !== 'string')) err(`${where}の変える箇所が、変える前の文と変えた後の文の組の配列でない。`);
    } else if (f['既にある'] === 'いいえ') {
      if (typeof f['中身'] !== 'string') err(`${where}が、中身の文を持たない。`);
    } else err(`${where}の既にあるが、はい、いいえ、決まらないのどれでもない(${f['既にある']})。`);
  });
}
if (undecided.length > 0 && errors.length === 0) {
  stop(`直しの案に、「決まらない」の判断がある(${joinList(undecided)})。`, 'リファレンス「テスト計画書の修正の決まり」の基準で決まらない箇所の、判定の記録、テスト計画書、実行の記録の値を確かめて直してから、もう一度実行する。');
}
finish('標準エラーの行が指す欄を直して 直しの案.json を書き直してから、step 3-1 からもう一度実行する。');
