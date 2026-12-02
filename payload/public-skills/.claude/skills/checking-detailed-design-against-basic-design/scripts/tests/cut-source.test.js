#!/usr/bin/env node
// cut-source.js のテスト。記載の場所の JSON と、ほかのキー(owner と kind)を持つ場所の JSON を切り出す場合を確かめる。一時ファイルは TMPDIR の下(なければ /tmp)に作り、終了時に消す。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'cut-source.js');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'cut-source-test-'));
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };

try {
  fs.mkdirSync(path.join(tmp, 'docs'));
  fs.writeFileSync(path.join(tmp, 'docs', '会員登録.md'), '# 会員登録\n| 項目 | 必須 |\n| メールアドレス | はい |\n| 氏名 <姓> & "名" | はい |\n');
  const places = [
    { id: 'a', viewpoint: 'v1', file: 'docs/会員登録.md', start: 3, end: 3, phrase: 'メールアドレス' },
    { id: 'b', viewpoint: 'v1', file: 'docs/会員登録.md', start: 3, end: 4, phrase: '氏名 <姓> & "名"' },
    { id: 'c', viewpoint: 'v1', file: 'docs/会員登録.md', start: 2, end: 2, phrase: 'パスワード' },
    { id: 'd', viewpoint: 'v1', file: 'docs/会員登録.md', start: 4, end: 9, phrase: '氏名' },
    { id: 'e', viewpoint: 'v1', file: 'docs/ない.md', start: 1, end: 1, phrase: '氏名' },
    { id: 'f/決定の記録', owner: 'f', kind: '決定の記録', file: 'docs/会員登録.md', start: 1, end: 1, phrase: '会員登録' }
  ];
  fs.writeFileSync(path.join(tmp, 'in.json'), JSON.stringify(places));
  const run = spawnSync(process.execPath, [script, '--base', tmp, '--in', path.join(tmp, 'in.json'), '--out', path.join(tmp, 'out.json')], { encoding: 'utf8' });
  check(run.status === 0, '正しい呼び出しの終了コードが 0 でない(' + run.status + ')');
  const out = JSON.parse(fs.readFileSync(path.join(tmp, 'out.json'), 'utf8'));
  check(out.length === 6, '出力の件数が 6 件でない');
  check(out[0].state === '切り出せた' && out[0].text === '| メールアドレス | はい |', '1 行の切り出しが原文と違う');
  check(out[1].state === '切り出せた' && out[1].text === '| メールアドレス | はい |\n| 氏名 <姓> & "名" | はい |', '2 行の切り出しが原文と違う');
  check(out[2].state === '判定できない' && out[2].text === '' && out[2].reason.includes('パスワード'), '語句がない件が「判定できない」にならない');
  check(out[3].state === '判定できない' && out[3].reason.includes('ファイルの外'), '範囲の外の件が「判定できない」にならない');
  check(out[4].state === '判定できない' && out[4].reason.includes('がない'), 'ファイルがない件が「判定できない」にならない');
  check(out[5].state === '切り出せた' && out[5].owner === 'f' && out[5].kind === '決定の記録' && out[5].text === '# 会員登録', '引用の場所の件が owner と kind を持ったまま切り出されない');
  const noArgs = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  check(noArgs.status === 2, '引数がないときの終了コードが 2 でない');
  fs.writeFileSync(path.join(tmp, 'broken.json'), '{');
  const broken = spawnSync(process.execPath, [script, '--base', tmp, '--in', path.join(tmp, 'broken.json'), '--out', path.join(tmp, 'x.json')], { encoding: 'utf8' });
  check(broken.status === 2, '壊れた JSON のときの終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('cut-source.js のテスト: すべて合格\n');
