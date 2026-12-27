#!/usr/bin/env node
// 目的: レポートの中身の JSON と写真の一覧の JSON を、雛形(assets/ の mustache の雛形)に入れ、左に目次、右に目次で選んだ 1 つの画面を出し、画面写真を埋め込んだ 1 ファイルで完結する HTML の崩れのレポートを書く。スクリプトは、HTML の文字列を組み立てず、値(文字列、数、真偽、配列)の組を作って雛形に渡す。
// 引数: <レポートの中身の JSON のパス> <写真の一覧の JSON のパス> <書き出す HTML のパス> [<崩れの指摘の一覧のパス> <貼る文に書く一覧の場所>]。一覧を渡すと、最初の画面が「直す崩れを選ぶ」になる
// 読むもの: report.json、photos.json、写真のファイル、assets/ の雛形、崩れの指摘の一覧と、実行したフォルダの ui-check-results/直さないと決めた崩れの一覧.json(一覧を渡したとき)
// 書くもの: <書き出す HTML のパス>(崩れのレポート)
// 終了コード: 0 は正常、2 は呼び出しの誤り
// 使い方: node render-report.js <レポートの中身の JSON のパス> <写真の一覧の JSON のパス> <書き出す HTML のパス>
// 入力: レポートの中身の任意の欄 adjusted(合わせた所の文字列の配列)が空でないときだけ、まとめの「点検した画面」に「合わせた所」を 1 行ずつ出す。fixes の where は [{ file, line, text }] の配列とし、HTML には「file:line(text)」を読点で並べて出す(text が空のときは「file:line」)。
// 終了コード: 0 は正常(標準出力に「書いた:」で始まる 1 行)、2 は呼び出しの誤り(引数の数の誤りと、JSON か画面写真か雛形を読めないか形が違うか HTML を書けないこと。標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');
const path = require('path');
const { tool } = require('./tool.js');
const { screenOf } = require('./select-screen.js');

const TEMPLATE = path.join(__dirname, '..', 'assets');
const WEIGHT = { '使う人が困る': 'w1', '読みにくい': 'w2', '気になる': 'w3' };
const RESULT = { '直す': 'r-fix', '決める': 'r-decide', '問題なし': 'r-ok', '対象外': 'r-out', '別の観点に記載': 'r-out', '一部だけ点検': 'r-out' };
const USAGE = '使い方: node render-report.js <レポートの中身の JSON のパス> <写真の一覧の JSON のパス> <書き出す HTML のパス> [<崩れの指摘の一覧のパス> <貼る文に書く一覧の場所>]\n';

// 値の中の文字を、HTML のタグとして読ませないため。
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const screenName = d => (typeof d.name === 'string' && d.name.trim() !== '' ? d.name : d.target);
const str = v => typeof v === 'string' && v.trim() !== '';
function need(ok, msg) { if (!ok) throw new Error(msg); }

// assets/ の下の雛形の 4 つのファイルを読む。どのファイルも末尾に改行を 1 つ持つ。html はその改行を残し、
// refs と css と js は、本体の 1 行に埋めるので末尾の改行を外す。
const PARTS = { html: 'report.html', refs: 'refs.html', css: 'report.css', js: 'report-page.js' };
function loadTemplate(dir) {
  const out = {};
  for (const [k, f] of Object.entries(PARTS)) {
    const p = path.join(dir || TEMPLATE, f);
    need(fs.existsSync(p), '雛形に ' + k + ' のファイル ' + f + ' がない');
    const s = fs.readFileSync(p, 'utf8');
    // html 以外の雛形の部品は、末尾の改行を除いて埋め込むため。
    out[k] = k === 'html' ? s : s.replace(/\n$/, '');
  }
  return out;
}

function check(d, p) {
  need(d && str(d.target) && str(d.conclusion) && d.counts && Array.isArray(d.viewpoints) && Array.isArray(d.fixes) && Array.isArray(d.decisions) && Array.isArray(d.conditions), 'target、conclusion、counts、viewpoints、fixes、decisions、conditions のどれかがない');
  need(d.viewpoints.length === 12, 'viewpoints が 12 の観点を持たない');
  need(Boolean(p && p.overview && str(p.overview.sample) && str(p.overview.worst) && p.fixes), '写真の一覧が、まとめの 1 組か fixes を持たない');
  d.fixes.forEach(f => {
    const s0 = p.fixes[f.no];
    need(['title', 'expected', 'actual', 'fix'].every(k => str(f[k])) && whereOk(f.where) && (str(f.frameLabel) || noFrame(f, s0)) && Object.hasOwn(WEIGHT, f.weight), '直すところ ' + f.no + ' の文の欄が空か、重さが違う');
    const s = p.fixes[f.no];
    need(Boolean(s && ['sample', 'worst'].every(k => s[k] && str(s[k].full) && str(s[k].crop))), '直すところ ' + f.no + ' の写真が、ふだんのデータと点検用のデータの 1 組を持たない');
  });
  d.decisions.forEach(f => need(['title', 'expected', 'actual', 'candidates', 'recommend'].every(k => str(f[k])), '決めてほしいこと ' + f.no + ' の文の欄が空'));
}

