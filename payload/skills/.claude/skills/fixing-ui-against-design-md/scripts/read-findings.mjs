#!/usr/bin/env node
// 目的: 指摘の一覧のフォルダから直す対象の json(直下の 調べ直し-<回> のうち回の数が最も大きいフォルダに 調べ直しの結果.json があればそのファイル、なければ 指摘の一覧.json)を決め、要素ごとに項目 number、weight、file、line、quote、occurrence、rule_id、rule_viewpoint、fix_before、fix_after、fix_reason、decision_needed を持つ配列かを確かめ、勧める案を読む md と、直さないと決めた箇所の一覧があるかを決める(step 2-4)
// 引数: "<指摘の一覧のフォルダ>" "<直さないと決めた箇所の一覧のパス>"
// 読むもの: <指摘の一覧のフォルダ> の直下のフォルダの名前、直す対象の json、<指摘の一覧のフォルダ>/指摘の一覧.md(読めるかだけ)、直す対象の json が 調べ直しの結果.json のときの同じフォルダの 調べ直しの結果.md(あるかだけ)、<直さないと決めた箇所の一覧のパス>(あるときに JSON の配列として読めるかだけ)
// 書くもの: なし(標準出力に {"直す対象の json": "<パス>", "件数": <要素の数>, "勧める案を読む md": ["<指摘の一覧.md のパス>", "<あるときの 調べ直しの結果.md のパス>"], "直さないと決めた箇所の一覧": "<パスか「なし」>"} の 1 行の JSON。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行)
// 終了コード: 0 は読めた(配列が 0 件のときを含む)。1 は読めないファイルがあるか、直す対象の json が指摘の一覧の形と違う。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const argv = process.argv.slice(2);
if (argv.length !== 2 || !argv[0] || !argv[1]) stop(2, 'read-findings.mjs の引数が、指摘の一覧のフォルダと直さないと決めた箇所の一覧のパスの 2 つでない。', 'node "<SKILL.md があるフォルダ>/scripts/read-findings.mjs" "<指摘の一覧のフォルダ>" "<直さないと決めた箇所の一覧のパス>" の形で、もう一度実行する。');
const [folder, skipPath] = argv;
const NEXT = 'checking-ui-against-design-md で照合し、指摘の一覧のフォルダを確かめてから、もう一度依頼する。';
const KEYS = ['number', 'weight', 'file', 'line', 'quote', 'occurrence', 'rule_id', 'rule_viewpoint', 'fix_before', 'fix_after', 'fix_reason', 'decision_needed'];
const bad = (what) => stop(1, `${what} を読めないか、指摘の一覧の形と違う。`, NEXT);

let entries;
try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { bad(folder); }
// 回の数は、名前「調べ直し-<回>」の数で比べる(文字の順では 調べ直し-10 が 調べ直し-9 より前になるため)
const rounds = entries.filter((e) => e.isDirectory()).map((e) => /^調べ直し-(\d+)$/.exec(e.name)).filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]));
const latest = rounds.length ? path.join(folder, rounds[0][0], '調べ直しの結果.json') : null;
const target = latest && fs.existsSync(latest) ? latest : path.join(folder, '指摘の一覧.json');

let list;
try { list = JSON.parse(fs.readFileSync(target, 'utf8')); } catch { bad(target); }
if (!Array.isArray(list)) bad(target);
list.forEach((e, k) => {
  const lack = e && typeof e === 'object' ? KEYS.filter((key) => !(key in e)) : KEYS;
  if (lack.length) bad(`${target}(${k + 1} 件目に項目 ${lack.join('、')} がない)`);
});

const listMd = path.join(folder, '指摘の一覧.md');
try { fs.readFileSync(listMd, 'utf8'); } catch { bad(listMd); }
const mds = [listMd];
if (target === latest) {
  // 調べ直しで新しく出た指摘の勧める案は、調べ直しの結果.md にだけある
  const again = path.join(path.dirname(target), '調べ直しの結果.md');
  if (fs.existsSync(again)) mds.push(again);
}

let skip = 'なし';
if (fs.existsSync(skipPath)) {
  let rows = null;
  try { rows = JSON.parse(fs.readFileSync(skipPath, 'utf8')); } catch { bad(skipPath); }
  if (!Array.isArray(rows)) bad(skipPath);
  skip = skipPath;
}
console.log(JSON.stringify({ '直す対象の json': target, 件数: list.length, '勧める案を読む md': mds, 直さないと決めた箇所の一覧: skip }));
