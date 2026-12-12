#!/usr/bin/env node
// 目的: DB の道の準備の記入 kit.json と kit-db.json を、make-db-tests.js で確かめて点検のテストを書く(--plan がないとき)か、テスト用の DB に入れる行の計画 db-plan.json を書く(--plan のとき)。make-db-tests.js の結果を、step の行き先の終了コードにそろえ、--plan で計画が書けたときは、行を入れる前の確認の文面を標準出力に出す。
// 引数: --tmp <一時フォルダ> [--kit <準備の一式のフォルダ>(ないときは <一時フォルダ>/target.json の kitDir)] [--plan]
// 読むもの: <一時フォルダ>/target.json(--kit がないとき)、make-db-tests.js が読むもの(<一時フォルダ> の kit.json、kit-db.json、items.json、values.json ほか)。--plan のときは texts-for-user.js db-confirm が読む <一時フォルダ>/db-plan.json
// 書くもの: make-db-tests.js が書くもの(--plan がないときは <準備の一式のフォルダ>/work/worst-case/ の 8 ファイルと <一時フォルダ>/db-run.json、--plan のときは <一時フォルダ>/db-plan.json)。終了コード 2 で止まるときは、make-db-tests.js --clean で <準備の一式のフォルダ>/work/worst-case/ を消す。標準出力は、終了コード 1 と 4 のときは make-db-tests.js の行(「外れ:」「進展なし:」「回す: 調べて合わせる」「理由:」「決まらない:」)、--plan で終了コード 0 のときは見出し「テスト用の DB に入れる行」の文面
// 終了コード: 0 は合格、1 は直せる外れ(「外れ:」の行。2 回直しても外れたときは「進展なし:」の行も)、4 は調べて合わせるに回す(「回す: 調べて合わせる」と「理由:」の行)、2 は中止(標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)か呼び出しの誤り
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const USAGE = '使い方: node check-db-kit.js --tmp <一時フォルダ> [--kit <準備の一式のフォルダ>] [--plan]\n理由: check-db-kit.js の引数の形が違う。\nユーザーが次にすること: SKILL.md の step のコマンドの形で実行し直す。\n';
const run = (name, args) => spawnSync(process.execPath, [path.join(__dirname, name), ...args], { encoding: 'utf8' });

function main(argv) {
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--plan') opt.plan = true;
    else if ((argv[i] === '--tmp' || argv[i] === '--kit') && argv[i + 1] !== undefined && opt[argv[i]] === undefined) opt[argv[i]] = argv[++i];
    else { process.stderr.write(USAGE); return 2; }
  }
  if (!opt['--tmp']) { process.stderr.write(USAGE); return 2; }
  // --kit がないときは、step が準備の一式のフォルダを書かずに済むよう、一時フォルダの target.json の kitDir を使う。
  if (!opt['--kit']) {
    try { opt['--kit'] = JSON.parse(fs.readFileSync(path.join(opt['--tmp'], 'target.json'), 'utf8')).kitDir; } catch (e) { opt['--kit'] = undefined; }
    if (typeof opt['--kit'] !== 'string' || opt['--kit'] === '' || opt['--kit'] === 'なし') { process.stderr.write('理由: target.json に準備の一式のフォルダ kitDir がない(' + path.join(opt['--tmp'], 'target.json') + ')\nユーザーが次にすること: 理由の行が挙げたファイルを確かめてから、もう一度実行する\n'); return 2; }
  }
  const r = run('make-db-tests.js', (opt.plan ? ['--plan-only'] : []).concat(['--tmp', opt['--tmp'], '--kit', opt['--kit']]));
  // 調べて合わせるに回す止まり方は、make-db-tests.js が終了コード 4(決まらない)か、終了コード 0 と「回す:」の行(目印の列も主キーの控えも使えない)で返すので、4 にそろえる。
  if (r.status === 4 || (r.status === 0 && /^回す: 調べて合わせる$/m.test(r.stdout))) { process.stdout.write(r.stdout); return 4; }
  if (r.status === 0 && /^(外れ|進展なし): /m.test(r.stdout)) { process.stdout.write(r.stdout); return 1; }
  // 中止するときに、4-2 で書いた work/worst-case/ を残さないため。make-db-tests.js が消したあとでも、--clean は何もせずに終わる。
  const clean = () => run('make-db-tests.js', ['--clean', '--kit', opt['--kit']]);
  if (r.status !== 0) {
    clean();
    process.stderr.write(r.stderr);
    // make-db-tests.js が理由の行を出さない呼び出しの誤りのときも、中止の表示に写す 2 行を出すため。
    if (!/^理由: /m.test(r.stderr)) process.stderr.write('理由: ' + (opt.plan ? 'テスト用の DB に入れる行の計画を書けない' : '点検用の設定とテストを書けない') + '(' + (r.stderr.split('\n')[0] || '終了コード ' + r.status) + ')\nユーザーが次にすること: 理由の行が挙げたことを確かめてから、もう一度実行する\n');
    return 2;
  }
  if (!opt.plan) return 0;
  const t = run('texts-for-user.js', ['db-confirm', '--tmp', opt['--tmp']]);
  if (t.status !== 0) {
    clean();
    process.stderr.write('理由: テスト用の DB に入れる行の確認の文面を作れない(' + (t.stderr.split('\n')[0] || '終了コード ' + t.status) + ')\nユーザーが次にすること: 理由の行が挙げたことを確かめてから、もう一度実行する\n');
    return 2;
  }
  // 確認の質問の文は、SKILL.md の確認の step が持つので、空行の前の、入れる行の見出しと箇条書きだけを出す。
  process.stdout.write(t.stdout.split('\n\n')[0] + '\n');
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { main };