const whereOk = w => Array.isArray(w) && w.length > 0 && w.every(x => x && str(x.file) && Number.isInteger(x.line) && x.line >= 1 && typeof x.text === 'string');
const whereText = w => w.map(x => x.file + ':' + x.line + (x.text !== '' ? '(' + x.text + ')' : '')).join('、');

// 赤い枠が 0 のとき(下書きの photo.frames が空か、描けなかったとき)は、frameLabel を持たなくてよい。
const noFrame = (f, s) => !(f.photo && Array.isArray(f.photo.frames) && f.photo.frames.length > 0) || (s && s.frames === 0);
const frameText = (f, s) => !(f.photo && Array.isArray(f.photo.frames) && f.photo.frames.length > 0) ? '赤い枠なし(画面の全体)' : s && s.frames === 0 ? '赤い枠なし(隠れて写らない所)' : f.frameLabel;
const resultText = r => (r.kind === '問題なし' || r.kind === '一部だけ点検' || (r.kind === '対象外' && r.n === 0) ? r.kind : r.kind + ' ' + r.n);
// まとめの「この点検でしたこと」の文。作れなかった状態(data.unmade)と、1,000 件の状態の上限(data.limit)があるときだけ、その文を追加する。
function didText(d, n) {
  const data = d.data || {};
  const made = Array.isArray(data.made) ? data.made : ['0 件', '1 件', '1,000 件'];
  const sets = made.join('、') + (data.stopRows ? (made.length ? 'と、' : '') + '値がない行 ' + data.stopRows + ' 行の処理が止まる値' : '');
  let t = 'ふだんのデータは、画面がふだん読むデータです。点検用のデータは、観点ごとに決まった値を入れた ' + data.worstRows + ' 行のデータです。' + (sets ? 'このほかに、' + sets + 'の組を入れ、' : '') + n + ' つの条件で、画面の要素ごとの位置と大きさを測りました。';
  if (Array.isArray(data.unmade) && data.unmade.length) t += data.unmade.join('と ') + 'の状態は、作れないので測っていません(理由は、その観点の答えに書きました)。';
  if (data.limit) t += data.limit.state + 'の組は、画面が' + data.limit.reason + 'ため、画面に出た行を測りました。';
  return t;
}
const valueList = (vs, layout) => {
  if (layout) return 'なし(値によらない)';
  if (!vs.length) return 'なし';
  const own = vs.filter(v => !v.sameRow), row = vs.filter(v => v.sameRow), fmt = l => l.map(v => v.label + '(' + v.item + ')').join('、');
  return [own.length ? fmt(own) : '', row.length ? '同じ行に入れた値: ' + fmt(row) : ''].filter(Boolean).join('。');
};
// 文の中の「直すところ N」を、押せる参照の部品にする。部品は { text, isRef, n }。
const refParts = s => {
  const out = [];
  let at = 0;
  // 直すところと決めてほしいことの番号を、参照の部分として切り出すため。
  for (const m of String(s == null ? '' : s).matchAll(/(直すところ|決めてほしいこと) (\d+)/g)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index), isRef: false, n: '' });
    // 直すところは参照、決めてほしいことは参照でない部分として番号を持たせるため。
    out.push({ text: m[0], isRef: m[1] === '直すところ', n: m[2] });
    at = m.index + m[0].length;
  }
  if (at < String(s == null ? '' : s).length) out.push({ text: s.slice(at), isRef: false, n: '' });
  return out;
};

