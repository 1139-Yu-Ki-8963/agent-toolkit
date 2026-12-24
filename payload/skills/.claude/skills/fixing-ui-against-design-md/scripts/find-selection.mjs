#!/usr/bin/env node
// 目的: 指摘の一覧のフォルダから、直す対象の一覧(回の数が最も大きい調べ直し-<回>/調べ直しの結果.json か、なければ 指摘の一覧.json)と同じフォルダの 直す指摘の選択.json を探し、読む直前に共通の確かめ(形と、承認の番号と指紋と規則が、一覧の同じ 1 件の指摘を指すこと)を行い、スクリプトが書き(欄「選んだもの」を持ち)、すべての件が指紋と規則を持ち、一覧の版が今の一覧と合う最後の承認があるかを確かめる(step 2-2)。前の HTML が保存した形の承認(欄「選んだもの」がない)と、番号だけの前の形の承認と、一覧の版が合わない承認と、番号が指紋か規則と食い違う承認は使わず、記録を変えずに、使わない理由を出す
// 引数: "<指摘の一覧のフォルダ>"
// 読むもの: <指摘の一覧のフォルダ> の直下のフォルダの名前、直す対象の一覧の JSON、同じフォルダの 直す指摘の選択.json、references/直す指摘の選択.schema.json、references/直す指摘の選択.つながり.json
// 書くもの: つながりの確かめが環境変数 TMPDIR の下に作る一時フォルダ(verify-data.js が作り、確かめたあとに消す)。標準出力に、選択のファイルの絶対パス 1 行(終了コード 5 で、使わない承認があるときは、使わない理由の 1 行。番号が指紋か規則と食い違う承認のときは、標準エラーに外れの行も出す。選択のファイルがないときは、何も出さない。終了コード 1 と 2 のときは、標準エラーに外れの行と、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は選択のファイルがあり、形とつながりに合い、使える承認がある。1 は形に外れた。2 は呼び出しの誤りか、直す対象の一覧を読めないか、つながりの確かめを実行できないか、想定外の誤り。5 は使える承認がない(選択のファイルがないか、使わない承認だけがある。番号をユーザーに聞く)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chooseApproval, findTarget, listVersion } = require('./sarif-findings.js');
const V = require('./verify-data.js');

const stop = (code, reason, next, lines = []) => { for (const l of lines) console.error(l); console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
// 想定外の誤りも、実行者が理由と次にすることを出せるように、2 行を出して終了コード 2 で終わる
process.on('uncaughtException', (e) => stop(2, `find-selection.mjs で想定外の誤りが起きた(${e?.message ?? e})。`, '指摘の一覧のフォルダと 直す指摘の選択.json を読めるかを確かめてから、もう一度依頼する。'));
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'find-selection.mjs の引数が、指摘の一覧のフォルダ 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/find-selection.mjs" "<指摘の一覧のフォルダ>" の形で、もう一度実行する。');
const folder = path.resolve(argv[0]);
try { fs.readdirSync(folder); } catch { stop(2, `${folder} を読めない。`, 'checking-ui-against-design-md の結果のフォルダを確かめてから、もう一度依頼する。'); }
const target = findTarget(folder);
let buf;
try { buf = fs.readFileSync(target); } catch { stop(2, `直す対象の一覧 ${target} を読めない。`, 'checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度依頼する。'); }
const dir = path.dirname(target);
const selPath = path.join(dir, '直す指摘の選択.json');
// 使わない承認があるときは、止まらずに、使わない理由を標準出力に出して、番号を聞く側に進む
const unused = (why, lines = []) => { for (const l of lines) console.error(l); console.log(`前の承認は使わない: ${selPath} の承認は、${why}。`); process.exit(5); };

// 選択のファイルがないときは、終わり方によらず、番号をチャットで聞く側に進む
if (!fs.existsSync(selPath)) process.exit(5);

// 形の確かめ
const shapeResult = V.shape('直す指摘の選択.schema.json', selPath);
if (shapeResult.code !== 0) stop(1, `選択のファイル ${selPath} が、直す指摘の選択の形に合わない。`, `${selPath} を別のフォルダに移してから、もう一度「直して」と頼む。`, shapeResult.lines);

const { approval, why } = chooseApproval(JSON.parse(fs.readFileSync(selPath, 'utf8')), listVersion(buf), path.basename(target));
if (!approval) unused(why);

// つながりの確かめ。番号だけを信じて別の指摘を直さないように、承認の fix と skip の件を、番号と指紋と規則で一覧の指摘と突き合わせる
const r = V.identityLinks('直す指摘の選択.つながり.json', { fix: approval.fix, skip: approval.skip }, ['fix', 'skip'], target);
if (r.code === 2) stop(2, `選択のファイル ${selPath} の承認を、一覧 ${target} と突き合わせられない。`, 'checking-ui-against-design-md で突き合わせ直してから、もう一度依頼する。', r.lines);
if (r.code !== 0) unused(`番号と、指紋か規則が、今の一覧 ${path.basename(target)} の同じ指摘を指さない`, r.lines);
console.log(selPath);
