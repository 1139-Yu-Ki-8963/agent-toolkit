#!/usr/bin/env node
// 目的: 指摘の一覧のフォルダから、直す対象の一覧(回の数が最も大きい調べ直し-<回>/調べ直しの結果.json か、なければ 指摘の一覧.json)と同じフォルダの 直す指摘の選択.json を探し、読む直前に共通の確かめ(形と、承認の番号が一覧にあること)を行い、一覧の版が今の一覧と合う最後の承認があるかを確かめる(step 2-2)
// 引数: "<指摘の一覧のフォルダ>"
// 読むもの: <指摘の一覧のフォルダ> の直下のフォルダの名前、直す対象の一覧の JSON、同じフォルダの 直す指摘の選択.json、同じフォルダの 照合の記録/確定した入力.json の「終わり方」
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ fixing-ui-approval-<乱数>(承認 1 件の JSON を置き、どの終了コードで終わるときも消す)。標準出力に、選択のファイルの絶対パス 1 行(終了コード 1 と 2 のときは、標準エラーに外れの行と、「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は選択のファイルがあり、形とつながりに合い、一覧の版が今の一覧と合う承認がある。1 は形かつながりに外れたか、合う承認がないか、選択のファイルがなく終わり方が「修正まで」である。2 は呼び出しの誤りか、直す対象の一覧を読めない。3 は選択のファイルがなく、終わり方が「修正まで」でない
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { findTarget, listVersion, pickApproval } = require('./sarif-findings.js');
const V = require('./verify-data.js');

const stop = (code, reason, next, lines = []) => { for (const l of lines) console.error(l); console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'find-selection.mjs の引数が、指摘の一覧のフォルダ 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/find-selection.mjs" "<指摘の一覧のフォルダ>" の形で、もう一度実行する。');
const folder = path.resolve(argv[0]);
try { fs.readdirSync(folder); } catch { stop(2, `${folder} を読めない。`, 'checking-ui-against-design-md の結果のフォルダを確かめてから、もう一度依頼する。'); }
const target = findTarget(folder);
let buf;
try { buf = fs.readFileSync(target); } catch { stop(2, `直す対象の一覧 ${target} を読めない。`, 'checking-ui-against-design-md で突き合わせ、指摘の一覧のフォルダを確かめてから、もう一度依頼する。'); }
const dir = path.dirname(target);
const html = path.join(dir, path.basename(target) === '指摘の一覧.json' ? '指摘の一覧.html' : '調べ直しの結果.html');
const selPath = path.join(dir, '直す指摘の選択.json');
const HOW = `${html} の「直す指摘を選ぶ」で直す指摘を選び、「選んだ結果を保存」で、同じフォルダに 直す指摘の選択.json を保存してから、もう一度「直して」と頼む。`;

if (!fs.existsSync(selPath)) {
  // 終わり方は、直す対象の一覧と同じフォルダの照合の記録の 確定した入力.json から読む。読めないときは「修正まで」でないとして、番号を聞く
  let end = null;
  try { end = JSON.parse(fs.readFileSync(path.join(dir, '照合の記録', '確定した入力.json'), 'utf8'))['終わり方']; } catch { end = null; }
  if (end === '修正まで') stop(1, `終わり方が「修正まで」の一覧で、選択のファイル ${selPath} がない。`, HOW);
  process.exit(3);
}

// 形の確かめ
const shapeResult = V.shape('直す指摘の選択.schema.json', selPath);
if (shapeResult.code !== 0) stop(1, `選択のファイル ${selPath} が、直す指摘の選択の形に合わない。`, HOW, shapeResult.lines);

// 一覧の版が今の一覧と合う最後の承認を使う。合う承認がないときは、承認を使わずに止まる
const sel = JSON.parse(fs.readFileSync(selPath, 'utf8'));
const approval = pickApproval(sel, listVersion(buf), path.basename(target));
if (!approval) stop(1, `選択のファイル ${selPath} の承認の一覧の版が、今の一覧 ${target} と合わない。`, HOW);

// つながりの確かめ(承認の fix と skip の番号が、一覧にあること)。承認 1 件を取り出した JSON を、つながりの一覧と突き合わせる
const tmp = fs.mkdtempSync(path.join(V.tmpRoot(), 'fixing-ui-approval-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const one = path.join(tmp, '承認.json');
fs.writeFileSync(one, JSON.stringify({ fix: approval.fix, skip: approval.skip }));
const r = V.withBase({ list: target }, (base) => V.links('直す指摘の選択.つながり.json', one, base));
if (r.code !== 0) stop(1, `選択のファイル ${selPath} の承認が、指摘の一覧にない番号を指す。`, HOW, r.lines);
console.log(selPath);
