#!/usr/bin/env node
// 目的: 文の欄を確かめたあとの report.json と photos.json から、崩れのレポートを一時フォルダに作り(render-report.js)、書く先の崩れのレポートと比べて compare.json に記録し(texts-for-user.js record-compare)、書く先にないときは書き、中身が同じときは書かず、中身が違うときは書かずに上書きするファイルを出す。--answer overwrite は、一時フォルダに作った崩れのレポートで書く先を上書きする。
// 引数: --tmp <一時フォルダのパス> [--answer overwrite]
// 読むもの: <一時フォルダ>/report.json、photos.json、confirmed-input.json(レポートの置き場と部品の名前)、compare.json、書く先の崩れのレポート
// 書くもの: <一時フォルダ>/report.html、<一時フォルダ>/report-line.txt(render-report.js の「書いた:」の行)、<一時フォルダ>/compare.json、<レポートの置き場>/<部品の名前>.崩れのレポート.html(書く先にないときと、--answer overwrite のとき)
// 終了コード: 0 は書いたか、中身が同じで書かなかった(標準出力に「書いた: <パス>」「変更なし: <パス>」「上書きした: <パス>」のどれか 1 行)。3 は上書きするファイルがある(標準出力に「上書きするファイル: <パス>」の 1 行。書かない)。2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const HERE = __dirname;

class Stop extends Error {
  constructor(reason, next) { super(reason); this.next = next; }
}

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
  catch (e) { throw new Stop(path.join(tmp, 'confirmed-input.json') + ' を読めない(' + firstLine(e.message) + ')。', 'OS の一時フォルダを読めるかを確かめてから、もう一度実行する。'); }
  // texts-for-user.js の reportPath と同じく、末尾の / を除いて / 区切りでつなぐため。
  return { dir: inp['レポートの置き場'], file: String(inp['レポートの置き場']).replace(/\/+$/, '') + '/' + inp['部品の名前'] + '.崩れのレポート.html' };
}

function copy(from, to, dir) {
  try {
    fs.mkdirSync(path.dirname(path.resolve(to)), { recursive: true });
    fs.copyFileSync(from, path.resolve(to));
  } catch (e) { throw new Stop(to + ' を書けない。', dir + ' のフォルダの権限を確かめてから、もう一度実行する。'); }
}

function run(argv) {
  const a = parseArgs(argv);
  const tmp = a.tmp;
  const html = path.join(tmp, 'report.html');
  const report = reportPathOf(tmp);
  if (a.answer === 'overwrite') {
    copy(html, report.file, report.dir);
    return { code: 0, out: '上書きした: ' + report.file + '\n' };
  }
  const r = spawnSync(process.execPath, [path.join(HERE, 'render-report.js'), path.join(tmp, 'report.json'), path.join(tmp, 'photos.json'), html], { encoding: 'utf8' });
  if (r.status !== 0) throw new Stop('崩れのレポートを作れない(' + firstLine(r.stderr) + ')。', '標準エラーの理由を確かめてから、もう一度実行する。');
  fs.writeFileSync(path.join(tmp, 'report-line.txt'), r.stdout.split('\n').find((l) => l.startsWith('書いた:')) + '\n');
  const c = spawnSync(process.execPath, [path.join(HERE, 'texts-for-user.js'), 'record-compare', '--tmp', tmp, '--output', '崩れのレポート', '--path', report.file, '--write', html], { encoding: 'utf8' });
  if (c.status !== 0) throw new Stop(report.file + ' と ' + html + ' を比べられない(' + firstLine(c.stderr) + ')。', '標準エラーの理由を確かめ、そのファイルの権限を確かめてから、もう一度実行する。');
  const result = c.stdout.trim();
  if (result === '違う') return { code: 3, out: '上書きするファイル: ' + report.file + '\n' };
  if (result === '同じ') return { code: 0, out: '変更なし: ' + report.file + '\n' };
  copy(html, report.file, report.dir);
  return { code: 0, out: '書いた: ' + report.file + '\n' };
}

function main(argv) {
  try {
    const r = run(argv);
    process.stdout.write(r.out);
    return r.code;
  } catch (e) {
    const next = e instanceof Stop ? e.next : '標準エラーの理由を確かめてから、もう一度実行する。';
    process.stderr.write('理由: ' + e.message + '\nユーザーが次にすること: ' + next + '\n');
    return 2;
  }
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { run };
