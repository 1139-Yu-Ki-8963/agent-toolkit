#!/usr/bin/env node
// 目的: 「修正まで」のときに fixing-ui-against-design-md へ渡す依頼の文(1 行目「<結果のフォルダ> の指摘を直して。」と、一覧の properties「画面」が 1 件以上のときの 2 行目「画面のパス: <パスを空白で区切る>」)を、スクリプトで固定し、直す指摘の承認を 直す指摘の選択.json(承認の記録。追記だけ)に残す。直す対象の一覧は、<結果のフォルダ>/調べ直し-<回>/調べ直しの結果.json のうち回の数が最も大きいもので、なければ <結果のフォルダ>/指摘の一覧.json。3 つの使い方がある。(1) 番号も答えもない(step 9-1)は、一覧の HTML が保存した承認の記録(直す指摘の選択.json)から、一覧の版が今の一覧と合う最後の承認を一時ファイルに書いて、形とつながり(承認の fix と skip の番号が一覧にあること)を確かめ、合うときだけ依頼の文を出す。記録に承認があるのに、今の一覧と合う承認がないときは、使わずに止まる。承認がなく、選べる指摘が 10 件以下ならチャットで聞く(終了コード 4)、11 件以上なら HTML で選ばせる(終了コード 3)。(2) --answer(step 9-3)は、実行者が 1 字も変えずに渡したユーザーの答えの文から、番号を読んで承認を記録に追記する。読めないときは、終了コード 5。(3) 番号(step 9-5)は、最新の調べ直しの結果の、直しで書き換えた行の新しい指摘の番号だけを渡せ、その番号の承認を記録に追記する
// 引数: "<結果のフォルダ>" [--answer "<ユーザーの答えの文>"] [<番号>...](番号は数字だけ。--answer と番号は一緒に使えない)
// 読むもの: 直す対象の一覧の JSON(勧める案を持つ)、同じフォルダの 直す指摘の選択.json
// 書くもの: 直す対象の一覧と同じフォルダの 直す指摘の選択.json(承認を追記したときだけ)。標準出力に、依頼の文か、利用者に頼む行(終了コード 3、4、5 のとき)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は依頼の文を出した。1 は止めた(今の一覧と合う承認がない、承認の確かめに合わない、渡せない番号がある)。2 は呼び出しの誤り(数字でない引数、一覧がない)。3 は承認がなく、選べる指摘が 11 件以上か、番号を渡して残りが値の要る指摘と手で直す指摘だけ(標準出力の行を利用者に出す)。4 は承認がなく、選べる指摘が 10 件以下(標準出力の質問をチャットで聞く)。5 は答えを読めない(標準出力の理由を添えて、もう一度聞く)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SELECTABLE_LABELS, NEW_FIXED, listView, listVersion, today } from './list-sarif.mjs';
import { SELECTION, appendApprovals, checkApproval, pickApproval, readSelection } from './selection.mjs';
import { parseAnswer } from './parse-answer.mjs';
import { run as runShape } from './check-shape.mjs';
import { SHAPE_FILE as LIST_SHAPE } from './check-list-json.mjs';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
export const MAX_CHAT = 10;

// 直す対象の一覧を決める。調べ直し-<回> の回は、文字でなく数で比べる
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

// 選べる指摘の質問(チャットで聞く文)
export function questionText(items, html) {
  const lines = ['直す指摘の番号を、次の一覧から選んで、「全部直して」、「1、3 を直して。9 は案 2」、「4 は直さない(理由)」のどれかの形で答えてください。決めてもらう指摘(案が 2 つ以上ある指摘)を直すときは、「決めてもらう指摘は、勧める案で」か「9 は案 2」を添えてください。'];
  for (const e of items) {
    const where = e.file ? `${e.file}${e.line ? `:${e.line}` : ''}` : e.url ?? '';
    lines.push(`${e.number}. ${e.weight} ${where} ${e.rule_id} ${e.problem}${e.decision_needed ? `(決めてもらう指摘。案 ${e.options} つ。勧める案: 案 ${e.recommended ?? 1})` : ''}${e.needs_value === '値' ? `(値が要る指摘。「${e.number} は (値) で直して」の形で値を添える)` : e.needs_value === '手' ? '(値の決まらない箇所を手で直す指摘。番号で頼めない)' : ''}`);
  }
  lines.push(`一覧の HTML: ${html}`);
  return lines.join('\n');
}

