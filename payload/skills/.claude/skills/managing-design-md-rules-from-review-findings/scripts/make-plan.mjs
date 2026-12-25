#!/usr/bin/env node
// 目的: 仕分け結果と判断の結果から、書き戻しの案(規則の追加、規則の強化、機械へ移す、剪定)を作り、案の JSON と見るだけの HTML を書く。決定の記録に書いたあとの形を、一時ファイルで確かめる
// 引数: "<プロジェクトのフォルダ>" "<記録の置き場>" "<仕分け結果.json>" "<判断の結果.json>" "<結果のフォルダ>"
// 読むもの: 引数の 2 つの JSON、<プロジェクトのフォルダ>/DESIGN.md と DESIGN.mdの決定の記録.json(前の版の記録は、識別と行を補って読む)、<記録の置き場>/指摘の回の記録.json、assets/skill-output.css と assets/skill-output-theme.js
// 書くもの: <結果のフォルダ>/書き戻しの案.json と 書き戻しの案.html。標準出力に、案の件数、聞き取りの組(10 件ずつ)、機械へ移せない単位の JSON。形の確かめの一時ファイルは終わる前に消す
// 終了コード: 0 は書いた。1 は形の外れか、決定の記録の中身と合わない番号か、案の元になる規則が DESIGN.md にも決定の記録にない。2 は引数の誤りか、読めないファイル
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILL_DIR, StopError, guardRecordShape, guardShape, main, parseDesignMd, readRecord, readShaped, readText, sha256, writeJson, writeText } from './common.mjs';
import { addRecordIds } from './record-ids.mjs';
import { applyPlansToRecord } from './apply-writeback.mjs';

const WEIGHT_ORDER = { 直す: 2, できれば直す: 1 };
const KIND_ORDER = { 規則の追加: 0, 規則の強化: 1, 機械へ移す: 2, 剪定: 3 };

// 規則の写しから、中身から作る番号を外す。案の形は番号を持たず、番号の付け直しで承認が古くならないようにするため
function withoutIds(rule) {
  const { 識別: _id, ...rest } = rule;
  return { ...rest, 採らなかった決まり: rest.採らなかった決まり.map(({ 識別: _rid, 番号: _no, ...x }) => x) };
}

// 規則の文と例を 1 行にする(決定の記録の規則の塊は、1 項目 1 行のため)
const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim();
// HTML に書く文字列の、記号を文字参照にする(案の文を、タグとして読ませないため)
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 決定の記録の規則 1 件の形の写しを、決定の記録か DESIGN.md の規則の塊から作る
function baseRule(id, record, design, decisionSource) {
  const inRecord = record.規則.find((r) => r.見出し === id);
  if (inRecord) return withoutIds(structuredClone(inRecord));
  const b = design.rules.find((r) => r.見出し === id && !r.消した);
  if (!b) throw new StopError(1, `規則 ${id} が、決定の記録にも DESIGN.md にもない`, 'DESIGN.md を、指摘を出した版に戻すか、その単位を外す');
  const tokens = (b.項目.トークン ?? 'なし') === 'なし' ? [] : b.項目.トークン.split('、').map((t) => t.trim());
  const knownSource = b.出典 && record.出典.some((s) => s['文書の id'] === b.出典['文書の id']);
  return {
    頭の語: b.頭の語, 番号: b.番号, 見出し: b.見出し, 規則の文: b.規則の文,
    出典: knownSource ? { '文書の id': b.出典['文書の id'], ファイル: b.出典.ファイル, 行: null, 文: b.出典.文 } : { '文書の id': decisionSource, ファイル: null, 行: null, 文: `既にある DESIGN.md の規則 ${id}` },
    重さ: b.項目.重さ, 確かめる場所: b.項目.確かめる場所, ...(b.項目.決まりの対象 ? { 決まりの対象: b.項目.決まりの対象 } : {}),
    合格の例: b.項目.合格の例, 違反の例: b.項目.違反の例, トークン: tokens, 番号の由来: `既にある規則 ${id}`, 採らなかった決まり: [],
  };
}

