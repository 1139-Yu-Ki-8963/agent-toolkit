#!/usr/bin/env node
// ユーザーに見せる文面(質問、確認、宣言、中止の表示、完了の報告、崩れの一覧)を、一時フォルダの JSON から作る。値は、スクリプトが埋める。実行者は、標準出力の文を、そのままチャットに出す。
// 使い方: node texts-for-user.js <種類> --tmp <一時フォルダ> [--cwd <作業フォルダ(既定は今のフォルダ)>] [種類ごとの引数]
//   tools-question      step 1-4 の質問の文。--missing <不足しているツールの名前の一覧(読点かカンマ区切り)> --tools-dir <ツールのフォルダ>。
//   target-question     step 2-5 の質問の文(確かめる部品のファイルか、画面のフォルダのパス)。
//   place-question      step 2-10 の、置き場を聞く文(書く先のパスとレポートの置き場のうち、依頼の文にないものだけ)。質問が要らないときは標準出力を空にする。<一時フォルダ>/place-question.json に { needed, items: [{ key, words }] } を書く。
//   place-answer        答えの語(候補の語)か自分で入れたパスを、パスに直し、<一時フォルダ>/confirmed-input.json を書く。--answer <答え> を、質問した項目の数だけ付ける(2 項目なら「書く先のパス=<答え>」と「レポートの置き場=<答え>」)。質問が要らなかったときは --answer なし。
//   declare             作業の開始の宣言(step 2-10 の最後)。
//   overwrite-files     step 4-6 の、書き換える既存のファイルの一覧と質問の文(compare.json の比べた結果が「違う」のファイル)。
//   db-confirm          step 3-15 の、テスト用の DB に入れる行の表示と質問の文(<一時フォルダ>/db-plan.json)。
//   report-overwrite    step 7-8 の質問の文。
//   summary-list        step 7-10 の崩れの一覧。--render-line <render-report.js の「書いた:」の行> か --counts <直すところ>,<決めてほしいこと>,<問題がなかった値>。
//   done                step 7-10 のユーザーへの完了の報告。DB の道ですべての流れのときは、アダプタ、調べて合わせた記録、合わせ方の行を、レポートの置き場にあるか、一時フォルダに step 7-14 が写す元があるものだけ足す。
//   stop                中止の表示。--step <番号> と、--reason <文> --next <文> --artifacts <パスの一覧か なし>、または --preset <tools-declined | overwrite-declined | db-declined | report-declined>(--missing は tools-declined だけ)、または --from-file(<一時フォルダ>/stop.json の reason、next、artifacts)。
//   record-compare      書く中身と書く先を比べ、結果(なし、同じ、違う)を compare.json に足す。--output <最終出力の名前> --path <書く先のパス> --write <書く中身のファイル> [--change <変える箇所>]。
// 入力(一時フォルダ): confirmed-request.json(read-request.js)、target.json(read-target.js)、confirmed-input.json(place-answer)、compare.json({ "<最終出力の名前>": [{ path, writePath, result, change }] }。make-switch.js と record-compare が書く)、db-plan.json({ tables, rowCount, env, files: [{ path, result, change }], seqTables。make-db-tests.js が書く)。
// 終了コード: 0 は正常、2 は呼び出しの誤りか入力を読めない(標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');
const path = require('path');

const SK = path.resolve(__dirname, '..');
const W_DATA = 'ふだんのデータのファイルと同じフォルダ';
const W_COMP = '確かめる部品のファイルと同じフォルダ';
const FULL = 'すべての流れ';
const DATA_ONLY = '点検用のデータと切り替えだけ';

