#!/usr/bin/env node
// 目的: このスキルが改造したプロジェクトが持つ部品(定義 assets/e2e-layout.json で、このスキルに作るか書き換えるの扱いがある置き場の部品。lib/auth.setup.e2e.ts、lib/services/ の下、lib/fixtures.ts、lib/<部品>.ts)が、頭に持ち主の行を残しているかを確かめ、info/準備情報.json の欄「プロジェクトが持つ部品」の、その件の wrote と lastCheck を書き換える(step 3-17、3-19、5-18、5-20)
// 引数: "<e2e のフォルダ>" "<部品のパス(e2e のフォルダからの相対)>" "<何を調べて書いたかの 1 行>" "<最後に確かめた結果。合格、不合格: <理由>、未確認のどれか>"
// 読むもの: <e2e のフォルダ>/<部品のパス> の頭の 5 行、<e2e のフォルダ>/info/準備情報.json、定義 assets/e2e-layout.json(check-triage-results.mjs の writable で読む)
// 書くもの: <e2e のフォルダ>/info/準備情報.json(欄「プロジェクトが持つ部品」の、その件だけ。件がないときは、雛形を「なし」、版を「なし」にして末尾に足す)
// 終了コード: 0 は書けた、1 は部品が持ち主の行を持たないか、プロジェクトが持つ部品の置き場にない(書かない)、2 は引数の誤りか、読めないか、準備情報が JSON でない
import fs from 'node:fs';
import path from 'node:path';
import { layout, e2ePath } from './e2e-layout.mjs';
import { writable } from './check-triage-results.mjs';

// 持ち主の行は、定義 assets/e2e-layout.json の projectHeader の 2 行目「// プロジェクトが持つ。スキルは上書きしない」とする。
const OWNER_LINE = layout.projectHeader[1];
const KEY = 'プロジェクトが持つ部品';
const stop = (code, m) => { console.error(m); process.exit(code); };
const [dir, file, wrote, lastCheck] = process.argv.slice(2);
if (process.argv.length !== 6 || !wrote.trim()) stop(2, '使い方: node scripts/update-project-parts.mjs "<e2e のフォルダ>" "<部品のパス>" "<何を調べて書いたかの 1 行>" "<合格、不合格: <理由>、未確認のどれか>"');
// 最後に確かめた結果は、lastCheck に書ける 3 つの形(合格、未確認、「不合格: <理由>」)だけを受ける。
if (!/^(合格|未確認|不合格: \S.*)$/.test(lastCheck)) stop(2, `最後に確かめた結果 ${lastCheck} が「合格」「不合格: <理由>」「未確認」のどれでもない。値を直して実行してください。`);
// 部品のパスが、定義で持ち主がプロジェクトで、このスキルに作るか書き換えるの扱いがある置き場に当たるかを見る。
// 当てる置き場は、check-triage-results.mjs の writable と同じく、いちばん細かい置き場とする(lib/data.ts は lib/<部品>.ts でなく lib/data.ts の置き場。.. を持つパスは当てない)。
const owned = writable(file, true);
if (!owned) stop(1, `${file} は、定義 assets/e2e-layout.json で、持ち主がプロジェクトで、このスキルに作るか書き換えるの扱いがある置き場にない。このスキルが改造してよい部品のパスを渡してください。`);
const full = path.join(dir, file);
let head;
// 持ち主の行は部品の頭の 5 行に置く決まりなので、頭の 5 行だけを見る。
try { head = fs.readFileSync(full, 'utf8').split('\n').slice(0, 5); } catch { stop(2, `${full} を読めない。部品のパスを確かめてください。`); }
if (!head.some((l) => l.trim() === OWNER_LINE)) stop(1, `${full} の頭の 5 行に「${OWNER_LINE}」がない。改造するときも、この行を残してください。`);
const info = e2ePath(dir, 'info/準備情報.json');
let json;
try { json = JSON.parse(fs.readFileSync(info, 'utf8')); } catch { stop(2, `${info} を JSON として読めない。setting-up-e2e-test-harness で準備情報を作り直してください。`); }
// 欄がないか配列でないときは、空の配列にして、件を足せるようにする。
const list = Array.isArray(json[KEY]) ? json[KEY] : (json[KEY] = []);
let item = list.find((x) => x.file === file);
if (!item) list.push((item = { file, template: 'なし', version: 'なし', wrote: '', lastCheck: '' }));
item.wrote = wrote.trim();
item.lastCheck = lastCheck;
// 人が読めるように、字下げ 2 の JSON に末尾の改行を付けて書く。
fs.writeFileSync(info, JSON.stringify(json, null, 2) + '\n');
console.log(`${info}: ${file} の wrote と lastCheck を書いた`);
