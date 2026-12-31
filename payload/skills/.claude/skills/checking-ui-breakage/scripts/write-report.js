#!/usr/bin/env node
// 目的: 文の欄を確かめたあとの report.json と photos.json から、崩れの指摘の一覧(findings-list.js。SARIF 2.1.0)と、一覧の版を持つ崩れのレポート(HTMLを作る.mjs と assets/崩れのレポート.json)を一時フォルダに作り、書く先のファイルと比べて compare.json に記録し、どちらも違わないときは、ないファイルだけを書き、違うファイルがあるときは、どちらも書かずに上書きするファイルを出す。--answer overwrite は、一時フォルダに作った 2 つで書く先を上書きする。
// 引数: --tmp <一時フォルダのパス> [--answer overwrite]
// 読むもの: <一時フォルダ>/report.json、photos.json、confirmed-input.json、compare.json と、findings-list.js が読む点検の材料、書く先の 2 つのファイル
// 書くもの: <一時フォルダ>/report.html、<一時フォルダ>/崩れの指摘の一覧.json、<一時フォルダ>/report-line.txt(HTMLを作る.mjs の「書いた:」の行)、<一時フォルダ>/compare.json、<レポートの置き場>/<部品の名前>.崩れのレポート.html と <レポートの置き場>/<部品の名前>.崩れの指摘の一覧.json(書く先にないときと、--answer overwrite のとき)
// 終了コード: 0 は書いたか、中身が同じで書かなかった(標準出力に、ファイルごとの「書いた: <パス>」「変更なし: <パス>」「上書きした: <パス>」のどれか 1 行)。4 は上書きするファイルがある(標準出力に、違うファイルごとの「上書きするファイル: <パス>」の行。書かない)。2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 2 つ以上の step が使う理由: 引数の違い
'use strict';
const スキル = require('../../共通/scripts/スキル.js');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const HERE = __dirname;

const F = require('./findings-list.js');
const { judgeSync, 字を替える } = require('../../共通/scripts/shared/確かめる.mjs');
const { 止まる文 } = require('../../共通/scripts/shared/止まる文.mjs');

// 合否は 決まり/まとめ.sql/write-report.sql が決める。NUL は SQL の字の終わりになり、片方だけのサロゲートは別の字になるので、どの字にもない私用領域の字に替えて渡し、戻った字で元に戻す
function judge(material) {
  const { 替える, 戻す } = 字を替える(material);
  const sent = 替える(material);
  const { 問題: [problem], 出す物 } = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/write-report.sql'), inputs: { 件: { 中身: sent } } });
  // 止めるときは問題の行(理由、直し方、終了)を、ほかは出す物の答えを返す
  return 戻す(problem ?? 出す物.答え);
}

class Stop extends Error {
  constructor(reason, next, code) { super(reason); this.next = next; this.code = code; }
}
// 決まり/まとめ.sql/write-report.sql が止めると決めた行
const stopOf = (p) => new Stop(p.理由, p.直し方, p.終了);

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if ((k !== '--tmp' && k !== '--answer') || argv[i + 1] === undefined) throw new Stop('引数が「--tmp <一時フォルダのパス> [--answer overwrite]」の形でない(' + k + ')。', 'SKILL.md の step の引数のとおりに、もう一度実行する。');
    a[k.slice(2)] = argv[++i];
  }
  if (!a.tmp) throw new Stop('引数 --tmp <一時フォルダのパス> がない。', 'SKILL.md の step の引数のとおりに、もう一度実行する。');
  if (a.answer !== undefined && a.answer !== 'overwrite') throw new Stop('--answer の値が overwrite でない(' + a.answer + ')。', 'SKILL.md の step の引数のとおりに、もう一度実行する。');
  return a;
}

// 標準エラーの最初の行を、中止の理由の括弧に入れるため。
const firstLine = (s) => String(s || '').split('\n').find((l) => l.trim()) || '標準エラーなし';

function reportPathOf(tmp) {
  let inp;
  try { inp = JSON.parse(fs.readFileSync(path.join(tmp, 'confirmed-input.json'), 'utf8')); }
  catch (e) {
    throw stopOf(judge({ 種: '読み', 道: path.join(tmp, 'confirmed-input.json'), 誤り: firstLine(e.message) }));
  }
  return { dir: inp['レポートの置き場'], file: String(inp['レポートの置き場']).replace(/\/+$/, '') + '/' + inp['部品の名前'] + '.崩れのレポート.html', list: String(inp['レポートの置き場']).replace(/\/+$/, '') + '/' + inp['部品の名前'] + '.崩れの指摘の一覧.json' };
}

