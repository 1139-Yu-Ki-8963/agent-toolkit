#!/usr/bin/env node
// 目的: 架空の返品の例で、入力の定義、確認の画面、結果の報告の見本を作る
// 引数: <見本のフォルダ>
// 読むもの: assets/表示の名前.json、隣のシナリオのスキルの、情報の項目と決めごとの JSON(run.mjs を通して読む)、assets の言葉の一覧と共通の CSS と JS、references の形のファイル、.tools/node_modules の Ajv、<見本のフォルダ> にすでにある同じ名前のファイル(書く中身と比べる)
// 書くもの: <見本のフォルダ> の 入力の定義.json、入力の定義を確かめる.html、結果の報告.txt(中身の違う同じ名前のファイルがあるときは書かない)。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書けた。1 は作れないか、中身の違うファイルがある。2 は引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SCREEN_NAME } from './definition.mjs';
import { reasonLines } from './definition.mjs';
import { reportText, run } from './run.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const dir = process.argv[2];
if (!dir) {
  console.error(止まる文('見本のフォルダの引数が無い', '見本のフォルダのパスを添えて実行する'));
  process.exit(2);
}
const def = '入力の定義.json';
// 引数のフォルダに本物の定義があっても失わないように、一時フォルダで作り、中身の違うファイルがあるときは書かずに終える
const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'make-sample-'));
try {
  const fix = [{ '直し': '資料を足す', '工程': '結合', '情報': '承認や画面遷移の経路', '種類': '業務の資料', 'パス': '返品/業務フロー.md' }];
  const made = run('新しく作る', def, '', work);
  const fixed = made.code === 0 ? run('直す', def, JSON.stringify(fix), work) : made;
  if (fixed.code !== 0) throw new Error(`見本を作れない(${fixed.lines.join(' / ')})`);
  const files = [...[def, SCREEN_NAME].map((name) => [name, fs.readFileSync(path.join(work, name), 'utf8')]), ['結果の報告.txt', reportText(fixed) + '\n']].map(([name, text]) => [path.join(dir, name), text]);
  const differ = files.filter(([file, text]) => fs.existsSync(file) && fs.readFileSync(file, 'utf8') !== text).map(([file]) => file);
  if (differ.length) throw Object.assign(new Error(`中身の違うファイルがすでにある(${differ.join('、')})`), { next: '空のフォルダのパスを添えて、もう一度実行する' });
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, text] of files) if (!fs.existsSync(file)) fs.writeFileSync(file, text);
} catch (e) {
  console.error(reasonLines(e, e.next ?? '見本のフォルダに書けるかと、言葉の一覧を確かめて、もう一度実行する'));
  process.exitCode = 1;
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
