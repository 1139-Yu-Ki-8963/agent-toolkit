#!/usr/bin/env node
// 目的: 崩れの測定の phase の続いた決まった処理(作る範囲と点検の道の見分け、ブラウザ側の測る設定、ブラウザ側と API の道の測定、DB の道の測るテストと調べるテストと合わせ方、項目にしない見出しの確かめ、雛形と同じかの確かめ、測り直し、合わせたあとの確かめ、崩れの決定、合わせた所の下書き)を、1 本で順に行い、次に進む道を JSON で返す。 例外の理由(規約集 skill-template-rule の規則「スクリプト 1 本が受け持つ step」の、引数の違いで 2 つ以上の step から実行する例外): --from start、--from headings、--from adapted で、測る処理の入る所だけが違い、そのあとの確かめと崩れの決定は同じ処理を通るので、1 本で受け持つ。
// 引数: --tmp <一時フォルダ> --from <start か headings か adapted>
// 読むもの: <一時フォルダ> の confirmed-input.json、target.json、db-run.json、failure.json、probe.json、adjust-rounds.json。実行する measure-breaks.js、make-items.js、make-db-tests.js、adjust.js と、db-run.json の測るテストと調べるテストのコマンドの出力
// 書くもの: 標準出力に 1 行の JSON({ "result": "測った" か "見出し" か "合わせる" か "利用者を聞く" か "作る範囲の外", "failure": <測るテストの失敗の 1 行目>, "headings": [<項目にない見出し>] })。<一時フォルダ> の adjust-rounds.json の pendingTell(合わせたあとの確かめで外れたとき)。実行したスクリプトとテストが書くファイル(measure.json、facts.json、draft.json、failure.json、probe.json、adjust.json、items.json)
// 終了コード: 0 は次に進む道を JSON で出した、1 は項目にしない見出しの記入が確かめに外れた(標準出力に「外れ:」の行。2 回直しても外れたときは「進展なし:」の行も)、2 は中止か呼び出しの誤り(標準エラーに「理由: 」「ユーザーが次にすること: 」で始まる 2 行)
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const HERE = __dirname;
const FULL = 'すべての流れ';
const USAGE = '使い方: node measure-screen.js --tmp <一時フォルダ> --from <start か headings か adapted>\n';
const NEXT_CHECK = '標準エラーの理由を確かめてから、もう一度実行する。';
const NEXT_WC = '失敗が「頭が WC の行が」のときは、テスト用の DB に残った、頭が `WC` の行を消し、「入れる前とあとで件数が違う」のときは、テスト用の DB に、頭が `WC` の行が残っていないかを確かめて消してから、もう一度実行する。ブラウザの起動か、準備の一式の設定による `secrets/` の `.env` のファイルの読み込みが止められたときは、サンドボックスの外で実行する。';

