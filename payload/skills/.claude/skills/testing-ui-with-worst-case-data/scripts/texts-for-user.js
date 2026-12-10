#!/usr/bin/env node
// 目的: ユーザーに見せる文面(質問、確認、宣言、中止の表示、完了の報告、崩れの一覧)を、一時フォルダの JSON から作る。値は、スクリプトが埋める。実行者は、標準出力の文を、そのままチャットに出す。 例外の理由(規約集 skill-template-rule の規則「スクリプト 1 本が受け持つ step」の、引数の違いで 2 つ以上の step から実行する例外): ユーザーに見せる文面のすべてを 1 本で作る。最初の引数(サブコマンド。質問、確認、宣言、中止の表示、完了の報告、崩れの一覧など)で文面の種類を決め、文面ごとに step が違う。文面の作り方(一時フォルダの JSON を読み、置き場を e2ePath で取り、同じ言い回しで書く)が共通なので、サブコマンドごとにスクリプトを分けると、同じ処理を引数だけ変えて何本も書くことになる。SKILL.md の「使用するスクリプト」の表の使う step には、step ごとの番号と引数を「<step の番号>(<引数>)」の形で書く。
// 引数: <種類> --tmp <一時フォルダ> [--cwd <作業フォルダ>] [種類ごとの引数(declare は --target、--write-to、--dev-url、--scope、--no-report)]
// 読むもの: <一時フォルダ> の confirmed-request.json、target.json、confirmed-input.json、compare.json ほか(declare は一時フォルダの中身を読まず、引数と SKILL.md だけを読む)
// 書くもの: 標準出力の文面。place-answer のときは confirmed-input.json、record-compare のときは compare.json
// 終了コード: 0 は正常、2 は呼び出しの誤りか入力を読めない
// 使い方: node texts-for-user.js <種類> --tmp <一時フォルダ> [--cwd <作業フォルダ(既定は今のフォルダ)>] [種類ごとの引数]
//   tools-question      step 1-4 の質問の文。--missing <不足しているツールの名前の一覧(読点かカンマ区切り)> --tools-dir <ツールのフォルダ>。
//   target-question     step 2-2 の質問の文(確かめる部品のファイルか、画面のフォルダのパス)。
//   place-question      step 3-10 の、書く先のパスを聞く文(依頼の文になく、スクリプトが決められないときだけ)。質問が要らないときは標準出力を空にする。<一時フォルダ>/place-question.json に { needed, items: [{ key, words }] } を書く。
//                       崩れのレポートを書くフォルダは聞かず、target.json の reportsDir(e2e/ の reports/)にする。
//   place-answer        step 3-13 で、答えの語(候補の語)か自分で入れたパスを、パスに直し、<一時フォルダ>/confirmed-input.json を書く。書く先のパスを質問したときだけ --answer <答え> を 1 つ付ける。質問が要らなかったときは --answer なし。
//   declare             作業の開始の宣言(step 2-2 の最後)。一時フォルダを作る前に出すので、依頼の記入の引用(欄がないときは「ない」)を --target、--write-to、--dev-url、--scope で、noReport の答えを --no-report で受け、read-request.js と同じ取り出し方で値にする。
//                       書く先のパスがないときは「依頼の文にない(対象のファイルを読んだあとに決める)」と書く。成果物の行は、最終出力の表の見分け方の書き方(山かっこのまま)と、作る点検の道の条件で書く。
//   overwrite-files     step 5-7 の、書き換える既存のファイルの一覧と質問の文(compare.json の比べた結果が「違う」のファイル)。
//   db-confirm          step 4-26 の、テスト用の DB に入れる行の表示と質問の文(<一時フォルダ>/db-plan.json)。
//   summary-list        step 8-11 の崩れの一覧。--render-line <render-report.js の「書いた:」の行> か --counts <直すところ>,<決めてほしいこと>,<問題がなかった値>。
//   done                step 8-12 のユーザーへの完了の報告。DB の道ですべての流れのときは、アダプタ、調べて合わせた記録、合わせ方の行を、screens/<部品の名前>/ にあるか、一時フォルダに step 8-18 が写す元があるものだけ足す。準備の一式が前の形のときは、新しい形へ移す手順の塊を足す。
//   stop                中止の表示。--step <番号> と、--reason <文> --next <文> --artifacts <パスの一覧か なし>、または --preset <tools-declined | overwrite-declined | db-declined>(--missing は tools-declined だけ)、または --from-file(<一時フォルダ>/stop.json の reason、next、artifacts)。
//   record-compare      書く中身と書く先を比べ、結果(なし、同じ、違う)を compare.json に足す。--output <最終出力の名前> --path <書く先のパス> --write <書く中身のファイル> [--change <変える箇所>]。
// 入力(一時フォルダ): confirmed-request.json(read-request.js)、target.json(read-target.js)、confirmed-input.json(place-answer)、compare.json({ "<最終出力の名前>": [{ path, writePath, result, change }] }。make-switch.js と record-compare が書く)、db-plan.json({ tables, rowCount, env, files: [{ path, result, change }], seqTables。make-db-tests.js が書く)。
// 終了コード: 0 は正常、2 は呼び出しの誤りか入力を読めない(標準エラーに「失敗:」か「使い方:」)。
'use strict';
const fs = require('fs');
const { e2ePath } = require('./e2e-path.js');
const { compare } = require('./compare-files.js');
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
// 先頭の ./ を除き、パスの比較と表示をそろえるため。
const norm = p => posix(path.normalize(p)).replace(/^\.\//, '');
const rel = (cwd, p) => norm(path.isAbsolute(p) ? path.relative(cwd, p) || '.' : p);
// 末尾の / を除いて、表示用のパスを / 区切りで作るため。
const joinDisp = (dir, name) => dir.replace(/\/+$/, '') + '/' + name;

function parseArgs(argv) {
  const a = { kind: argv[0], answers: [] };
  const withValue = ['--tmp', '--cwd', '--answer', '--missing', '--tools-dir', '--step', '--reason', '--next', '--artifacts', '--preset', '--output', '--path', '--write', '--change', '--render-line', '--counts', '--target', '--write-to', '--dev-url', '--scope', '--no-report'];
  for (let i = 1; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--from-file') { a.fromFile = true; continue; }
    if (!withValue.includes(k) || argv[i + 1] === undefined) fail('使い方: 知らない引数か、値がない引数: ' + k);
    const v = argv[++i];
    // --answer だけを複数回付けられるようにし、ほかの引数の名前を camelCase のキーにするため。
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
  // まだないパスは、拡張子がなければフォルダとして扱うため。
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
  // 点検のテストの置き場が e2e/ の規約で決まっていて、末尾の / を除いて名前をつなぐため。
  else if (route === 'DB') out.dest = { how: 'decided', value: joinDisp(target.kitDir && !none(target.kitDir) ? norm(target.kitDir) : '.', e2ePath('', 'work/worst-case/**').replace(/\/$/, '')).replace(/^\.\//, '') };
  // JSON のデータと並べて置く決まりのため。
  else if (target.dataFile && !none(target.dataFile) && /\.json$/i.test(target.dataFile)) out.dest = { how: 'decided', value: norm(path.posix.dirname(posix(target.dataFile))) };
  else if (!none(req.writeTo)) out.dest = { how: 'request', value: req.writeTo };
  else out.dest = { how: 'ask' };
  // レポートの置き場。依頼で聞かずに、read-target.js が決めた e2e/ の reports/ にする。
  if (range === DATA_ONLY) out.report = { how: 'decided', value: 'なし' };
  else out.report = { how: 'decided', value: norm(target.reportsDir) };
  return out;
}
const DEST_Q = {
  head: '点検用のデータを書くフォルダを教えてください。',
  c1: '候補 1(推奨): ' + W_DATA + '。理由: ふだんのデータと並べて置くと、切り替えからふだんのデータと同じ形で読み込めるため。',
  c2: '候補 2: ' + W_COMP + '。',
};
function placeQuestion(ctx) {
  const items = placeItems(ctx), dirs = wordsToDirs(ctx);
  const same = dirs[W_DATA] === dirs[W_COMP];
  const lines = [], asked = [];
  if (items.dest.how === 'ask') {
    lines.push(DEST_Q.head, DEST_Q.c1);
    if (!same) lines.push(DEST_Q.c2);
    asked.push({ key: '書く先のパス', words: same ? [W_DATA] : [W_DATA, W_COMP] });
  }
  const doc = { needed: asked.length > 0, items: asked, text: lines.join('\n') };
  fs.writeFileSync(path.join(ctx.tmp, 'place-question.json'), JSON.stringify(doc, null, 2) + '\n');
  return doc.needed ? doc.text + '\n' : '';
}
function placeAnswer(ctx, answers) {
  const items = placeItems(ctx), dirs = wordsToDirs(ctx);
  if (answers.length > 1) fail('使い方: --answer は、書く先のパスの答えの 1 つだけを付ける');
  const value = k => {
    const it = items[k];
    if (it.how !== 'ask') return it.value;
    // 前の形の「項目の名前=答え」の付け方も受けるため。
    const ans = answers[0] === undefined ? fail('答えがない: 書く先のパス') : answers[0].replace(/^書く先のパス=/, '').trim();
    if (!ans) fail('答えが空: 書く先のパス');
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
    '準備の一式のフォルダ': none(target.kitDir) ? 'なし' : norm(target.kitDir),
    '準備の一式の形': target.kitLayout || 'なし',
    '移す手順': Array.isArray(target.kitMigrate) ? target.kitMigrate : [],
    'アダプタの置き場': none(target.screensDir) ? 'なし' : norm(target.screensDir),
  };
  fs.writeFileSync(path.join(ctx.tmp, 'confirmed-input.json'), JSON.stringify(input, null, 2) + '\n');
  return '書いた: ' + path.join(ctx.tmp, 'confirmed-input.json') + '\n';
}

// ---- SKILL.md から ----
function skillPurpose() {
  // SKILL.md の目的の 1 文を取り出すため。
  const m = /^- 目的: (.*)$/m.exec(fs.readFileSync(path.join(SK, 'SKILL.md'), 'utf8'));
  if (!m) fail('SKILL.md に「- 目的: 」の行がない');
  const i = m[1].indexOf('。');
  return i < 0 ? m[1] : m[1].slice(0, i + 1);
}
function skillTitle() {
  // 先頭の front matter を除き、本文の見出しだけを探すため。
  const body = fs.readFileSync(path.join(SK, 'SKILL.md'), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '');
  // スキルの題名を取るため。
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
    case 'ツールのフォルダ': return [{ path: toolsDirDisp(ctx.cwd) }];
    case '点検用のデータ': {
      // 拡張子の前に .worst-case を入れ、ふだんのデータと対にするため。
      const base = df !== 'なし' ? path.posix.basename(df).replace(/(\.[^.]+)$/, '.worst-case$1') : comp + '.worst-case.js';
      return [{ path: joinDisp(dest, hasProject ? base : comp + '.worst-case.js') }];
    }
    case '切り替えの組み込み': return [{ path: joinDisp(dest, 'worst-case-switch.js') }].concat(hasProject ? [] : [{ path: joinDisp(dest, comp + '.worst-case.html') }]);
    case '崩れのレポート': return [{ path: reportPath(inp) }];
    case 'アダプタ': case '調べて合わせた記録': case '合わせ方': {
      // done は step 8-18 の写しより前に走るので、screens/<部品の名前>/ に既にあるか、step 8-18 が写す元(一時フォルダの adapter-notes.json か adjust.json)があるときだけ出す。
      const [file, src] = DB_FILES[name];
      if (none(inp['アダプタの置き場'])) return [];
      const p = joinDisp(inp['アダプタの置き場'], file);
      return fs.existsSync(path.resolve(ctx.cwd, p)) || fs.existsSync(path.join(ctx.tmp, src)) ? [{ path: p }] : [];
    }
    default: return [];
  }
}
// DB の道で step 8-18 が準備の一式の screens/<部品の名前>/ に写す最終出力の、ファイルの名前と、写すかを決める一時フォルダのファイル。
const DB_FILES = { 'アダプタ': ['adapter.ts', 'adapter-notes.json'], '調べて合わせた記録': ['adapter-notes.json', 'adapter-notes.json'], '合わせ方': ['adjust.json', 'adjust.json'] };
// 作業フォルダの外にあるときは、長い ../ の列にせず絶対パスで出す。
function toolsDirDisp(cwd) {
  const r = rel(cwd, path.join(SK, '.tools'));
  return (r === '..' || r.startsWith('../') ? posix(path.join(SK, '.tools')) : r) + '/';
}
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
// 宣言の成果物の行。最終出力の表の、ユーザーへの完了の報告を除く行の、見分け方の書き方と、作る点検の道の条件。full は、作る範囲が「すべての流れ」のときだけ作る行。
const DECL_ROWS = [
  { name: 'ツールのフォルダ', tools: true },
  { name: '表示する値の一覧', chat: true },
  { name: '点検用のデータ', at: '<書く先のパス>/<ふだんのデータのファイルの名前>.worst-case.<拡張子>', when: '点検の道が「ブラウザ側」のときだけ' },
  { name: '切り替えの組み込み', at: '<書く先のパス>/worst-case-switch.js', when: '点検の道が「ブラウザ側」のときだけ' },
  { name: '崩れのレポート', at: '<レポートの置き場>/<部品の名前>.崩れのレポート.html', full: true },
  { name: 'アダプタ', at: '<準備の一式のフォルダ>/screens/<部品の名前>/adapter.ts', when: '点検の道が「DB」のときだけ', full: true },
  { name: '調べて合わせた記録', at: '<準備の一式のフォルダ>/screens/<部品の名前>/adapter-notes.json', when: '点検の道が「DB」のときだけ', full: true },
  { name: '合わせ方', at: '<準備の一式のフォルダ>/screens/<部品の名前>/adjust.json', when: '点検の道が「DB」のときだけ', full: true },
  { name: 'プロジェクトが持つ部品の記録', at: '<準備の一式のフォルダ>/info/準備情報.json', when: '点検の道が「DB」のときだけ', full: true },
  { name: '崩れの一覧', chat: true, full: true },
];
const NO_DEST = '依頼の文にない(対象のファイルを読んだあとに決める)';
function declare(a) {
  // 一時フォルダを作る前に走り、ツールがない環境の tools-question と stop を止めないように、ここでだけ読み込む。
  const { pathIn, urlIn, scopeIn } = require('./read-request.js');
  for (const k of ['target', 'writeTo', 'devUrl', 'scope', 'noReport']) if (a[k] === undefined) fail('使い方: declare には --target、--write-to、--dev-url、--scope、--no-report が要る(引用がない欄は「ない」)');
  const quote = q => (none(q) ? null : q);
  const target = quote(a.target) && (pathIn(a.target) || a.target);
  const dest = quote(a.writeTo) && (pathIn(a.writeTo) || a.writeTo);
  const range = a.noReport === 'はい' ? DATA_ONLY : a.noReport === 'いいえ' ? FULL : '依頼の文から決まらない';
  let targetFiles = '対象のパスの中のファイル(対象のファイルを読んだあとに集める)';
  // 対象のパスがあるファイルのときだけ、そのファイル 1 件を対象のファイルとする。
  if (target) { try { if (fs.statSync(path.resolve(a.cwd, target)).isFile()) targetFiles = target; } catch (e) { /* まだ読んでいないので、集めたあとに決める */ } }
  const lines = ['**次の内容で始めます**', '- 目的: ' + skillPurpose()];
  lines.push('- 対象のパス: ' + (target || 'なし'));
  lines.push('- 書く先のパス: ' + (dest || NO_DEST));
  lines.push('- 作る範囲: ' + range);
  lines.push('- 開発サーバーの URL: ' + (quote(a.devUrl) ? urlIn(a.devUrl) || a.devUrl : 'なし'));
  lines.push('- 点検する範囲: ' + (quote(a.scope) ? scopeIn(a.scope) : 'スクリプトが決める'));
  lines.push('- 対象のファイル: ' + targetFiles);
  for (const r of DECL_ROWS) {
    if (r.full && range === DATA_ONLY) continue;
    let where;
    if (r.chat) where = 'チャットに表示';
    else if (r.tools) where = toolsDirDisp(a.cwd);
    // 依頼の文にある書く先のパスだけを埋め、ほかの山かっこは、対象を読むまで決まらないので、そのまま書く。
    else where = '`' + (dest ? r.at.replace('<書く先のパス>', dest.replace(/\/+$/, '')) : r.at) + '`' + (r.when ? '。' + r.when : '');
    lines.push('- 成果物: ' + r.name + '(' + where + ')');
  }
  return lines.join('\n') + '\n';
}
// 準備の一式が前の形のときの、新しい形へ移す手順の塊。前の形でないときは空の文字。スキルは使う人のファイルを消さず、移さない。
function migrateBlock(inp) {
  if (inp['準備の一式の形'] !== '前の形') return '';
  const kit = inp['準備の一式のフォルダ'];
  const lines = ['', '**準備の一式を新しい形へ移す手順**', '- 一式のフォルダ: ' + kit];
  for (const m of inp['移す手順'] || []) lines.push('- ' + m.from + ' → ' + m.to);
  lines.push('- 移し方: 使う人が、書いたファイルを消さずに上の行のとおりに移し、setting-up-e2e-testing を実行し直して e2e.config.ts の読み込み(./services/ を ./lib/services/)と tests の探す先(lib/ と cases/)を書き直す。リポジトリの外に置いた前のパスワードのファイルは、中身を secrets/users.env の利用者ごとの 3 行の形に書き直して置く。');
  lines.push('- この実行: 前の形のパスのまま点検し、点検のテストを ' + kit + '/' + e2ePath('', 'work/worst-case/**') + ' に、アダプタを ' + kit + '/' + e2ePath('', 'screens/<画面>/', { 画面: '' }) + ' に、崩れのレポートを ' + kit + '/' + e2ePath('', 'reports/') + ' に書く。');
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
function summaryList(ctx, a) {
  let n;
  if (a.counts) n = a.counts.split(',').map(s => s.trim());
  else if (a.renderLine) {
    // render-report.js の出した行から、3 つの数を取り出すため。
    const m = /直すところ (\d+) 件、決めてほしいこと (\d+) 件、問題がなかった値 (\d+) 件/.exec(a.renderLine);
    if (!m) fail('--render-line が render-report.js の「書いた:」の行の形でない');
    n = [m[1], m[2], m[3]];
  } else fail('使い方: --render-line か --counts がない');
  // 不正な件数を出さないため。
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
    lines.push('- ' + r.name + ': ' + outputPaths(ctx, r.name).map(p => p.path + (p.result === '同じ' ? '(変更なし)' : p.result === '違う' ? '(書き換えた)' : '')).join('、'));
  }
  return lines.join('\n') + '\n' + migrateBlock(inp);
}
const PRESETS = {
  // 全角と半角の区切りを読点にそろえて、不足がある旨を伝えるため。
  'tools-declined': (a) => ({ step: '1-4', reason: (a.missing ? a.missing.split(/[、,]/).map(s => s.trim()).join('、') : fail('使い方: --missing がない')) + ' がないか、版が表と違う。', next: 'インストールしてから、もう一度実行する。', artifacts: 'なし' }),
  'overwrite-declined': () => ({ step: '5-7', reason: 'ユーザーが既存のファイルの書き換えをやめた。', next: '組み込むときは、もう一度実行する。', artifacts: 'なし' }),
  'db-declined': () => ({ step: '4-26', reason: 'ユーザーがテスト用の DB に行を入れることをやめた。', next: '入れる表と環境を確かめてから、もう一度実行する。', artifacts: 'なし' }),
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
  // 全角と半角の区切りを読点にそろえるため。
  const miss = a.missing.split(/[、,]/).map(s => s.trim()).filter(Boolean).join('、');
  return miss + ' がないか、版が表と違います。インストールしますか。\n'
    + 'スキルごとのツールは、"' + a.toolsDir + '" に入ります。そのフォルダに、.gitignore、package.json、package-lock.json、node_modules/、.npm-cache/ ができます。\n'
    + 'playwright と @playwright/browser-chromium(Chromium)は、画面の要素ごとの数を測り、崩れのレポートに埋め込む画面写真を撮るためだけに使います。Chromium の本体は、利用者のホームのフォルダの下の playwright のキャッシュのフォルダに入ります。\n';
}
function recordCompare(ctx, a) {
  if (!a.output || !a.path || !a.write) fail('使い方: --output、--path、--write がない');
  // 書く先がないときは「なし」、中身が同じなら「同じ」、違えば「違う」。比べ方は compare-files.js と 1 つにそろえるため。
  const result = compare(a.write, path.resolve(ctx.cwd, a.path));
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
    declare: [], 'overwrite-files': [], 'db-confirm': [], 'summary-list': ['input'], done: ['input'], stop: [], 'record-compare': [],
  };
  if (!Object.hasOwn(needs, k)) fail('使い方: 種類が ' + Object.keys(needs).join('、') + ' のどれでもない');
  const ctx = loadCtx(a, needs[k]);
  switch (k) {
    case 'tools-question': return toolsQuestion(a);
    case 'target-question': return '確かめる部品のファイルか、画面のフォルダのパスを教えてください。\n';
    case 'place-question': return placeQuestion(ctx);
    case 'place-answer': return placeAnswer(ctx, a.answers);
    case 'declare': return declare(a);
    case 'overwrite-files': return overwriteFiles(ctx);
    case 'db-confirm': return dbConfirm(ctx);
    case 'summary-list': return summaryList(ctx, a);
    case 'done': return done(ctx);
    case 'stop': return stop(ctx, a);
    default: return recordCompare(ctx, a);
  }
}

function main(argv) {
  try { process.stdout.write(run(argv)); return 0; }
  // 使い方の誤りには「失敗:」を付けず、誤りの種類を伝えるため。
  catch (e) { process.stderr.write((e.fail && /^使い方/.test(e.message) ? '' : '失敗: ') + e.message + '\n'); return 2; }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { run, W_DATA, W_COMP, placeItems, dbConfirm, outputRows };
