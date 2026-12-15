#!/usr/bin/env node
// 目的: 「修正まで」のときに fixing-ui-against-design-md へ渡す依頼の文を、スクリプトで固定する。番号がないとき(step 9-1)は、直す対象の一覧と同じフォルダの「直す指摘の選択.json」(利用者が一覧の HTML で保存したもの)の一覧の版と確かめの印を確かめ、合うときだけ依頼の文を出す。番号があるとき(step 9-3)は、最新の調べ直しの結果の、直しで書き換えた行の新しい指摘の番号だけを渡せ、その番号で選択のファイルを書き、依頼の文を出す。直す対象の一覧は、<結果のフォルダ>/調べ直し-<回>/調べ直しの結果.json のうち回の数が最も大きいもので、なければ <結果のフォルダ>/指摘の一覧.json
// 引数: "<結果のフォルダ>" [<番号>...](番号は数字だけ)
// 読むもの: 直す対象の一覧の JSON、同じフォルダの 直す指摘の選択.json
// 書くもの: 番号があるときだけ、直す対象の一覧と同じフォルダの 直す指摘の選択.json(同じ中身が既にあるときは書かず、標準エラーに「(変更なし)」)。標準出力に、依頼の文か、利用者に頼む 1 行。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は依頼の文を出した。1 は止めた(版か印が合わない、渡せない番号がある、違う中身の選択のファイルがある)。2 は呼び出しの誤り(数字でない引数、一覧がない)。3 は選択のファイルがない(標準出力の 1 行を利用者に出す)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { listVersion, selectionKey, fnv } from './reply-mark.mjs';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
const SELECTION = '直す指摘の選択.json';

// 直す対象の一覧を決める。調べ直し-<回> の回は、文字でなく数で比べる。
export function targetList(resultsDir) {
  let best = null;
  for (const n of fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir) : []) {
    const m = n.match(/^調べ直し-(\d+)$/);
    if (m && fs.existsSync(path.join(resultsDir, n, '調べ直しの結果.json')) && (best === null || Number(m[1]) > best.round)) best = { round: Number(m[1]), dir: path.join(resultsDir, n) };
  }
  if (best) return { dir: best.dir, name: '調べ直しの結果', recheck: true };
  if (fs.existsSync(path.join(resultsDir, '指摘の一覧.json'))) return { dir: resultsDir, name: '指摘の一覧', recheck: false };
  return null;
}

// 選択のファイルの確かめの印の値
export const markOf = (sel) => fnv(selectionKey(sel.fix ?? [], (sel.skip ?? []).map((s) => s.number), sel.plans ?? {}));

export function main(argv) {
  const [resultsArg, ...nums] = argv;
  try {
    if (!resultsArg) throw new Stop(2, '結果のフォルダを渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/make-fix-request.mjs" "<結果のフォルダ>" [<番号>...] の形で、もう一度実行する。');
    const bad = nums.filter((a) => !/^\d+$/.test(a));
    if (bad.length > 0) throw new Stop(2, `番号でない引数がある(${bad.join('、')})。`, '番号は数字だけで渡して、もう一度実行する。');
    const results = path.resolve(resultsArg);
    const target = targetList(results);
    if (!target) throw new Stop(2, `${slash(results)} に指摘の一覧.json も調べ直しの結果.json もない。`, '指摘の一覧.json を持つ結果のフォルダを渡して、もう一度実行する。');
    const listFile = path.join(target.dir, `${target.name}.json`);
    const bytes = fs.readFileSync(listFile);
    const list = JSON.parse(bytes.toString('utf8'));
    const version = listVersion(bytes);
    const selFile = path.join(target.dir, SELECTION);
    const html = slash(path.join(target.dir, `${target.name}.html`));
    const request = `${slash(results)} の指摘を直して。`;

    if (nums.length === 0) {
      if (!fs.existsSync(selFile)) {
        process.stdout.write(`${html} の「直す指摘を選ぶ」で直す指摘を選び、「選んだ結果を保存」で、同じフォルダに ${SELECTION} を保存してから、「直して」と頼んでください。\n`);
        return 3;
      }
      let sel;
      try { sel = JSON.parse(fs.readFileSync(selFile, 'utf8')); } catch { throw new Stop(1, `${slash(selFile)} が JSON の形でない。`, `${html} の「直す指摘を選ぶ」で選び直して、「選んだ結果を保存」で同じフォルダに保存してから、「直して」と頼む。`); }
      const next = `${html} の「直す指摘を選ぶ」で選び直して、「選んだ結果を保存」で同じフォルダに保存してから、「直して」と頼む。`;
      if (sel.一覧 !== `${target.name}.json`) throw new Stop(1, `${slash(selFile)} の一覧の名前(${sel.一覧 ?? 'なし'})が、直す対象の一覧の名前(${target.name}.json)と違う。`, next);
      if (sel.一覧の版 !== version) throw new Stop(1, `${slash(selFile)} の一覧の版(${sel.一覧の版 ?? 'なし'})が、直す対象の一覧 ${slash(listFile)} の版(${version})と合わない。`, next);
      if (sel.確かめの印 !== markOf(sel)) throw new Stop(1, `${slash(selFile)} の確かめの印が、fix と skip と plans から計算した値と合わない。`, next);
      process.stdout.write(`${request}\n`);
      return 0;
    }

    const numbers = [...new Set(nums.map(Number))].sort((a, b) => a - b);
    const allowed = new Set(list.filter((f) => f.status === '新しく出た' && f.fixed_line === true).map((f) => f.number));
    const notAllowed = numbers.filter((n) => !allowed.has(n));
    if (notAllowed.length > 0) throw new Stop(1, `番号 ${notAllowed.join('、')} は、最新の調べ直しの結果で、状態が「新しく出た」で fixed_line が true の指摘でない。`, `${html} の「直す指摘を選ぶ」で選んで保存してから、「直して」と頼む。`);
    const sel = { 一覧: `${target.name}.json`, 一覧の版: version, fix: numbers, skip: [], plans: {}, 勧める案で: true, 選んだもの: 'checking-ui-against-design-md の step 9-3', 確かめの印: fnv(selectionKey(numbers, [], {})) };
    const text = `${JSON.stringify(sel, null, 2)}\n`;
    if (fs.existsSync(selFile)) {
      let old = null;
      try { old = JSON.parse(fs.readFileSync(selFile, 'utf8')); } catch { /* 読めないファイルは、違う中身として扱う */ }
      if (old === null || JSON.stringify(old) !== JSON.stringify(sel)) throw new Stop(1, `${slash(selFile)} に、書こうとする中身と違う選択のファイルが既にある。`, `${slash(selFile)} を確かめ、残すなら「直して」と頼み、消すなら消してから、もう一度実行する。`);
      process.stderr.write('(変更なし)\n');
    } else {
      fs.writeFileSync(selFile, text);
    }
    process.stdout.write(`${request}\n`);
    return 0;
  } catch (e) {
    if (!(e instanceof Stop)) {
      const known = e instanceof SyntaxError || e?.code === 'ENOENT';
      if (!known) throw e;
      e = new Stop(2, `一覧の JSON を読めない(${e.code ?? 'JSON の形でない'})。`, '結果のフォルダの 指摘の一覧.json を確かめてから、もう一度実行する。');
    }
    process.stderr.write(`理由: ${e.reason}\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
