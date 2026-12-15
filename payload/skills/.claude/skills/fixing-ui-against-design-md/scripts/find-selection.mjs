#!/usr/bin/env node
// 目的: 指摘の一覧のフォルダから、直す対象の一覧(回の数が最も大きい調べ直し-<回>/調べ直しの結果.json か、なければ 指摘の一覧.json)と同じフォルダの 直す指摘の選択.json を探し、一覧の版と確かめの印が合うかを確かめる(step 2-2)
// 引数: "<指摘の一覧のフォルダ>"
// 読むもの: <指摘の一覧のフォルダ> の直下のフォルダの名前、直す対象の一覧の JSON、同じフォルダの 直す指摘の選択.json、同じフォルダの 照合の記録/確定した入力.json の「終わり方」
// 書くもの: なし(標準出力に、選択のファイルの絶対パス 1 行。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は選択のファイルがあり、一覧の版と確かめの印が合う。1 は版か印が合わないか、選択のファイルがなく終わり方が「修正まで」である。2 は呼び出しの誤りか、直す対象の一覧を読めない。3 は選択のファイルがなく、終わり方が「修正まで」でない
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { listVersion, selectionKey, fnv } = createRequire(import.meta.url)('./reply-mark.js');
const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 1 || !argv[0]) stop(2, 'find-selection.mjs の引数が、指摘の一覧のフォルダ 1 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/find-selection.mjs" "<指摘の一覧のフォルダ>" の形で、もう一度実行する。');
const folder = path.resolve(argv[0]);
let entries;
try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { stop(2, `${folder} を読めない。`, 'checking-ui-against-design-md の結果のフォルダを確かめてから、もう一度依頼する。'); }
// 回の数は、名前「調べ直し-<回>」の数で比べる(文字の順では 調べ直し-10 が 調べ直し-9 より前になるため)
const rounds = entries.filter((e) => e.isDirectory()).map((e) => /^調べ直し-(\d+)$/.exec(e.name)).filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]));
const latest = rounds.length ? path.join(folder, rounds[0][0], '調べ直しの結果.json') : null;
const target = latest && fs.existsSync(latest) ? latest : path.join(folder, '指摘の一覧.json');
let buf;
try { buf = fs.readFileSync(target); } catch { stop(2, `直す対象の一覧 ${target} を読めない。`, 'checking-ui-against-design-md で照合し、指摘の一覧のフォルダを確かめてから、もう一度依頼する。'); }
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
let sel;
try { sel = JSON.parse(fs.readFileSync(selPath, 'utf8')); } catch { stop(1, `選択のファイル ${selPath} を JSON として読めない。`, HOW); }
const nums = (a) => (Array.isArray(a) ? a : []);
const skipNumbers = nums(sel?.skip).map((s) => s?.number);
const mark = fnv(selectionKey(nums(sel?.fix), skipNumbers, sel?.plans && typeof sel.plans === 'object' ? sel.plans : {}));
if (sel?.['一覧の版'] !== listVersion(buf) || sel?.['確かめの印'] !== mark) stop(1, `選択のファイル ${selPath} の一覧の版か確かめの印が、今の一覧 ${target} と合わない。`, HOW);
console.log(selPath);
