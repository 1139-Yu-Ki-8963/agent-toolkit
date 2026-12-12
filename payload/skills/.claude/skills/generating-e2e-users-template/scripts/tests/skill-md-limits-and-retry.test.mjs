#!/usr/bin/env node
// 目的: SKILL.md が、読むファイルの上限(件数と大きさが list-account-files.mjs の上限と同じ)と、step 3-2 で一覧の全文を一時フォルダに書かせて要約を読む形と、step 3-3 で出力を一時フォルダの複数のファイルに分けて書かせて 1 つずつ最後の行まで読み、一部を読まずに先へ進まない手順と、step 3-7 で要約を表と列の一覧として受け取る手順と、スクリプトの出力を自前のコマンドで絞らない全体の決まりと、依頼の文をユーザー確認の回答とみなさない全体の決まりと、新しい依頼としてやり直すときに step 3-2 と 3-3 を省かず記憶から結果を書かない全体の決まりと、選択肢を提示するツールがないときに中止しない形と、回答を待つ表示の一時フォルダのパスと、止まったセッションの続きを一時フォルダから再開する手順と、step 3-9 の集めた ID での絞り直しを持つかを、文の有無で確かめる。
// 引数: なし
// 読むもの: スキルのフォルダの SKILL.md と assets/進め役/流れ.md と assets/guide/構成.md、1 つ上の list-account-files.mjs
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_READ_BYTES, MAX_READ_FILES } from '../list-account-files.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const text = fs.readFileSync(path.join(here, '..', '..', 'SKILL.md'), 'utf8');
// SKILL.md から移した step と表は、流れ.md と構成.md と表示の型にあるので、合わせて読む
const read = (...p) => fs.readFileSync(path.join(here, '..', '..', ...p), 'utf8');
const flow = read('assets', '進め役', '流れ.md');
const layout = read('assets', 'guide', '構成.md');
const all = `${text}\n${flow}`;
// 「### step <番号> 」の見出しから、次の「### 」か「## 」の見出しの前までを、その step の文とする(SKILL.md か流れ.md)
const stepText = (no) => {
  const start = all.indexOf(`### step ${no} `);
  assert.ok(start >= 0, `step ${no} の見出しがある`);
  const rest = all.slice(start + 1);
  const end = rest.search(/\n#{2,3} /);
  return end < 0 ? rest : rest.slice(0, end);
};
const overview = text.slice(text.indexOf('## 全体像'), text.indexOf('### 開始時の入力'));

// 点 1: 読むファイルの上限を、スクリプトと同じ値で書く
assert.equal(MAX_READ_FILES, 30, 'スクリプトの読むファイルの件数の上限は 30');
assert.equal(MAX_READ_BYTES, 300 * 1024, 'スクリプトの読む大きさの上限は 300 KB');
assert.ok(text.includes(`読むのは ${MAX_READ_FILES} 件と 300 KB までで、超えるときは、アカウントの行らしさの点数が 3 以上のファイルを、点数の高い順に上限まで読む`), '開始時の入力が、読むファイルの上限と、超えたときの選び方を持つ');
assert.ok(stepText('3-3').includes('read-masked.mjs" --out "<一時フォルダのパス>"') && stepText('3-3').includes('ファイルを読むツールで 1 つずつ最後の行まで読み'), 'step 3-3 が、出力を一時フォルダの複数のファイルに分けて書かせ、1 つずつ最後の行まで読む手順を持つ');
assert.ok(layout.includes('| 伏せて読んだ中身のファイル | `<一時フォルダのパス>/伏せて読んだ中身-<3 桁の番号>.txt`'), '中間成果物の表が、伏せて読んだ中身のファイルの行を持つ');
assert.ok(stepText('3-7').includes('を「表と列の一覧」として受け取る') && stepText('3-7').includes('要約の columnsOmitted が true のとき') && stepText('3-7').includes('nameFiles のファイルを、ファイルを読むツールで 1 つずつ最後の行まで読んで表を選び') && stepText('3-7').includes('read-db-catalog.mjs" --tables'), 'step 3-7 が、要約を表と列の一覧として受け取り、columnsOmitted のときと候補の外の表は、表の名前の一覧から選んだ表の列の名前を --tables で得る手順を持つ');
assert.ok(overview.includes('実行者は、依頼の文を、ユーザー確認の step の回答とみなさない。回答を待てないとき(サブエージェントとして動き、ターンを終えると呼び出し元へ戻るとき)は、質問と選択肢と一時フォルダの 1 行を最後の報告に書いて止まる。'), '全体の決まりが、依頼の文をユーザー確認の回答とみなさない文を持つ');
// 点 2: 長い出力は一時フォルダに書かせ、要約を読む
assert.ok(stepText('3-2').includes('--out "<一時フォルダのパス>"') && stepText('3-2').includes('標準出力の要約の JSON の files の一覧'), 'step 3-2 が、一覧の全文を一時フォルダに書かせ、要約の files を使う');
assert.ok(layout.includes('| 読むファイルの一覧の全文 | `<一時フォルダのパス>/読むファイルの一覧.json`'), '中間成果物の表が、読むファイルの一覧の全文の行を持つ');
assert.ok(overview.includes('スクリプトの出力を、自前のコマンド(`node -e`、`grep`、`wc`、出力をファイルに書くコマンド)で絞ったり数えたりせず'), '全体の決まりが、スクリプトの出力を自前のコマンドで絞らない文を持つ');
// 点 3: 中止のあとのやり直しで、step 3-2 と 3-3 を省かず、記憶から結果を書かない
assert.ok(overview.includes('step 1-1 から順に行い、step 3-2 と 3-3 を省かず、前の実行の記憶から集めたアカウントの結果を書かずに'), '全体の決まりが、やり直しの手順を持つ');
assert.ok(overview.includes('前の実行で受けた答えは、その問いの step で、会話にある回答として使う'), '全体の決まりが、やり直しで前の答えを使う文を持つ');
assert.ok(!overview.includes('を聞けない。'), '選択肢を提示するツールがないときに中止する文を持たない(全スキル共通の決まりのとおり回答を待つ)');
assert.ok(overview.includes('「一時フォルダ: <一時フォルダのパス>(この step: step <番号>)」'), '回答を待つ表示が、一時フォルダのパスと step の番号を持つ');
assert.ok(overview.includes('step 3-1 から 3-10 を行わずに') && overview.includes('受けた step が 4-1 なら step 4-1 から、5-3 なら step 5-1 から進み'), '止まったセッションの続きを、一時フォルダから再開する手順を持つ');
assert.ok(read('scripts', 'read-db-users.mjs').split('\n').find((l) => l.startsWith('// 目的: ')).includes('その ID だけを ID の列で絞る条件(IN とプレースホルダ)を自動で付けて、ID を 500 件ずつに分けて読み直し'), 'step 3-9 で実行する read-db-users.mjs の頭の説明が、集めた ID で絞って読み直すことを持つ');
console.log('skill-md-limits-and-retry.test.mjs: すべて合格');