function fail(msg) { const e = new Error(msg); e.fail = true; throw e; }
function readJson(p, what) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { return fail(what + ' を読めない(' + e.message.split('\n')[0] + ')'); }
}
const none = v => v === undefined || v === null || v === 'ない' || v === 'なし' || v === '';
const list = a => (a.length ? a.join('、') : 'なし');
const posix = p => p.split(path.sep).join('/');
const norm = p => posix(path.normalize(p)).replace(/^\.\//, '');
const rel = (cwd, p) => norm(path.isAbsolute(p) ? path.relative(cwd, p) || '.' : p);
const joinDisp = (dir, name) => dir.replace(/\/+$/, '') + '/' + name;

function parseArgs(argv) {
  const a = { kind: argv[0], answers: [] };
  const withValue = ['--tmp', '--cwd', '--answer', '--missing', '--tools-dir', '--step', '--reason', '--next', '--artifacts', '--preset', '--output', '--path', '--write', '--change', '--render-line', '--counts'];
  for (let i = 1; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--from-file') { a.fromFile = true; continue; }
    if (!withValue.includes(k) || argv[i + 1] === undefined) fail('使い方: 知らない引数か、値がない引数: ' + k);
    const v = argv[++i];
    if (k === '--answer') a.answers.push(v); else a[k.slice(2).replace(/-([a-z])/g, (m, c) => c.toUpperCase())] = v;
  }
  if (!a.tmp) fail('使い方: --tmp <一時フォルダ> がない');
  a.cwd = a.cwd || process.cwd();
  return a;
}

// ---- 入力 ----
function loadCtx(a, need) {
  const ctx = { tmp: a.tmp, cwd: a.cwd };
  const has = f => fs.existsSync(path.join(a.tmp, f));
  if (need.includes('request')) ctx.req = readJson(path.join(a.tmp, 'confirmed-request.json'), 'confirmed-request.json');
  if (need.includes('target')) ctx.target = readJson(path.join(a.tmp, 'target.json'), 'target.json');
  if (need.includes('input')) ctx.input = readJson(path.join(a.tmp, 'confirmed-input.json'), 'confirmed-input.json');
  ctx.compare = has('compare.json') ? readJson(path.join(a.tmp, 'compare.json'), 'compare.json') : {};
  return ctx;
}

// ---- 置き場 ----
function targetDir(ctx) {
  const t = ctx.req.target;
  let isDir;
  try { isDir = fs.statSync(path.resolve(ctx.cwd, t)).isDirectory(); } catch (e) { isDir = !/\.[A-Za-z0-9]+$/.test(t); }
  return norm(isDir ? t : path.posix.dirname(posix(t)));
}
function wordsToDirs(ctx) {
  const df = ctx.target.dataFile;
  return {
    [W_DATA]: df && !none(df) ? norm(path.posix.dirname(posix(df))) : targetDir(ctx),
    [W_COMP]: targetDir(ctx),
  };
}
// 置き場の項目ごとに、依頼の文にあるか、スクリプトが決めるか、質問するかを決める。
function placeItems(ctx) {
  const { req, target } = ctx;
  const range = req.range === DATA_ONLY ? DATA_ONLY : FULL;
  const route = target.route;
  const out = {};
  // 書く先のパス
  if (route === 'API') out.dest = { how: 'decided', value: 'なし' };
  else if (route === 'DB') out.dest = { how: 'decided', value: joinDisp(target.kitDir && !none(target.kitDir) ? norm(target.kitDir) : '.', '.e2e/worst-case').replace(/^\.\//, '') };
  else if (target.dataFile && !none(target.dataFile) && /\.json$/i.test(target.dataFile)) out.dest = { how: 'decided', value: norm(path.posix.dirname(posix(target.dataFile))) };
  else if (!none(req.writeTo)) out.dest = { how: 'request', value: req.writeTo };
  else out.dest = { how: 'ask' };
  // レポートの置き場
  if (range === DATA_ONLY) out.report = { how: 'decided', value: 'なし' };
  else if (!none(req.reportTo)) out.report = { how: 'request', value: req.reportTo };
  else out.report = { how: 'ask' };
  return out;
}
const DEST_Q = {
  head: '点検用のデータを書くフォルダを教えてください。',
  c1: '候補 1(推奨): ' + W_DATA + '。理由: ふだんのデータと並べて置くと、切り替えからふだんのデータと同じ形で読み込めるため。',
  c2: '候補 2: ' + W_COMP + '。',
};
const REPORT_Q = {
  head: '崩れのレポートを書くフォルダを教えてください。',
  c1: '候補 1(推奨): ' + W_DATA + '。理由: 点検用のデータと同じ場所にまとまり、レポートを探しやすいため。',
  c2: '候補 2: ' + W_COMP + '。',
};
function placeQuestion(ctx) {
  const items = placeItems(ctx), dirs = wordsToDirs(ctx);
  const same = dirs[W_DATA] === dirs[W_COMP];
  const lines = [], asked = [];
  for (const [key, q, jp] of [['dest', DEST_Q, '書く先のパス'], ['report', REPORT_Q, 'レポートの置き場']]) {
    if (items[key].how !== 'ask') continue;
    lines.push(q.head, q.c1);
    if (!same) lines.push(q.c2);
    asked.push({ key: jp, words: same ? [W_DATA] : [W_DATA, W_COMP] });
  }
  const doc = { needed: asked.length > 0, items: asked, text: lines.join('\n') };
  fs.writeFileSync(path.join(ctx.tmp, 'place-question.json'), JSON.stringify(doc, null, 2) + '\n');
  return doc.needed ? doc.text + '\n' : '';
}
function placeAnswer(ctx, answers) {
  const items = placeItems(ctx), dirs = wordsToDirs(ctx);
  const asked = ['dest', 'report'].filter(k => items[k].how === 'ask');
  const byKey = {};
  for (const s of answers) {
    const m = /^(書く先のパス|レポートの置き場)=([\s\S]*)$/.exec(s);
    if (m) byKey[m[1] === '書く先のパス' ? 'dest' : 'report'] = m[2];
    else if (asked.length === 1) byKey[asked[0]] = s;
    else fail('使い方: 質問が 2 項目のときは、--answer を「書く先のパス=<答え>」「レポートの置き場=<答え>」の形で付ける');
  }
  const value = k => {
    const it = items[k];
    if (it.how !== 'ask') return it.value;
    const ans = byKey[k] === undefined ? fail('答えがない: ' + (k === 'dest' ? '書く先のパス' : 'レポートの置き場')) : byKey[k].trim();
    if (!ans) fail('答えが空: ' + (k === 'dest' ? '書く先のパス' : 'レポートの置き場'));
    return Object.hasOwn(dirs, ans) ? dirs[ans] : ans;
  };
  const { req, target } = ctx;
  const df = target.dataFile && !none(target.dataFile) ? target.dataFile : null;
  const input = {
    '対象のパス': req.target,
    '書く先のパス': value('dest'),
    'レポートの置き場': value('report'),
    '作る範囲': req.range === DATA_ONLY ? DATA_ONLY : FULL,
    '開発サーバーの URL': none(req.devUrl) ? 'なし' : req.devUrl,
    '点検する範囲': none(req.scope) ? null : req.scope,
    '点検の道': target.route,
    'ふだんのデータのファイルのパス': df || 'なし',
    'プロジェクトの有無': target.project || null,
    'プロジェクトのフォルダ': target.projectDir || null,
    '部品の名前': target.componentName,
    '対象のファイル': Array.isArray(target.readFiles) ? target.readFiles : [],
  };
  fs.writeFileSync(path.join(ctx.tmp, 'confirmed-input.json'), JSON.stringify(input, null, 2) + '\n');
  return '書いた: ' + path.join(ctx.tmp, 'confirmed-input.json') + '\n';
}

// ---- SKILL.md から ----
function skillPurpose() {
  const m = /^- 目的: (.*)$/m.exec(fs.readFileSync(path.join(SK, 'SKILL.md'), 'utf8'));
  if (!m) fail('SKILL.md に「- 目的: 」の行がない');
  const i = m[1].indexOf('。');
  return i < 0 ? m[1] : m[1].slice(0, i + 1);
}
function skillTitle() {
  const body = fs.readFileSync(path.join(SK, 'SKILL.md'), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '');
  const m = /^# (.+)$/m.exec(body);
  if (!m) fail('SKILL.md に「# 」の見出しがない');
  return m[1].trim();
}

// ---- 最終出力の行 ----
function outputPaths(ctx, name) {
  const inp = ctx.input;
  const comp = inp['部品の名前'], dest = inp['書く先のパス'], hasProject = inp['プロジェクトの有無'] === 'プロジェクトがある';
  const cmp = ctx.compare[name];
  if (cmp && cmp.length) return cmp.map(e => ({ path: e.path, result: e.result }));
  const df = inp['ふだんのデータのファイルのパス'];
  switch (name) {
    case 'ツールのフォルダ': {
      // 作業フォルダの外にあるときは、長い ../ の列にせず絶対パスで出す。
      const r = rel(ctx.cwd, path.join(SK, '.tools'));
      return [{ path: (r === '..' || r.startsWith('../') ? posix(path.join(SK, '.tools')) : r) + '/' }];
    }
    case '点検用のデータ': {
      const base = df !== 'なし' ? path.posix.basename(df).replace(/(\.[^.]+)$/, '.worst-case$1') : comp + '.worst-case.js';
      return [{ path: joinDisp(dest, hasProject ? base : comp + '.worst-case.js') }];
    }
    case '切り替えの組み込み': return [{ path: joinDisp(dest, 'worst-case-switch.js') }].concat(hasProject ? [] : [{ path: joinDisp(dest, comp + '.worst-case.html') }]);
    case '崩れのレポート': return [{ path: reportPath(inp) }];
    case 'アダプタ': case '調べて合わせた記録': case '合わせ方': {
      // done は step 7-14 の写しより前に走るので、レポートの置き場に既にあるか、step 7-14 が写す元(一時フォルダの adapter-notes.json か adjust.json)があるときだけ出す。
      const [suffix, src] = DB_FILES[name];
      const p = joinDisp(inp['レポートの置き場'], comp + suffix);
      return fs.existsSync(path.resolve(ctx.cwd, p)) || fs.existsSync(path.join(ctx.tmp, src)) ? [{ path: p }] : [];
    }
    default: return [];
  }
}
// DB の道で step 7-14 がレポートの置き場に写す最終出力の、名前の後ろと、写すかを決める一時フォルダのファイル。
const DB_FILES = { 'アダプタ': ['.adapter.ts', 'adapter-notes.json'], '調べて合わせた記録': ['.adapter-notes.json', 'adapter-notes.json'], '合わせ方': ['.adjust.json', 'adjust.json'] };
function reportPath(inp) { return joinDisp(inp['レポートの置き場'], inp['部品の名前'] + '.崩れのレポート.html'); }
// その実行で作る最終出力の行(最終出力の表の順)。chat は、チャットへの表示の行。
function outputRows(inp) {
  const route = inp['点検の道'], full = inp['作る範囲'] === FULL;
  const rows = [{ name: 'ツールのフォルダ' }, { name: '表示する値の一覧', chat: true }];
  if (route === 'ブラウザ側') rows.push({ name: '点検用のデータ' }, { name: '切り替えの組み込み' });
  if (full) rows.push({ name: '崩れのレポート' }, { name: '崩れの一覧', chat: true });
  return rows;
}

// ---- 文面 ----
function declare(ctx) {
  const inp = ctx.input;
  const lines = ['**次の内容で始めます**', '- 目的: ' + skillPurpose()];
  const v = x => (none(x) ? 'なし' : x);
  lines.push('- 対象のパス: ' + v(inp['対象のパス']));
  lines.push('- 書く先のパス: ' + v(inp['書く先のパス']));
  lines.push('- レポートの置き場: ' + v(inp['レポートの置き場']));
  lines.push('- 作る範囲: ' + inp['作る範囲']);
  lines.push('- 開発サーバーの URL: ' + v(inp['開発サーバーの URL']));
  lines.push('- 点検する範囲: ' + (inp['点検する範囲'] === null || none(inp['点検する範囲']) ? 'スクリプトが決める' : inp['点検する範囲']));
  lines.push('- 対象のファイル: ' + list(inp['対象のファイル']));
  for (const r of outputRows(inp)) lines.push('- 成果物: ' + r.name + '(' + (r.chat ? 'チャットに表示' : outputPaths(ctx, r.name).map(p => p.path).join('、')) + ')');
  return lines.join('\n') + '\n';
}
function overwriteFiles(ctx) {
  const diff = [].concat(ctx.compare['点検用のデータ'] || [], ctx.compare['切り替えの組み込み'] || []).filter(e => e.result === '違う');
  if (!diff.length) fail('比べた結果が「違う」のファイルがない(compare.json)');
  return ['**書き換える既存のファイル**'].concat(diff.map(e => '- ' + e.path + ': ' + e.change)).join('\n') + '\n\n次の既存のファイルを書き換えて、点検用のデータと切り替えを組み込んでよいですか。\n';
}
function dbConfirm(ctx) {
  const p = readJson(path.join(ctx.tmp, 'db-plan.json'), 'db-plan.json');
  const files = p.files || [];
  const add = files.filter(f => f.result === 'なし').map(f => f.path);
  const rewrite = files.filter(f => f.result === '違う').map(f => f.path + ': ' + f.change);
  const seq = p.seqTables || [];
  const seqText = seq.length ? seq.join('、') + ' の採番が、入れた行の数だけ進む' : '進まない';
  return ['**テスト用の DB に入れる行**', '- 入れる表: ' + list(p.tables || []), '- 行の数: ' + p.rowCount, '- 使う環境: ' + p.env, '- 足すファイル: ' + list(add), '- 書き換えるファイル: ' + list(rewrite), '- 採番: ' + seqText].join('\n') + '\n\nこの表に、点検用の行を入れてよいですか。入れた行は、テストの終わりに消し、件数が入れる前と同じかを確かめます。\n';
}
function reportOverwrite(ctx) { return reportPath(ctx.input) + ' が既にあり、中身が違います。上書きしてよいですか。\n'; }
function summaryList(ctx, a) {
  let n;
  if (a.counts) n = a.counts.split(',').map(s => s.trim());
  else if (a.renderLine) {
    const m = /直すところ (\d+) 件、決めてほしいこと (\d+) 件、問題がなかった値 (\d+) 件/.exec(a.renderLine);
    if (!m) fail('--render-line が render-report.js の「書いた:」の行の形でない');
    n = [m[1], m[2], m[3]];
  } else fail('使い方: --render-line か --counts がない');
  if (n.length !== 3 || n.some(x => !/^\d+$/.test(x))) fail('件数が 3 つの数でない');
  return ['**崩れの一覧**', '- 直すところ: ' + n[0] + ' 件', '- 決めてほしいこと: ' + n[1] + ' 件', '- 問題がなかった値: ' + n[2] + ' 件', '- 崩れのレポート: ' + reportPath(ctx.input)].join('\n') + '\n';
}
function done(ctx) {
  const lines = ['**' + skillTitle() + ' が完了しました**'];
  const inp = ctx.input;
  const rows = outputRows(inp);
  // DB の道の 3 つのファイルは、最終出力の表の順(崩れのレポートの後ろ)に、あるものだけを並べる。
  if (inp['点検の道'] === 'DB' && inp['作る範囲'] === FULL) rows.splice(rows.findIndex(r => r.name === '崩れのレポート') + 1, 0, ...Object.keys(DB_FILES).map(name => ({ name, optional: true })));
  for (const r of rows) {
    if (r.chat) continue;
    if (r.optional && !outputPaths(ctx, r.name).length) continue;
    lines.push('- ' + r.name + ': ' + outputPaths(ctx, r.name).map(p => p.path + (p.result === '同じ' ? '(変更なし)' : '')).join('、'));
  }
  return lines.join('\n') + '\n';
}
const PRESETS = {
  'tools-declined': (a) => ({ step: '1-4', reason: (a.missing ? a.missing.split(/[、,]/).map(s => s.trim()).join('、') : fail('使い方: --missing がない')) + ' がないか、版が表と違う。', next: 'インストールしてから、もう一度実行する。', artifacts: 'なし' }),
  'overwrite-declined': () => ({ step: '4-6', reason: 'ユーザーが既存のファイルの書き換えをやめた。', next: '組み込むときは、もう一度実行する。', artifacts: 'なし' }),
  'db-declined': () => ({ step: '3-15', reason: 'ユーザーがテスト用の DB に行を入れることをやめた。', next: '入れる表と環境を確かめてから、もう一度実行する。', artifacts: 'なし' }),
  'report-declined': (a, ctx) => {
    const written = ['点検用のデータ', '切り替えの組み込み'].flatMap(k => ctx.compare[k] || []).filter(e => e.result === 'なし' || e.result === '違う').map(e => e.path);
    return { step: '7-8', reason: 'ユーザーが崩れのレポートのファイルの上書きをやめた。', next: '既にあるファイルを残すときは、レポートの置き場に別のフォルダを書いて、もう一度実行する。', artifacts: list([...new Set(written)]) };
  },
};
function stop(ctx, a) {
  let s;
  if (a.preset) { if (!PRESETS[a.preset]) fail('使い方: --preset が ' + Object.keys(PRESETS).join('、') + ' のどれでもない'); s = PRESETS[a.preset](a, ctx); }
  else if (a.fromFile) { const j = readJson(path.join(a.tmp, 'stop.json'), 'stop.json'); s = { step: a.step || j.step, reason: j.reason, next: j.next, artifacts: j.artifacts }; }
  else s = { step: a.step, reason: a.reason, next: a.next, artifacts: a.artifacts };
  if (a.step) s.step = a.step;
  if (!s.step || !s.reason || !s.next || !s.artifacts) fail('使い方: --step と、理由、ユーザーが次にすること、中止までの成果物がそろっていない');
  return '**step ' + s.step + ' で中止しました**\n- 理由: ' + s.reason + '\n- ユーザーが次にすること: ' + s.next + '\n- 中止までの成果物: ' + s.artifacts + '\n';
}
function toolsQuestion(a) {
  if (!a.missing || !a.toolsDir) fail('使い方: --missing と --tools-dir がない');
  const miss = a.missing.split(/[、,]/).map(s => s.trim()).filter(Boolean).join('、');
  return miss + ' がないか、版が表と違います。インストールしますか。\n'
    + 'スキルごとのツールは、"' + a.toolsDir + '" に入ります。そのフォルダに、.gitignore、package.json、package-lock.json、node_modules/、.npm-cache/ ができます。\n'
    + 'playwright と @playwright/browser-chromium(Chromium)は、画面の要素ごとの数を測り、崩れのレポートに埋め込む画面写真を撮るためだけに使います。Chromium の本体は、利用者のホームのフォルダの下の playwright のキャッシュのフォルダに入ります。\n';
}
function recordCompare(ctx, a) {
  if (!a.output || !a.path || !a.write) fail('使い方: --output、--path、--write がない');
  const content = fs.readFileSync(a.write);
  let result;
  try {
    const st = fs.statSync(path.resolve(ctx.cwd, a.path));
    if (!st.isFile()) fail('書く先がファイルでない: ' + a.path);
    result = content.equals(fs.readFileSync(path.resolve(ctx.cwd, a.path))) ? '同じ' : '違う';
  } catch (e) { if (e.code === 'ENOENT') result = 'なし'; else throw e; }
  const file = path.join(ctx.tmp, 'compare.json');
  const cmp = fs.existsSync(file) ? readJson(file, 'compare.json') : {};
  const arr = (cmp[a.output] || []).filter(e => e.path !== a.path);
  arr.push({ path: a.path, writePath: a.write, result, change: a.change || '新しく書く' });
  cmp[a.output] = arr;
  fs.writeFileSync(file, JSON.stringify(cmp, null, 2) + '\n');
  return result + '\n';
}

function run(argv) {
  const a = parseArgs(argv);
  const k = a.kind;
  const needs = {
    'tools-question': [], 'target-question': [], 'place-question': ['request', 'target'], 'place-answer': ['request', 'target'],
    declare: ['input'], 'overwrite-files': [], 'db-confirm': [], 'report-overwrite': ['input'], 'summary-list': ['input'], done: ['input'], stop: [], 'record-compare': [],
  };
  if (!Object.hasOwn(needs, k)) fail('使い方: 種類が ' + Object.keys(needs).join('、') + ' のどれでもない');
  const ctx = loadCtx(a, needs[k]);
  switch (k) {
    case 'tools-question': return toolsQuestion(a);
    case 'target-question': return '確かめる部品のファイルか、画面のフォルダのパスを教えてください。\n';
    case 'place-question': return placeQuestion(ctx);
    case 'place-answer': return placeAnswer(ctx, a.answers);
    case 'declare': return declare(ctx);
    case 'overwrite-files': return overwriteFiles(ctx);
    case 'db-confirm': return dbConfirm(ctx);
    case 'report-overwrite': return reportOverwrite(ctx);
    case 'summary-list': return summaryList(ctx, a);
    case 'done': return done(ctx);
    case 'stop': return stop(ctx, a);
    default: return recordCompare(ctx, a);
  }
}

function main(argv) {
  try { process.stdout.write(run(argv)); return 0; }
  catch (e) { process.stderr.write((e.fail && /^使い方/.test(e.message) ? '' : '失敗: ') + e.message + '\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { run, W_DATA, W_COMP, placeItems, dbConfirm, outputRows };
