#!/usr/bin/env node
// 目的: 一時フォルダの中身のうち、SKILL.md の最終出力の表の「照合の記録」の行に並べた名前(照合/、測った値.json、まとめた指摘.json など)だけを照合の記録に写してから、一時フォルダを消す。表にない名前は写さない
// 引数: "<一時フォルダのパス>" "<照合の記録のフォルダ>"
// 読むもの: このスクリプトの 1 つ上のフォルダの SKILL.md(テストのときだけ、環境変数 CHECKING_UI_AGAINST_DESIGN_MD_SKILL_DIR のフォルダ)の最終出力の表の「照合の記録」の行、<一時フォルダのパス> の下のファイルとフォルダ
// 書くもの: <照合の記録のフォルダ> の下の写し(一時フォルダにあるものだけ)。<一時フォルダのパス> を消す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は写して消した。1 は表の名前を読めないか、写せないか、消せない。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// SKILL.md の最終出力の表の、名前が「照合の記録」の行の「見分け方」の列から、直下に並ぶ名前(先頭の `<書く先のフォルダ>/照合の記録/` を除く)を取る。
export function recordNames(skillMd) {
  const row = skillMd.split(/\r?\n/).find((l) => l.startsWith('| 照合の記録 |'));
  if (!row) return null;
  const cell = row.split('|')[3] ?? '';
  const tokens = [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]).slice(1);
  return tokens.map((t) => t.replace(/\/$/, ''));
}

export function main(argv) {
  const [tmp, dest, ...rest] = argv;
  const stop = (code, reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return code; };
  if (!tmp || !dest || rest.length > 0 || !fs.existsSync(tmp)) return stop(2, '一時フォルダのパスと照合の記録のフォルダを 1 つずつ渡していないか、一時フォルダがない。', 'node "<SKILL.md があるフォルダ>/scripts/save-check-record.mjs" "<一時フォルダのパス>" "<書く先のフォルダ>/照合の記録" の形で、もう一度実行する。');
  const skillMd = path.join(process.env.CHECKING_UI_AGAINST_DESIGN_MD_SKILL_DIR || path.join(HERE, '..'), 'SKILL.md');
  let names;
  try {
    names = recordNames(fs.readFileSync(skillMd, 'utf8'));
  } catch {
    names = null;
  }
  if (!names || names.length === 0) return stop(1, `${skillMd} の最終出力の表に、「照合の記録」の行の名前を読めない。`, 'スキルのフォルダの SKILL.md を確かめてから、もう一度実行する。');
  try {
    fs.mkdirSync(dest, { recursive: true });
    for (const n of names) if (fs.existsSync(path.join(tmp, n))) fs.cpSync(path.join(tmp, n), path.join(dest, n), { recursive: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (e) {
    return stop(1, `一時フォルダ ${tmp} を照合の記録に写せないか、消せない(${String(e.message).split('\n')[0]})。`, 'その一時フォルダを自分で消す。');
  }
  console.log(`写した: ${dest}`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