export function main(argv) {
  const answerAt = argv.indexOf('--answer');
  const answer = answerAt >= 0 ? argv[answerAt + 1] : null;
  const rest = answerAt >= 0 ? argv.filter((_, i) => i !== answerAt && i !== answerAt + 1) : argv;
  const [resultsArg, ...nums] = rest;
  try {
    if (!resultsArg) throw new Stop(2, '結果のフォルダを渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/make-fix-request.mjs" "<結果のフォルダ>" [--answer "<答えの文>"] [<番号>...] の形で、もう一度実行する。');
    if (answerAt >= 0 && (answer === undefined || answer === null || nums.length > 0)) throw new Stop(2, '--answer のあとに答えの文がないか、番号と一緒に渡している。', '--answer と番号は、どちらか 1 つだけを渡して、もう一度実行する。');
    const bad = nums.filter((a) => !/^\d+$/.test(a));
    if (bad.length > 0) throw new Stop(2, `番号でない引数がある(${bad.join('、')})。`, '番号は数字だけで渡して、もう一度実行する。');
    const results = path.resolve(resultsArg);
    const target = targetList(results);
    if (!target) throw new Stop(2, `${slash(results)} に指摘の一覧.json も調べ直しの結果.json もない。`, '指摘の一覧.json を持つ結果のフォルダを渡して、もう一度実行する。');
    const listFile = path.join(target.dir, `${target.name}.json`);
    const listName = `${target.name}.json`;
    // 画面のパスがあるときは、fixing-ui-against-design-md が直したあとの画面を写真で確かめられるように、2 行目に渡す
    const request0 = `${slash(results)} の指摘を直して。`;
    const html = slash(path.join(target.dir, `${target.name}.html`));
    const selFile = path.join(target.dir, SELECTION);

    // 読む直前に、一覧が形に合うかを確かめる(引用は、読んだ直後のファイルとの確かめなので、ここでは見ない)
    const shape = runShape(LIST_SHAPE, listFile);
    if (shape.code !== 0) throw new Stop(1, `${slash(listFile)} が指摘の一覧の形に合わない(${shape.lines.slice(0, 3).join(' / ')})。`, '突き合わせ直して一覧を作り直してから、もう一度実行する。');
    const bytes = fs.readFileSync(listFile);
    const sarif = JSON.parse(bytes.toString('utf8'));
    const screens = sarif.runs?.[0]?.properties?.画面 ?? [];
    const request = screens.length > 0 ? `${request0}\n画面のパス: ${screens.join(' ')}` : request0;
    const version = listVersion(bytes);
    const view = listView(sarif);
    const recommended = new Map(view.filter((f) => f.recommended !== undefined).map((f) => [f.number, f.recommended]));
    const items = view.filter((f) => SELECTABLE_LABELS.has(f.display)).map((f) => ({ ...f, options: Array.isArray(f.fix_after) ? f.fix_after.length : 0, recommended: recommended.get(f.number) ?? null }));
    const reread = `${html} の「直す指摘を選ぶ」で選び直して、「選んだ結果を保存」で同じフォルダに保存してから、「直して」と頼む。`;

    const verify = (approval) => {
      const r = checkApproval(approval, listFile);
      if (r.code !== 0) throw new Stop(1, `承認 ${slash(selFile)} が一覧の確かめに合わない(${r.lines.slice(0, 3).join(' / ')})。`, reread);
    };

    if (answerAt >= 0) {
      const r = parseAnswer(answer, items);
      if (!r.ok) {
        const parts = [r.unknown.length ? `一覧にない番号: ${r.unknown.join('、')}` : '', r.bad.length ? `読み取れない返事: ${r.bad.join('、')}` : ''].filter(Boolean);
        process.stdout.write(`${parts.join('。')}\n`);
        return 5;
      }
      const approval = { 一覧: listName, 一覧の版: version, 承認した日: today(), fix: r.fix, skip: r.skip, ...(r.useRec ? { 勧める案で: true } : {}), 選んだもの: 'checking-ui-against-design-md のチャットの答え' };
      verify(approval);
      appendApprovals(selFile, [approval]);
      process.stdout.write(`${request}\n`);
      return 0;
    }

    if (nums.length > 0) {
      const numbers = [...new Set(nums.map(Number))].sort((a, b) => a - b);
      const allowed = new Set(view.filter((f) => f.display === NEW_FIXED).map((f) => f.number));
      const notAllowed = numbers.filter((n) => !allowed.has(n));
      if (notAllowed.length > 0) throw new Stop(1, `番号 ${notAllowed.join('、')} は、最新の調べ直しの結果で、表示が「${NEW_FIXED}」の指摘でない。`, reread);
      const needOf = new Map(view.map((f) => [f.number, f.needs_value]));
      const rest = numbers.filter((n) => !needOf.get(n));
      if (rest.length === 0) {
        const valued = numbers.filter((n) => needOf.get(n) === '値');
        process.stdout.write(`残りは値を人が決める指摘だけなので、直しを頼みません。${valued.length > 0 ? `指摘 ${valued.join('、')} は、値を決めて「${valued[0]} は (値) で直して」の形で頼んでください。` : '値の決まらない箇所は手で直してください。'}\n`);
        return 3;
      }
      const approval = { 一覧: listName, 一覧の版: version, 承認した日: today(), fix: rest.map((number) => ({ number })), skip: [], 勧める案で: true, 選んだもの: 'checking-ui-against-design-md の step 9-5' };
      verify(approval);
      appendApprovals(selFile, [approval]);
      process.stdout.write(`${request}\n`);
      return 0;
    }

    let sel;
    try { sel = readSelection(selFile); } catch (e) { throw new Stop(1, `${e.message}。`, reread); }
    const approval = pickApproval(sel, version, listName);
    if (approval) {
      verify(approval);
      process.stdout.write(`${request}\n`);
      return 0;
    }
    if (sel.承認.length > 0) throw new Stop(1, `${slash(selFile)} の承認の一覧の版が、すべて、直す対象の一覧 ${slash(listFile)} の版(${version})と合わない。`, reread);
    if (items.length > 0 && items.length <= MAX_CHAT) {
      process.stdout.write(`${questionText(items, html)}\n`);
      return 4;
    }
    process.stdout.write(`${html} の「直す指摘を選ぶ」で直す指摘を選び、「選んだ結果を保存」で、同じフォルダに 直す指摘の選択.json を保存してから、「直して」と頼んでください。\n`);
    return 3;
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