export function buildPlans({ sorted, judged, record, design }) {
  const decisionSource = record.出典.find((s) => s.状態 === '決定の記録')?.['文書の id'];
  if (!decisionSource) throw new StopError(1, '決定の記録に、状態が「決定の記録」の出典がない', 'スキル generating-design-decision-record を流し直す');
  const counters = { ...record.規則の番号の最大 };
  for (const [k, v] of Object.entries(design.max)) counters[k] = Math.max(counters[k] ?? 0, v);
  const plans = [];
  const unmovable = [];
  const violation = (u) => oneLine(u.違反の例.引用 ?? u.規則の文);
  for (const u of sorted.単位) {
    const basis = { 回数: u.回数, 箇所数: u.箇所数, 回の識別: u.回の識別 };
    if (u.状態 === '書き戻す') {
      const j = judged.書き戻し.find((x) => x.単位 === u.単位);
      let rule;
      let kind;
      if (j.原因の規則の番号 !== 'なし') {
        rule = baseRule(j.原因の規則の番号, record, design, decisionSource);
        rule.規則の文 = oneLine(j.規則の文); rule.合格の例 = oneLine(j.合格の例); rule.違反の例 = violation(u); rule.トークン = j.トークン;
        if (WEIGHT_ORDER[u.重さ] > WEIGHT_ORDER[rule.重さ]) rule.重さ = u.重さ;
        rule.例文の出どころ = '実行者が書いた';
        kind = '規則の強化';
      } else {
        counters[j.頭の語] = (counters[j.頭の語] ?? 0) + 1;
        const number = counters[j.頭の語];
        rule = {
          頭の語: j.頭の語, 番号: number, 見出し: `${j.頭の語}-${String(number).padStart(2, '0')}`, 規則の文: oneLine(j.規則の文),
          出典: { '文書の id': decisionSource, ファイル: null, 行: null, 文: `繰り返した指摘(単位 ${u.単位}、別の回 ${u.回数} 回、${u.箇所数} 箇所)から書き戻した規則` },
          重さ: u.重さ, 確かめる場所: u.確かめる場所, 合格の例: oneLine(j.合格の例), 違反の例: violation(u), 例文の出どころ: '実行者が書いた',
          トークン: j.トークン, 番号の由来: '新規', 採らなかった決まり: [],
        };
        kind = '規則の追加';
      }
      plans.push({ 単位: u.単位, 種類: kind, 規則の番号: rule.見出し, 写し先: 'なし', 移す先: 'なし', 決定の記録に書く規則: rule, 消す規則: null, 根拠: basis });
    } else if (u.状態 === '機械へ移す') {
      const j = judged.写し先.find((x) => x.単位 === u.単位);
      if (j.写し先 === 'なし') { unmovable.push(u.単位); continue; }
      const rule = baseRule(u.既にある規則の番号, record, design, decisionSource);
      rule.規則の文 = oneLine(j.規則の文);
      if (rule.確かめる場所 === '画面') rule.確かめる場所 = 'コードと画面';
      const named = sorted.トークンの候補.filter((t) => rule.規則の文.includes(t));
      rule.トークン = [...new Set([...rule.トークン, ...named])];
      plans.push({ 単位: u.単位, 種類: '機械へ移す', 規則の番号: rule.見出し, 写し先: j.写し先, 移す先: 'lint', 決定の記録に書く規則: rule, 消す規則: null, 根拠: basis });
    } else if (u.状態 === '剪定する') {
      const last = u.書き戻しの記録の最新の件;
      const id = last.規則の番号 ?? u.既にある規則の番号;
      if (!design.rules.some((r) => r.見出し === id && !r.消した)) throw new StopError(1, `剪定する規則 ${id} が DESIGN.md にない`, 'DESIGN.md を確かめる');
      plans.push({ 単位: u.単位, 種類: '剪定', 規則の番号: id, 写し先: last.写し先, 移す先: last.移した先, 決定の記録に書く規則: null, 消す規則: id, 根拠: basis });
    }
  }
  // 種類の順、同じ種類は単位の名前の順に並べ、実行のたびに案の番号が同じになるようにする
  plans.sort((a, b) => KIND_ORDER[a.種類] - KIND_ORDER[b.種類] || (a.単位 < b.単位 ? -1 : 1));
  plans.forEach((p, i) => {
    p.識別 = `plan-${sha256(`${p.単位}|${p.種類}`).slice(0, 16)}`;
    p.番号 = `P${String(i + 1).padStart(3, '0')}`;
    p.内容のハッシュ = sha256(JSON.stringify({ 種類: p.種類, 規則: p.決定の記録に書く規則, 消す: p.消す規則 }));
  });
  return { plans, unmovable };
}