function copy(from, to, dir) {
  try {
    fs.mkdirSync(path.dirname(path.resolve(to)), { recursive: true });
    fs.copyFileSync(from, path.resolve(to));
  } catch (e) { throw new Stop(to + ' を書けない。', dir + ' のフォルダの権限を確かめてから、もう一度実行する。'); }
}

// 書く中身 from と書く先 to を比べ、結果(書く先がない「なし」、バイト列が同じ「同じ」、違う「違う」)を compare.json に記録する
function recordCompare(tmp, name, to, from) {
  const content = fs.readFileSync(from), file = path.join(tmp, 'compare.json');
  const exists = fs.existsSync(to), isFile = exists && fs.statSync(to).isFile();
  const { 理由, 結果: result } = judge({ 種: '比べ', 道: to, ある: exists, ファイル: isFile, 同じ: isFile && content.equals(fs.readFileSync(to)) });
  if (理由) throw new Error(理由);
  const cmp = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  cmp[name] = (cmp[name] || []).filter((e) => e.path !== to).concat({ path: to, writePath: from, result, change: '新しく書く' });
  fs.writeFileSync(file, JSON.stringify(cmp, null, 2) + '\n');
  return result;
}

function run(argv) {
  const a = parseArgs(argv);
  const tmp = a.tmp;
  const html = path.join(tmp, 'report.html');
  const report = reportPathOf(tmp);
  const listFile = path.join(tmp, '崩れの指摘の一覧.json');
  const outputs = [['崩れのレポート', html, report.file], ['崩れの指摘の一覧', listFile, report.list]];
  if (a.answer === 'overwrite') {
    for (const [, from, to] of outputs) copy(from, to, report.dir);
    return { code: 0, out: outputs.map(([, , to]) => '上書きした: ' + to + '\n').join('') };
  }
  // レポートの選ぶ画面が一覧の版(一覧のバイトの sha256)を持つので、一覧を先に作る
  try { fs.writeFileSync(listFile, JSON.stringify(F.build(tmp, process.cwd()), null, 2) + '\n'); }
  catch (e) { throw new Stop('崩れの指摘の一覧を作れない(' + firstLine(e.message) + ')。', '標準エラーの理由を確かめてから、もう一度実行する。'); }
  const r = spawnSync(process.execPath, [path.join(HERE, '../../共通/scripts/shared', 'HTMLを作る.mjs'), path.join(HERE, '..', 'assets', '崩れのレポート.json'), path.join(tmp, 'report.json'), html, 'photos=' + path.join(tmp, 'photos.json'), 'list=' + listFile, 'place:=' + report.list, '--yes'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Stop('崩れのレポートを作れない(' + firstLine(r.stderr) + ')。', '標準エラーの理由を確かめてから、もう一度実行する。');
  fs.writeFileSync(path.join(tmp, 'report-line.txt'), r.stdout.split('\n').find((l) => l.startsWith('書いた:')) + '\n');
  // 片方だけが新しくならないように、2 つとも比べ終わってから書くため。
  const results = outputs.map(([name, from, to]) => {
    try { return { from, to, result: recordCompare(tmp, name, to, from) }; }
    catch (e) { throw stopOf(judge({ 種: '比べの失敗', 道: to, 元: from, 誤り: firstLine(e.message) })); }
  });
  const verdict = judge({ 種: '書く', 結果: results.map(({ to, result }) => ({ to, result })) });
  // 終了 0 のときの行は、results と同じ順に並ぶ
  return { code: verdict.終了, out: verdict.行.map((line, i) => {
    if (line.写す) copy(results[i].from, results[i].to, report.dir);
    return line.行 + '\n';
  }).join('') };
}

function main(argv) {
  try {
    const r = run(argv);
    process.stdout.write(r.out);
    return r.code;
  } catch (e) {
    const next = e instanceof Stop ? e.next : '標準エラーの理由を確かめてから、もう一度実行する。';
    process.stderr.write(`${止まる文(e.message, next)}\n`);
    return e instanceof Stop ? e.code ?? 2 : 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { run, recordCompare };
