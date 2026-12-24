#!/usr/bin/env node
// 目的: step 6-5 で、決定の記録の書き出しの結果(値と部品と規則と入れなかった決まりの件数、書いた状態、次の依頼の案内)の 3 行を作って標準出力に出す。表示の行の決まりは assets/手順の進め方/結果の表示.md
// 引数: "<決定の記録のパス>" --status <新しく書いた|上書きした|変更なし>(パスは、チャットに出す形で渡す)
// 読むもの: 引数の決定の記録、references/DESIGN.mdの決定の記録.schema.json(check-data.mjs 経由)
// 書くもの: 標準出力に表示の 3 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は表示を出した。2 は呼び出しの誤りか、決定の記録を読めない
import fs from 'node:fs';
import { FORMS, shapeLines } from './check-data.mjs';
import { parseRecord } from './decision-record.mjs';

const STATUS = ['新しく書いた', '上書きした', '変更なし'];
const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const [file, flag, status, extra] = process.argv.slice(2);
if (!file || flag !== '--status' || !STATUS.includes(status) || extra !== undefined) stop('show-result.mjs の引数が、決定の記録のパスと --status <新しく書いた|上書きした|変更なし> の形でない。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" "<決定の記録のパス>" --status <新しく書いた|上書きした|変更なし> の形で、もう一度実行する。');
// 決定の記録は、読む直前に、形のファイルで確かめる。
const bad = shapeLines(FORMS.record, file);
if (bad.length > 0) stop(`決定の記録 ${file} が、形のファイルと合わない(${bad.slice(0, 5).join('。')})。`, '決定の記録のパスを確かめてから、もう一度実行する。');
let rec;
try { rec = parseRecord(fs.readFileSync(file, 'utf8')); } catch (e) { stop(`決定の記録 ${file} を読めない(${e.code ?? e.message})。`, '決定の記録のパスを確かめてから、もう一度実行する。'); }
const first = {
  新しく書いた: '決定の記録を新しく書きました。',
  上書きした: '決定の記録を上書きしました。',
  変更なし: '決定の記録は、今の選択から変わる箇所がなく、書き換えませんでした。',
}[status];
console.log([
  `${first}値 ${rec.values.length} 件、部品 ${rec.parts.length} 件${rec.looks.length > 0 ? `、画面に出た見た目 ${rec.looks.length} 件` : ''}、規則 ${rec.rules.length} 件、入れなかった決まり ${rec.excluded.length} 件です。決定の記録: ${file}`,
  `規則の出典: ${rec.sources.filter((s) => s.state !== '決定の記録').length} 件(新規 ${rec.sources.filter((s) => s.state === '新規').length} 件、版更新 ${rec.sources.filter((s) => s.state === '版更新').length} 件、作り直さない ${rec.sources.filter((s) => s.state === '作り直さない').length} 件、雛形を使う ${rec.sources.filter((s) => s.state === '雛形を使う').length} 件)`,
  '次は、generating-design-md-and-system-html で、この決定の記録から DESIGN.md とデザインシステムの HTML を作れます。',
].join('\n'));