// 雛形に渡す値の組を作る。値は文字列、数、真偽、配列だけで、HTML は持たない。
function view(d, p, read, tpl, screen) {
  const img = f => 'data:image/png;base64,' + read(f).toString('base64');
  const vpId = new Map(d.viewpoints.map((v, i) => [v.id, 'vp' + (i + 1)]));
  const fixCard = f => {
    const ph = p.fixes[f.no];
    return {
      no: f.no, weight: f.weight, weightClass: WEIGHT[f.weight], title: f.title, expected: refParts(f.expected), actual: refParts(f.actual),
      valueText: valueList(f.values, f.viewpoint === '画面の条件'), conditionLabel: f.photo.conditionLabel,
      sampleAlt: '直すところ ' + f.no + ' のふだんのデータの画面写真', sampleCrop: img(ph.sample.crop), sampleFull: img(ph.sample.full),
      worstTag: f.photo.stateLabel || '点検用のデータ', worstAlt: '直すところ ' + f.no + ' の点検用のデータの画面写真', worstCrop: img(ph.worst.crop), worstFull: img(ph.worst.full),
      frameText: frameText(f, ph), fix: refParts(f.fix), whereText: whereText(f.where),
    };
  };
  const decisionCard = f => ({ no: f.no, title: f.title, expected: refParts(f.expected), actual: refParts(f.actual), valueText: valueList(f.values, false), conditionsText: f.conditions.join('、'), candidates: refParts(f.candidates), recommend: refParts(f.recommend) });
  // 合わせた所(adjust.js --summary が書く文字列の配列)は、空でない配列のときだけ出す。
  const adjusted = Array.isArray(d.adjusted) ? d.adjusted.filter(x => typeof x === 'string') : [];
  // まとめの一覧で、困り方の重いものを先に出し、同じ重さは番号の順にするため。
  const sorted = [...d.fixes].sort((a, b) => Object.keys(WEIGHT).indexOf(a.weight) - Object.keys(WEIGHT).indexOf(b.weight) || a.no - b.no);
  const viewpoints = d.viewpoints.map(v => {
    const fx = d.fixes.filter(f => f.viewpoint === v.id), dc = d.decisions.filter(f => f.viewpoint === v.id);
    const items = v.id === '画面の条件' ? [] : v.values.map(x => x.label + '(' + x.item + ')').concat(v.rejected.map(x => x.label + '(' + x.item + ')、' + x.reason));
    return {
      viewId: vpId.get(v.id), label: v.label, question: v.question, answerText: v.answer, answer: refParts(v.answer), resultClass: RESULT[v.result.kind], resultText: resultText(v.result),
      valuesNoneLayout: v.id === '画面の条件', valuesList: v.id !== '画面の条件' && items.length > 0, valuesNone: v.id !== '画面の条件' && items.length === 0, valueItems: items,
      hasPager: fx.length >= 2, pagerCount: fx.length, pagerNos: fx.map(f => f.no).join('、'), pagerButtons: fx.map((f, i) => ({ no: f.no, index: i + 1 })),
      fixCards: fx.map(fixCard), decisionCards: dc.map(decisionCard),
    };
  });
  return {
    style: screen ? tpl.css + screen.css : tpl.css, script: screen ? tpl.js + '\n' + screen.js : tpl.js, screenName: screenName(d), conclusion: d.conclusion,
    selectable: Boolean(screen), selectHtml: screen ? screen.html : '', noneOpen: Boolean(screen) && screen.open === 0,
    showTarget: d.target !== screenName(d), targetLabel: d.targetLabel || '場所', target: d.target, scope: d.scope, conditionLabels: d.conditions.map(c => c.label).join('、'),
    hasFixes: sorted.length > 0,
    sortedFixes: sorted.map(f => ({ no: f.no, weight: f.weight, weightClass: WEIGHT[f.weight], title: f.title, conditionsText: f.conditions.join('、'), viewpointLabel: f.viewpointLabel })),
    viewpoints, didText: didText(d, d.conditions.length),
    // ふだんの状態からある見た目(下書きの baseline)は、空でないときだけ、直すところの一覧の次に別の節で出す。
    hasBaseline: Array.isArray(d.baseline) && d.baseline.length > 0,
    baseline: (Array.isArray(d.baseline) ? d.baseline : []).map(b => ({ kind: b.kind, where: (b.texts && b.texts.length ? b.texts.map(t => '「' + t + '」').join('、') + '(' + b.place + ')' : b.place), conditionsText: b.conditions.join('、') })),
    overviewSample: img(p.overview.sample), overviewWorst: img(p.overview.worst),
    conditions: d.conditions.map(c => ({ label: c.label, fixCount: c.fixes })),
    hasAdjusted: adjusted.length > 0, adjusted,
  };
}

function render(d, p, read, template, list) {
  check(d, p);
  const tpl = template || loadTemplate();
  // 選ぶ画面の小さな絵は、直すところの点検用のデータの切り出しの写真にする。番号は、一覧の直すところの番号と同じ
  const screen = list ? screenOf(list.file, { listPlace: list.place, project: list.project || process.cwd(), fixCount: d.fixes.length, pictures: Object.fromEntries(d.fixes.map((f) => [f.no, 'data:image/png;base64,' + read(p.fixes[f.no].worst.crop).toString('base64')])) }) : null;
  return tool('mustache').render(tpl.html, view(d, p, read, tpl, screen), { refs: tpl.refs }, { escape: esc });
}

function main(argv) {
  if (argv.length !== 3 && argv.length !== 5) { process.stderr.write(USAGE); return 2; }
  try {
    const d = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    const p = JSON.parse(fs.readFileSync(argv[1], 'utf8'));
    fs.writeFileSync(argv[2], render(d, p, f => fs.readFileSync(f), null, argv.length === 5 ? { file: argv[3], place: argv[4] } : null));
    process.stdout.write('書いた: ' + argv[2] + '(直すところ ' + d.counts.fixes + ' 件、決めてほしいこと ' + d.counts.decisions + ' 件、問題がなかった値 ' + d.counts.okValues + ' 件)\n');
    return 0;
  } catch (e) { process.stderr.write('失敗: ' + e.message + '\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { check, render, view, loadTemplate, refParts, whereText, TEMPLATE };
