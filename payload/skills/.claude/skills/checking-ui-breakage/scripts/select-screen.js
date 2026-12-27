#!/usr/bin/env node
// 目的: 崩れの指摘の一覧(SARIF 2.1.0)から、画面「直す崩れを選ぶ」の中身(HTML、CSS、画面のスクリプト)を作る。render-report.js(最初の点検のレポート)と recheck.js(調べ直しの結果の HTML)が読む
// 引数: なし(ほかのスクリプトが読む)
// 読むもの: 同じフォルダの selection-screen.js と parse-reply.js、<プロジェクトのフォルダ>/ui-check-results/直さないと決めた崩れの一覧.json(あるとき)
// 書くもの: なし
// 終了コード: なし(ほかのスクリプトが読む)
'use strict';
const fs = require('fs');
const path = require('path');
const { render } = require('./selection-screen.js');
const { breakListVersion, parseBreakReply, splitCandidates } = require('./parse-reply.js');

const SKIP_LIST = path.join('ui-check-results', '直さないと決めた崩れの一覧.json');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 直さないと決めた崩れの記録。記録がないか読めないときは 0 件とする(読めない記録は、直しのスキルが止めて知らせる)
function skippedOf(project, part) {
  try { return JSON.parse(fs.readFileSync(path.join(project, SKIP_LIST), 'utf8')).記録.filter((x) => x.部品の名前 === part); } catch { return []; }
}

// pictures は { 番号: 画像の data URI }。調べ直しは写真がないので、渡さない
function items(run, { skipped = [], pictures = {} } = {}) {
  const reasons = new Map(skipped.map((x) => [x.指紋, x.理由]));
  return run.results.map((r) => {
    const p = r.properties;
    const n = p.number;
    const options = p.decision_needed ? splitCandidates(p.候補).map((label, i) => ({ n: i + 1, label })) : [];
    const recommended = options.find((o) => String(p.勧め || '').startsWith(o.label))?.n ?? null;
    const where = (r.locations || []).map((l) => l.physicalLocation.artifactLocation.uri + ':' + l.physicalLocation.region.startLine).join('、') || p.要素;
    const rows = [['実際の表示', p.実際の表示], ['本来の表示', p.after_look], p.decision_needed ? ['勧めと理由', p.勧め] : ['直し方', p.直し方]].filter(([, v]) => v);
    const print = r.partialFingerprints['uiBreakage/v1'];
    return {
      number: n,
      title: p.呼び名 + ': ' + r.message.text,
      weight: p.重さ,
      where,
      picture: pictures[n] ? '<img alt="' + esc(p.呼び名 + 'の点検用のデータの画面写真') + '" src="' + pictures[n] + '">' : '',
      detail: rows.map(([k, v]) => '<p>' + esc(k) + ': ' + esc(v) + '</p>').join(''),
      options,
      recommended,
      needsValue: false,
      locked: reasons.has(print) ? '直さないと決めた(理由: ' + reasons.get(print) + ')' : '',
      manual: '',
    };
  });
}

// 一覧の版は、直すスキルと同じ breakListVersion で求める。fixCount は、番号が「直すところの件数 + 決めてほしいことの番号」になる一覧だけで渡し、調べ直しの一覧は null にする
function screenOf(listFile, { listPlace, project, fixCount, pictures }) {
  const bytes = fs.readFileSync(listFile);
  const run = JSON.parse(bytes.toString('utf8')).runs[0];
  const list = items(run, { skipped: skippedOf(project, run.properties.部品の名前), pictures });
  const screen = render({ items: list, listPlace, version: breakListVersion(bytes), kind: 'breaks', fixCount });
  return Object.assign(screen, { total: list.length, open: list.filter((x) => !x.locked).length });
}

// 調べ直しの結果の HTML。残った崩れを選ぶ画面だけを持つ 1 ファイルにする。見た目と明るさの切り替えは、レポートの雛形と同じものを使う
function pageOf(screen, heading) {
  const assets = path.join(__dirname, '..', 'assets');
  const css = fs.readFileSync(path.join(assets, 'report.css'), 'utf8');
  const theme = fs.readFileSync(path.join(assets, 'report.html'), 'utf8').match(/<script>\/\* skill-output-theme\.js ここから[\s\S]*?skill-output-theme\.js ここまで \*\/<\/script>/)[0];
  const none = screen.open === 0 ? '<p>直す対象に選べる崩れは 0 件です。</p>' : '';
  return '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(heading) + '</title><style>' + css + screen.css + '</style>' + theme + '</head><body><main><section class="view" id="select"><h2>' + esc(heading) + '</h2><p>残った崩れのうち直したいものにチェックを入れ、「チャットに貼る文をコピー」を押して、できた文を変えずにチャットに貼ってください。</p>' + none + screen.html + '</section></main><script>' + screen.js + '</script></body></html>\n';
}

// 調べ直しで新しく出た崩れを直す依頼の文。直すスキルと同じ部品で読み返して、同じ番号に読めることを確かめてから返す。番号が 0 件なら空の字にする
function fixRequestOf(listFile, listPlace, numbers) {
  if (numbers.length === 0) return '';
  const version = breakListVersion(fs.readFileSync(listFile));
  const text = listPlace + ' の崩れを直して。\n一覧の版: ' + version.slice(0, 12) + '\n' + numbers.join('、') + ' を直して。';
  const read = parseBreakReply(text, 0, version);
  if (read.stale || read.bad.length || [...read.fix].join() !== numbers.join()) throw new Error('直しの依頼の文を読み返すと、番号が変わる(' + numbers.join('、') + ')');
  return text;
}

module.exports = { fixRequestOf, items, pageOf, screenOf, skippedOf, splitCandidates };
