#!/usr/bin/env node
// 目的: 決まり/まとめ.sql/read-verdicts.sql が、架空の資料から決めた出力と終了コードを出し、合わない入力を見つけるかを確かめる。
// 引数: なし
// 読むもの: なし
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
'use strict';
require('../../../共通/scripts/tests/テストの準備.js');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', '../../共通/scripts/shared', '書き出す.mjs');
const template = path.join(__dirname, '..', '..', 'references', '判定の委任.md');
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'read-verdicts-test-'));
const repo = path.join(tmp, 'repo');
const dir = path.join(tmp, 'work');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push('失敗: ' + message); };
const what = { '--check': 'すること:=確かめる', '--write': 'すること:=書く', '--verify': 'すること:=照らす', '--rewritten': '書き直し:=はい' };
const names = { '--template': '指示:=', '--batch': '組:=' };
const run = (...args) => {
  const list = [];
  for (let i = 0; i < args.length; i += 1) list.push(what[args[i]] || names[args[i]] + args[(i += 1)]);
  return spawnSync(process.execPath, [script, '決まり/まとめ.sql/read-verdicts.sql', ...list, '作業:=' + dir, '根:=' + repo], { encoding: 'utf8' });
};
const good = [
  '記載: r1', '判定: 一致', '重さ: なし', '詳細設計の場所: docs/詳細設計/会員登録処理.md の 2〜2 行目', '詳細設計の照合する語句: メールアドレス', '決定の記録の場所: なし', '決定の記録の照合する語句: なし', '理由: 詳細設計の入力チェックの表に、同じ桁数と必須の決まりがある。',
  '',
  '記載: r2', '判定: 不一致', '重さ: 重大', '詳細設計の場所: docs/詳細設計/会員登録処理.md の 3〜3 行目', '詳細設計の照合する語句: 住所 | 任意', '詳細設計の場所: docs/詳細設計/会員登録処理.md の 2〜3 行目', '詳細設計の照合する語句: 必須', '決定の記録の場所: docs/議事録/1120.md の 1〜1 行目', '決定の記録の照合する語句: 暫定', '理由: 詳細設計では、住所が任意になっている。'
].join('\n') + '\n';