class Stop extends Error { constructor(reason, next) { super(reason); this.reason = reason; this.next = next; } }
const stop = (reason, next) => { throw new Stop(reason, next); };

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { stop(path.basename(file) + ' を読めない(' + e.message.split('\n')[0] + ')', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。'); }
}

// 同梱のスクリプトを、今のフォルダ(作業フォルダ)で実行する。
function node(script, args) {
  const r = cp.spawnSync(process.execPath, [path.join(HERE, script), ...args], { encoding: 'utf8' });
  return { code: r.status === null ? 2 : r.status, out: r.stdout || '', err: r.stderr || '' };
}

// 実行したスクリプトが標準エラーに出した「理由:」「ユーザーが次にすること:」の行を、そのまま中止の 2 行にする。ないときは、決まった理由で止める。
function passStop(r, reason) {
  const pick = re => { const m = (r.err + '\n' + r.out).split('\n').find(l => re.test(l)); return m ? m.replace(re, '') : null; };
  const why = pick(/^理由: /), next = pick(/^ユーザーが次にすること: /);
  if (why && next) stop(why, next);
  stop(reason + '(' + firstErr(r) + ')', NEXT_CHECK);
}
const firstErr = r => (r.err.split('\n').find(l => l.trim()) || r.out.split('\n').find(l => l.trim()) || '終了コード ' + r.code).trim();
const linesOf = (text, head) => text.split('\n').filter(l => l.startsWith(head));

// db-run.json のコマンドは、頭に「名前="値"」の環境変数を並べた 1 行の文字なので、シェルを通さずに、環境変数と、コマンドと引数の配列に分けて実行する。
function splitCommand(line) {
  const env = {};
  let rest = String(line).trim();
  for (let m; (m = rest.match(/^([A-Za-z_][A-Za-z0-9_]*)="([^"]*)"\s+/));) { env[m[1]] = m[2]; rest = rest.slice(m[0].length); }
  const argv = rest.split(/\s+/).filter(Boolean);
  return { env, argv };
}
// Windows の npm は npm.cmd で、シェルを通さずに起動できないので、node の横の npm-cli.js を node で実行する。
function resolveCommand(argv) {
  if (argv[0] === 'npm' && process.platform === 'win32') {
    const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    if (fs.existsSync(cli)) return [process.execPath, [cli, ...argv.slice(1)]];
  }
  return [argv[0], argv.slice(1)];
}
function runTest(run, key) {
  const { env, argv } = splitCommand(run[key]);
  const [cmd, args] = resolveCommand(argv);
  const r = cp.spawnSync(cmd, args, { cwd: run.cwd, env: Object.assign({}, process.env, env), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { code: r.status === null ? 1 : r.status, out: r.stdout || '', err: (r.stderr || '') + (r.error ? '\n' + r.error.message : '') };
}
// テストの失敗の 1 行目。Playwright の list の報告の「Error: 」の行の文を先に使う。
function failureLine(r) {
  const all = (r.out + '\n' + r.err).split('\n');
  const e = all.find(l => /^\s*Error: /.test(l));
  if (e) return e.replace(/^\s*Error: /, '').trim();
  return firstErr(r);
}
// アプリごとの作りの違いでは起きない失敗。合わせずに中止する。
function blocked(r) {
  const text = r.out + '\n' + r.err;
  return /頭が WC の行が|入れる前とあとで件数が違う/.test(failureLine(r)) || /EPERM|Operation not permitted|EACCES/.test(text);
}

function rounds(tmp) {
  const f = path.join(tmp, 'adjust-rounds.json');
  return fs.existsSync(f) ? readJson(f) : { rounds: [], notesMissed: false, pendingTell: null };
}
function saveRounds(tmp, s) { fs.writeFileSync(path.join(tmp, 'adjust-rounds.json'), JSON.stringify(s, null, 2) + '\n'); }

const done = (o) => o;
// 画面を開く利用者で画面を開けなかった失敗(failure.json の tag が not-opened)。調べて合わせずに、step 6-8 で利用者を聞く。
const notOpened = (tmp) => { const f = path.join(tmp, 'failure.json'); if (!fs.existsSync(f)) return false; try { return JSON.parse(fs.readFileSync(f, 'utf8')).tag === 'not-opened'; } catch (e) { return false; } };
// 合わせたあとの測り直しが、項目にない見出しで失敗したとき(failure.json の tag が unknown-headings)。調べて合わせずに、項目にしない見出しの道(step 6-2)に回す。
const unknownHeadings = (tmp) => { const f = path.join(tmp, 'failure.json'); if (!fs.existsSync(f)) return null; try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return j.tag === 'unknown-headings' ? ((j.detail && j.detail.headings) || []) : null; } catch (e) { return null; } };
const askUser = (failure) => ({ result: '利用者を聞く', failure });
const adjustTo = (failure) => ({ result: '合わせる', failure });

// 測るテストの結果から崩れを決め、DB の道では合わせた所を下書きに書く。
function decideBreaks(tmp, db) {
  const r = node('measure-breaks.js', ['--facts', path.join(tmp, 'measure.json')]);
  if (r.code === 2) {
    const line = firstErr(r).replace(/^失敗: /, '');
    // 入れた行が DB に入らないか画面に出ないのは、アプリごとの作りの違いなので、合わせる。
    if (/^(DB が|画面に出た点検用の行が|点検用のデータの画面が描かれない)/.test(line)) return adjustTo(line);
  }
  if (r.code !== 0) passStop(r, '崩れを決められない');
  if (db) {
    const s = node('adjust.js', ['--summary', '--tmp', tmp]);
    if (s.code !== 0) passStop(s, '合わせた所を下書きに書けない');
  }
  return done({ result: '測った' });
}

// 雛形と同じかの確かめ、測り直し、合わせたあとの確かめ、崩れの決定。調べて合わせたあとと、機械の合わせ方のあとに通る。
function verifyAndMeasure(tmp, target, run) {
  const kit = path.resolve(String(target.kitDir));
  const tell = line => {
    // この実行で、測る段から調べて合わせるサブエージェントを 1 回以上呼んだあとに外れたときだけ、親の確かめで外れたことを、次の指示文で伝える。測る前の段から呼んだ回(called がある回)は数えない。
    const s = rounds(tmp);
    if (s.rounds.some(r => !r.called)) { s.pendingTell = '親の確かめで外れた: ' + line; saveRounds(tmp, s); }
    return adjustTo(line);
  };
  const v = node('make-db-tests.js', ['--verify', '--tmp', tmp, '--kit', kit]);
  if (v.code === 1) return tell((linesOf(v.out, '外れ:')[0] || firstErr(v)));
  if (v.code !== 0) passStop(v, '点検のテストが雛形と同じかを確かめられない');
  const m = runTest(run, 'measure');
  if (m.code !== 0) {
    if (blocked(m)) stop('測るテストが失敗した(' + failureLine(m) + ')', NEXT_WC);
    if (notOpened(tmp)) return askUser(failureLine(m));
    const hs = unknownHeadings(tmp);
    if (hs && hs.length) return done({ result: '見出し', failure: failureLine(m), headings: hs });
    return tell(failureLine(m));
  }
  const c = node('adjust.js', ['--check-result', '--tmp', tmp]);
  if (c.code === 1) return tell(linesOf(c.out, '外れ:')[0] || firstErr(c));
  if (c.code !== 0) passStop(c, '合わせたあとの測った結果を確かめられない');
  return decideBreaks(tmp, true);
}

function fromStart(tmp) {
  const input = readJson(path.join(tmp, 'confirmed-input.json'));
  if (input['作る範囲'] !== FULL) return done({ result: '作る範囲の外' });
  const route = input['点検の道'];
  const measureJson = path.join(tmp, 'measure.json');
  if (route === 'ブラウザ側' || route === 'API') {
    if (route === 'ブラウザ側') {
      const c = node('measure-breaks.js', ['--config-from', path.join(tmp, 'target.json')]);
      if (c.code !== 0) passStop(c, '測る設定を書けない');
    }
    const r = node('measure-breaks.js', [measureJson]);
    if (r.code !== 0) passStop(r, '画面を測れない');
    return done({ result: '測った' });
  }
  if (route !== 'DB') stop('確定した入力の点検の道が「ブラウザ側」「API」「DB」のどれでもない(' + route + ')', NEXT_CHECK);
  const run = readJson(path.join(tmp, 'db-run.json'));
  const m = runTest(run, 'measure');
  if (m.code === 0) return decideBreaks(tmp, true);
  if (blocked(m)) stop('測るテストが失敗した(' + failureLine(m) + ')', NEXT_WC);
  const line = failureLine(m);
  if (notOpened(tmp)) return askUser(line);
  const failureFile = path.join(tmp, 'failure.json');
  if (!fs.existsSync(failureFile)) return adjustTo(line);
  const p = runTest(run, 'probe');
  if (p.code !== 0 && blocked(p)) stop('失敗の原因を調べるテストが失敗した(' + failureLine(p) + ')', NEXT_WC);
  if (p.code !== 0 || !fs.existsSync(path.join(tmp, 'probe.json'))) return adjustTo(line);
  const a = node('adjust.js', ['--tmp', tmp]);
  if (a.code === 4) return adjustTo(line);
  if (a.code !== 0) passStop(a, '合わせ方を決められない');
  const failure = readJson(failureFile);
  if (failure.tag === 'unknown-headings') return done({ result: '見出し', failure: line, headings: (failure.detail && failure.detail.headings) || [] });
  return verifyAndMeasure(tmp, readJson(path.join(tmp, 'target.json')), run);
}

function fromHeadings(tmp) {
  const r = node('make-items.js', ['--tmp', tmp]);
  if (r.code === 3) stop(linesOf(r.out, '決まらない:')[0] || firstErr(r), 'その行が挙げた項目にしない見出しを、対象のファイルと、測るテストの失敗の見出しで確かめてから、もう一度実行する。');
  if (r.code !== 0) stop('項目にしない見出しを確かめられない(' + (linesOf(r.out, '止まる:')[0] || firstErr(r)) + ')', NEXT_CHECK);
  const misses = linesOf(r.out, '外れ:').concat(linesOf(r.out, '進展なし:'));
  if (misses.length) { process.stdout.write(misses.join('\n') + '\n'); return null; }
  return verifyAndMeasure(tmp, readJson(path.join(tmp, 'target.json')), readJson(path.join(tmp, 'db-run.json')));
}

function main(argv) {
  const get = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const tmp = get('--tmp'), from = get('--from');
  if (!tmp || argv.length !== 4 || !['start', 'headings', 'adapted'].includes(from)) {
    process.stderr.write(USAGE + '理由: measure-screen.js の呼び出しの形が違う\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n');
    return 2;
  }
  try {
    const out = from === 'start' ? fromStart(tmp) : from === 'headings' ? fromHeadings(tmp) : verifyAndMeasure(tmp, readJson(path.join(tmp, 'target.json')), readJson(path.join(tmp, 'db-run.json')));
    if (out === null) return 1;
    process.stdout.write(JSON.stringify(out) + '\n');
    return 0;
  } catch (e) {
    if (e instanceof Stop) { process.stderr.write('理由: ' + e.reason + '\nユーザーが次にすること: ' + e.next + '\n'); return 2; }
    process.stderr.write('理由: 崩れを測れない(' + String(e.message).split('\n')[0] + ')\nユーザーが次にすること: ' + NEXT_CHECK + '\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { splitCommand, failureLine, blocked };