const summary = (p) => {
  const what = p.種類 === '剪定' ? `${p.消す規則} を消す` : p.決定の記録に書く規則.規則の文;
  return `${p.番号} ${p.種類} ${p.規則の番号}(単位 ${p.単位}、別の回 ${p.根拠.回数} 回): ${what}`;
};

function htmlOf(plans, unmovable, when) {
  const css = fs.readFileSync(path.join(SKILL_DIR, 'assets', 'skill-output.css'), 'utf8');
  const theme = fs.readFileSync(path.join(SKILL_DIR, 'assets', 'skill-output-theme.js'), 'utf8');
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
  const body = plans.map((p) => {
    const r = p.決定の記録に書く規則;
    const rows = p.種類 === '剪定'
      ? [row('消す規則', p.消す規則), row('写し先', p.写し先), row('移した先', p.移す先)]
      : [row('規則の文', r.規則の文), row('重さ', r.重さ), row('確かめる場所', r.確かめる場所), row('合格の例', r.合格の例), row('違反の例', r.違反の例), row('トークン', r.トークン.join('、') || 'なし'), ...(p.種類 === '機械へ移す' ? [row('写し先', p.写し先), row('移す先', p.移す先)] : [])];
    return `<section class="so-card"><h2>${esc(p.番号)} ${esc(p.種類)} ${esc(p.規則の番号)}</h2><p class="so-sub">単位 ${esc(p.単位)}。別の回 ${p.根拠.回数} 回、${p.根拠.箇所数} 箇所で出た。</p><table class="so-table"><tbody>${rows.join('')}</tbody></table></section>`;
  }).join('\n');
  const note = unmovable.length ? `<p class="so-sub">機械へ移せない単位: ${esc(unmovable.join('、'))}(規則の文が値を限る形にならない)。</p>` : '';
  return `<!doctype html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>書き戻しの案</title>\n<style>\n${css}\n</style>\n<script>\n${theme}\n</script>\n</head>\n<body>\n<main>\n<h1>書き戻しの案</h1>\n<p class="so-sub">最新の回の日時: ${esc(when)}。案は ${plans.length} 件。答えはチャットで伝える。</p>\n${note}\n${body || '<p>書き戻す案はありません。</p>'}\n</main>\n</body>\n</html>\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(() => {
    const args = process.argv.slice(2);
    if (args.length !== 5) throw new StopError(2, '引数が足りない', 'node make-plan.mjs "<プロジェクトのフォルダ>" "<記録の置き場>" "<仕分け結果.json>" "<判断の結果.json>" "<結果のフォルダ>" の形で実行する');
    const [projectDir, recordDir, sortedPath, judgedPath, outDir] = args.map((a) => path.resolve(a));
    const recordPath = path.join(projectDir, 'DESIGN.mdの決定の記録.json');
    const record = readRecord(recordPath);
    const design = parseDesignMd(readText(path.join(projectDir, 'DESIGN.md'), 'DESIGN.md'));
    const runs = readShaped('指摘の回の記録', path.join(recordDir, '指摘の回の記録.json'), '指摘の回の記録').回;
    const { plans, unmovable } = buildPlans({ sorted: readShaped('仕分け結果', sortedPath, '仕分け結果'), judged: readShaped('判断の結果', judgedPath, '判断の結果'), record, design });
    // 書いたあとの決定の記録が形に合うかを、先に確かめる
    guardRecordShape(addRecordIds(applyPlansToRecord(record, plans)));
    const when = runs.at(-1).日時;
    const planPath = path.join(outDir, '書き戻しの案.json');
    writeJson(planPath, { 作った日時: when, 案: plans });
    guardShape('書き戻しの案', planPath);
    writeText(path.join(outDir, '書き戻しの案.html'), htmlOf(plans, unmovable, when));
    const lines = plans.map(summary);
    const groups = [];
    for (let i = 0; i < lines.length; i += 10) groups.push(lines.slice(i, i + 10));
    console.log(JSON.stringify({ 案の件数: plans.length, 聞き取りの組: groups, 機械へ移せない単位: unmovable }));
  });
}