try {
  fs.mkdirSync(path.join(repo, 'docs', '詳細設計'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs', '議事録'), { recursive: true });
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(repo, 'docs', '詳細設計', '会員登録処理.md'), '# 会員登録処理\n| メールアドレス | 必須 | 256 |\n| 住所 | 任意 |\n');
  fs.writeFileSync(path.join(repo, 'docs', '議事録', '1120.md'), '- 住所の必須は暫定とする\n');
  fs.writeFileSync(path.join(dir, '組の一覧.json'), JSON.stringify([{ no: '001', request: '判定の依頼-001.txt', ids: ['r1', 'r2'] }]));
  fs.writeFileSync(path.join(dir, '判定の依頼-001.txt'), '判定の依頼の全文\n');
  fs.writeFileSync(path.join(dir, '記載の一覧.json'), JSON.stringify([{ id: 'r1', state: '切り出せた', reason: '' }, { id: 'r3', state: '判定できない', reason: 'ファイル x がない' }, { id: 'r2', state: '切り出せた', reason: '' }]));

  fs.writeFileSync(path.join(dir, '判定の返り値-001.txt'), '判定者の前置きの文\n\n' + good);
  const ok = run('--check', '--template', template, '--batch', '1');
  check(ok.status === 0 && ok.stdout.includes('外れた箇所: なし'), '正しい返り値が外れなしにならない(' + ok.stdout + ok.stderr + ')');
  check(!fs.existsSync(path.join(dir, '書き直しの依頼-001.txt')), '外れがないのに書き直しの依頼を書く');

  const broken = good.replace('docs/詳細設計/会員登録処理.md の 2〜2', 'docs/詳細設計/会員登録処里.md の 2〜2').replace('判定: 一致', '判定: ほぼ一致').replace('住所 | 任意', '住所 | 必須').replace('暫定', '確定');
  fs.writeFileSync(path.join(dir, '判定の返り値-001.txt'), broken.replace(/\n\n記載: r2[\s\S]*$/, '\n'));
  const bad = run('--check', '--template', template, '--batch', '1');
  check(bad.status === 1, '外れのある返り値の終了コードが 1 でない(' + bad.status + bad.stderr + ')');
  check(bad.stdout.includes('記載 r1 の 詳細設計の場所: パス docs/詳細設計/会員登録処里.md のファイルがリポジトリのフォルダの中にない'), 'パスを書き損じた返り値が外れにならない(' + bad.stdout + ')');
  check(bad.stdout.includes('記載 r1 の 判定: 値が「ほぼ一致」'), '判定の値の外れが出ない');
  check(bad.stdout.includes('記載 r2 の 記載: 塊がない'), '塊のない記載が外れにならない');
  const rewrite = fs.readFileSync(path.join(dir, '書き直しの依頼-001.txt'), 'utf8');
  check(rewrite.startsWith('判定の依頼の全文\n\n前に返した返り値:\n') && rewrite.includes('- 記載 r1 の 判定: 値が「ほぼ一致」(決まり: ') && !rewrite.includes('<外れた箇所の一覧>'), '書き直しの依頼が、依頼と前の返り値と外れた箇所の一覧を並べたものでない');

  fs.writeFileSync(path.join(dir, '判定の返り値-001-書き直し.txt'), broken);
  const again = run('--check', '--template', template, '--batch', '1', '--rewritten');
  check(again.status === 1 && again.stdout.includes('語句「住所 | 必須」が docs/詳細設計/会員登録処理.md の 3〜3 行目 にない') && again.stdout.includes('語句「確定」が'), '語句がその行にない返り値が外れにならない(' + again.stdout + ')');

  fs.writeFileSync(path.join(dir, '判定の返り値-001-書き直し.txt'), good);
  const written = run('--write');
  check(written.status === 0, '--write の終了コードが 0 でない(' + written.stderr + ')');
  const verdicts = JSON.parse(fs.readFileSync(path.join(dir, '判定の結果.json'), 'utf8'));
  check(JSON.stringify(verdicts.map((entry) => [entry.id, entry.verdict, entry.severity])) === JSON.stringify([['r1', '一致', 'なし'], ['r3', '判定できない', 'なし'], ['r2', '不一致', '重大']]), '判定の結果.json が、記載の一覧の順の返り値の判定でない');
  check(verdicts[2].reason === '詳細設計では、住所が任意になっている。' && verdicts[1].reason === 'ファイル x がない', '判定の結果.json の理由が、返り値か記載の一覧の理由のままでない');
  const quotes = JSON.parse(fs.readFileSync(path.join(dir, '判定の引用.json'), 'utf8'));
  check(JSON.stringify(quotes.map((entry) => entry.id)) === JSON.stringify(['r1/詳細設計/1', 'r2/詳細設計/1', 'r2/詳細設計/2', 'r2/決定の記録/1']), '判定の引用.json が、返り値の場所のすべてを持たない');

  fs.writeFileSync(path.join(dir, '引用の場所.json'), JSON.stringify(quotes.concat([{ id: 'x/読めない資料', owner: 'x', kind: '読めない資料', file: 'x' }, { id: 'e1/決定の記録/1', owner: 'e1', kind: '決定の記録', file: 'docs/議事録/1120.md', start: 1, end: 1, phrase: '暫定' }, { id: 'e1/基本設計に無い仕様/1', owner: 'e1', kind: '基本設計に無い仕様', file: 'docs/詳細設計/会員登録処理.md', start: 3, end: 3, phrase: '住所' }])));
  const same = run('--verify');
  check(same.status === 0, '返り値と同じ JSON を --verify が外れとする(' + same.stdout + ')');
  const changed = verdicts.map((entry) => (entry.id === 'r2' ? Object.assign({}, entry, { reason: '詳細設計の住所の扱いが違う。' }) : entry));
  fs.writeFileSync(path.join(dir, '判定の結果.json'), JSON.stringify(changed));
  const differ = run('--verify');
  check(differ.status === 1 && differ.stdout.includes('記載 r2 の reason が返り値と違う'), '理由を変えた写しを --verify が外れとしない(' + differ.stdout + ')');
  fs.writeFileSync(path.join(dir, '判定の結果.json'), JSON.stringify(verdicts));
  fs.writeFileSync(path.join(dir, '引用の場所.json'), JSON.stringify(quotes.map((entry) => Object.assign({}, entry, { file: entry.file.replace('処理', '処里') }))));
  const moved = run('--verify');
  check(moved.status === 1 && moved.stdout.includes('引用の場所.json の詳細設計と決定の記録の場所が、返り値の場所と違う'), 'パスを変えた引用の場所を --verify が外れとしない');

  const noArgs = spawnSync(process.execPath, [script, '決まり/まとめ.sql/read-verdicts.sql'], { encoding: 'utf8' });
  check(noArgs.status === 2, '引数がないときの終了コードが 2 でない');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  process.stdout.write(failures.join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('決まり/まとめ.sql/read-verdicts.sql のテスト: すべて合格\n');
