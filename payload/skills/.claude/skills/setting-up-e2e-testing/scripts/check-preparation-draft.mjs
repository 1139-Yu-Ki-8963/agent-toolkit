#!/usr/bin/env node
// 目的: 準備情報の下書きを build-preparation-info.mjs --compare で形(SCHEMA)に照らして確かめ、準備情報と E2E テスト準備情報を今の中身と比べた結果と、根拠のパスの「警告:」の行を JSON で出し、警告を直したかどうかで行き先を分ける。
// 引数: "<準備情報の下書きの JSON>" "<e2e のフォルダ>" "<根拠のパスの警告を控えるファイル>"
// 読むもの: <準備情報の下書きの JSON>、<e2e のフォルダ>/info/準備情報.json と reports/準備情報.html(build-preparation-info.mjs が読む)、<根拠のパスの警告を控えるファイル>(あるときだけ)
// 書くもの: <根拠のパスの警告を控えるファイル>(警告を初めて出したときだけ。警告の行を 1 行ずつ書く)。標準出力に {"compared": [{"state", "path"}], "warnings": [<警告の行>]} の JSON(欄 shape は、下書きの 環境.shape.shape の値。値が「許す文がない」のときは、形と警告を確かめず、{"compared": [], "warnings": [], "shape": "許す文がない", "runningUrl": <環境.shape.runningUrl の値>} を出して 0 で終わる)
// 終了コード: 0 は形に合い、警告がないか、直したあとに一部の警告が消えた(残った警告は JSON の warnings)か、環境.shape.shape が「許す文がない」(JSON の shape で見分ける)。1 は下書きが形に合わない。2 は呼び出しの誤りか、build-preparation-info.mjs を実行できない。3 は警告があり、まだ直していない。4 は直したあとも、前と同じ警告がすべて残る
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const stop = (code, reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(code);
};

const [draft, e2e, warnedFile, ...extra] = process.argv.slice(2);
if (!draft || !e2e || !warnedFile || extra.length > 0) {
  stop(2, 'check-preparation-draft.mjs の引数の数が違う', 'node check-preparation-draft.mjs "<準備情報の下書きの JSON>" "<e2e のフォルダ>" "<根拠のパスの警告を控えるファイル>" の形で実行し直す。');
}
// 環境.shape.shape の「許す文がない」は、形(SCHEMA)の選択肢にないので、形と警告を確かめる前に見分け、起動済みの環境の答えを先に聞く(答えで決め直した下書きを、次の呼び出しで確かめる)
let shapeValue = null;
try { shapeValue = JSON.parse(fs.readFileSync(draft, 'utf8'))?.categories?.環境?.shape ?? null; } catch { /* 読めない下書きは、build-preparation-info.mjs が終了コード 1 で知らせる */ }
if (shapeValue?.shape?.value === '許す文がない') {
  console.log(JSON.stringify({ compared: [], warnings: [], shape: '許す文がない', runningUrl: shapeValue.runningUrl?.value ?? 'なし' }, null, 2));
  process.exit(0);
}
const r = spawnSync(process.execPath, [path.join(here, 'build-preparation-info.mjs'), '--compare', '--from', draft, e2e], { encoding: 'utf8' });
const outLines = (r.stdout || '').split('\n').filter((l) => l !== '');
const errLines = (r.stderr || '').split('\n').filter((l) => l !== '');
if (r.status === 1) {
  stop(1, `準備情報の下書きが、形(scripts/build-preparation-info.mjs の定数 SCHEMA)に合わない(${errLines.join('、')})。`, '出力の行が指す欄の値を決める材料(アプリの文書とコード)を確かめてから、もう一度依頼する。');
}
if (r.status !== 0) {
  stop(2, `build-preparation-info.mjs を実行できない(${errLines[0] ?? r.error?.message ?? '出力なし'})。`, 'スキルのフォルダに scripts/build-preparation-info.mjs があり、このスキルのツールのフォルダに eta と minisearch があるかを、章「前提ツール」のコマンドで確かめてから、もう一度依頼する。');
}
// 比べた結果の行は「同じ: <パス>」の形なので、頭の語とパスに分ける
const compared = outLines.filter((l) => /^(同じ|違う|ない): /.test(l)).map((l) => ({ state: l.slice(0, 2), path: l.slice(4) }));
const warnings = outLines.filter((l) => l.startsWith('警告:'));
const print = () => console.log(JSON.stringify({ compared, warnings, shape: shapeValue?.shape?.value ?? null }, null, 2));
if (warnings.length === 0) { print(); process.exit(0); }
if (!fs.existsSync(warnedFile)) {
  fs.writeFileSync(warnedFile, warnings.map((w) => `${w}\n`).join(''));
  print();
  process.exit(3);
}
const previous = fs.readFileSync(warnedFile, 'utf8').split('\n').filter((l) => l !== '');
// 前の回の警告がすべて同じ字で残り、増えも減りもしないときを、直しても進まなかったとする
const allRemain = previous.length === warnings.length && previous.every((w) => warnings.includes(w));
print();
process.exit(allRemain ? 4 : 0);
