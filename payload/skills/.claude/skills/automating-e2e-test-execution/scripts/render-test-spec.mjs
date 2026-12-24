#!/usr/bin/env node
// 目的: 結果入りのテストケースの JSON から、結果入りのテスト仕様書の HTML を reports/テスト仕様書-<工程>-<番号>.html に書く(step 6-2)。HTML を作る処理は、designing-black-box-test-cases と同じ字の render-html.js が行う
// 引数: <工程> "<結果入りのテストケースの JSON のパス>"(<e2e のフォルダ> をカレントのフォルダにして実行する。JSON のパスは、step 6-1 の標準出力の 1 行目。ファイルの名前は テストケース-結果-<番号>.json)
// 読むもの: 結果入りのテストケースの JSON(render-html.js が読む)。テストのときだけ、環境変数 AUTOMATING_E2E_TEST_EXECUTION_RENDER_HTML で、実行する render-html.js のパスを差し替える
// 書くもの: reports/テスト仕様書-<工程>-<番号>.html(番号は JSON の名前の番号。同じ名前のファイルがあるときは、上書きせずに止まる)。標準出力の 1 行目に書いた HTML の相対パスを出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す
// 終了コード: 0 は書けた。1 は同じ名前の HTML があるか、render-html.js が失敗したか、書いた HTML が空。2 は呼び出しの誤りか、JSON の名前が決まった形でないか、JSON がない
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { e2ePath } from './e2e-layout.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [stage, json, ...extra] = process.argv.slice(2);
// 工程の名前が . で始まるか区切りの / や \ を持つときに、呼び出しの誤りとして止めるため
if (!stage || !json || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) {
  stop(2, '結果入りのテスト仕様書を書くスクリプトの呼び出しが誤っている(引数が <工程> と "<結果入りのテストケースの JSON のパス>" の 2 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/render-test-spec.mjs" <工程> "<結果入りのテストケースの JSON のパス>" を、<e2e のフォルダ> をカレントのフォルダにして、もう一度実行する。');
}
// 結果入りの JSON の名前から番号を取り出し、名前の形も確かめるため
const num = path.basename(json).match(/^テストケース-結果-(\d+)\.json$/)?.[1];
if (!num) stop(2, `${json} の名前が テストケース-結果-<番号>.json の形でない。`, 'step 6-1 の標準出力の 1 行目のパスを渡して、もう一度実行する。');
if (!fs.existsSync(json)) stop(2, `${json} がない。`, 'step 6-1 を実行して結果入りのテストケースの JSON を書いてから、もう一度実行する。');
const html = e2ePath('.', 'reports/テスト仕様書-<工程>-<番号>.html', { 工程: stage, 番号: num });
if (fs.existsSync(html)) stop(1, `${html} が既にある(上書きしない)。`, '残したいファイルを別の場所に写すか消してから、もう一度依頼する。');
const render = process.env.AUTOMATING_E2E_TEST_EXECUTION_RENDER_HTML || path.join(HERE, 'render-html.js');
fs.mkdirSync(path.dirname(html), { recursive: true });
const r = spawnSync(process.execPath, [render, json, html], { encoding: 'utf8' });
if (r.status !== 0) stop(1, `render-html.js が終了コード ${r.status} で終わった(${(r.stderr || r.stdout || '').split('\n').find(Boolean) ?? '出力なし'})。`, 'テストケースの JSON を scripts/check-test-cases-json.js で確かめて直してから、もう一度依頼する。');
if (!fs.existsSync(html) || fs.statSync(html).size === 0) stop(1, `${html} が書かれていないか空。`, 'render-html.js の出力を確かめてから、もう一度依頼する。');
console.log(html);
