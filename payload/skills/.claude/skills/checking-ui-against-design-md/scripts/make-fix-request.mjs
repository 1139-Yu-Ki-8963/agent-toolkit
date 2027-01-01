#!/usr/bin/env node
// 目的: 「修正まで」のときに fixing-ui-against-design-md へ渡す依頼の文(1 行目「<結果のフォルダ> の指摘を直して。」と、一覧の properties「画面」が 1 件以上のときの 2 行目「画面のパス: <パスを空白で区切る>」)を、スクリプトで固定し、直す指摘の承認を 直す指摘の選択.json(承認の記録。このスクリプトだけが書く。追記だけ)に残す。直す対象の一覧は、<結果のフォルダ>/調べ直し-<回>/調べ直しの結果.json のうち回の数が最も大きいもので、なければ <結果のフォルダ>/指摘の一覧.json。3 つの使い方がある。(1) 番号も答えもない(step 9-1)は、承認の記録から、このスクリプトが書き(欄「選んだもの」を持ち)、一覧の版が今の一覧と合う最後の承認を一時ファイルに書いて、つながり(承認の fix と skip の番号と指摘の識別コードと規則が、一覧の同じ 1 件を指すこと)を確かめ、合うときだけ依頼の文を出す。承認の fix と skip の 1 件は、番号に加えて、一覧の指摘の識別コードと規則の番号を持つ。指摘の識別コードと規則を持たない前の形の承認と、番号と識別コードと規則が食い違う承認は、使わない。使える承認がないときは、記録を変えずに、終了コード 7 で、ユーザーに聞く文を出す。前の承認を使わないときは、使わない理由を標準出力の 1 行目に出す。聞く文は、件数によらず、一覧の HTML の「直す指摘を選ぶ」で選んで文をコピーして貼る答え方、番号を直接書く答え方、「直さずに終える」の答え方と、一覧の HTML のパスとする。(2) --answer-file(step 9-3)は、実行者がユーザーの答えの文を 1 字も変えずに書いたファイルから、番号を読んで承認を記録に追記する。一覧の HTML が作った文の一覧の版が今の一覧と合わないときと、読めないときは、終了コード 5。答えの文が、前後の空白と句点を除いて「直さずに終える」のときは、承認を書かずに、直しを頼まずに終える 1 行を出し、終了コード 6。(3) 番号(step 9-6)は、最新の調べ直しの結果の、直しで書き換えた行の新しい指摘の番号だけを渡せ、その番号の承認を記録に追記する
// 引数: "<結果のフォルダ>" [--answer-file "<答えの文のファイルのパス>"] [<番号>...](番号は数字だけ。--answer-file と番号は一緒に使えない)
// 読むもの: 直す対象の一覧の JSON(勧める案を持つ)、同じフォルダの 直す指摘の選択.json、答えの文のファイル。部品が読む ../共通/references/指摘の一覧.schema.json、references/直す指摘の選択.schema.json、references/まとめ.sql/指摘の識別の確かめ.sql、references/まとめ.sql/依頼の止め.sql(止まる条件と文、選べる指摘)
// 書くもの: 直す対象の一覧と同じフォルダの 直す指摘の選択.json(承認を追記したときだけ)。標準出力に、依頼の文か、ユーザーに見せる文(終了コード 5、6、7、8 のとき)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は依頼の文を出した。1 は止めた(一覧か承認の記録が形に合わない、承認の番号が一覧と合わない、渡せない番号がある)。2 は呼び出しの誤り(数字でない引数、一覧がない、答えの文のファイルを読めない)か、想定外の誤り。5 は答えを読めない(標準出力の理由を添えて、もう一度聞く)。6 は直す番号がない(答えの文が「直さずに終える」か、選べる指摘が 0 件か、番号を渡して残りが値の要る指摘と手で直す指摘だけ。標準出力の行をユーザーに出す)。7 は使える承認がない(標準出力の文を見せて、答えを待つ)
// 2 つ以上の step が使う理由: 引数の違い
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SELECTABLE_LABELS, NEW_FIXED, listView, listVersion, today } from './list-sarif.mjs';
import { SELECTION, appendApprovals, approvalTargets, judgeApproval, keepChars, linkProblems, pickApproval, readSelection } from './list-sarif.mjs';
import parseReply from '../../共通/scripts/parse-reply.js';
import { judgeSync, runShape } from '../../共通/scripts/shared/確かめる.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const { parseAnswer } = parseReply;

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
const LIST_SHAPE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', '指摘の一覧.schema.json');
// 直さずに終えるときの答えの文と、その答え方
const STOP_ANSWER = '直さずに終える';
const STOP_GUIDE = `直さないときは「${STOP_ANSWER}」と答えてください。`;

// 止まる条件、止まる文、選べる指摘は、references/まとめ.sql/依頼の止め.sql が決める
function decide(material) {
  const { sent, restore } = keepChars(material, [JSON.stringify(material)]);
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(path.dirname(LIST_SHAPE), 'まとめ.sql/依頼の止め.sql'), inputs: { 材料: { 中身: sent } } });
  return { p: p && { 終了: p.終了, 理由: restore(p.理由), 直し方: restore(p.直し方) }, 位置: 出す物.位置, 選び直し: 出す物.選び直し === undefined ? undefined : restore(出す物.選び直し) };
}
// 外れがあるときは、理由と次にすることの 2 行を出す形で止める
const stopIf = (material) => {
  const { p } = decide(material);
  if (p) throw new Stop(p.終了, p.理由, p.直し方);
};
// 外れがあるときは、標準出力に 1 行を出して、終了コードを返す。ないときは 0
const tell = (material) => {
  const { p } = decide(material);
  if (!p) return 0;
  process.stdout.write(`${p.理由}\n`);
  return p.終了;
};

// 直す対象の一覧を決める。調べ直し-<回> の回は、文字でなく数で比べる
export function targetList(resultsDir) {
  let best = null;
  for (const n of fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir) : []) {
    // 名前「調べ直し-<回>」の回を、数として取り出すため
    const m = n.match(/^調べ直し-(\d+)$/);
    if (m && fs.existsSync(path.join(resultsDir, n, '調べ直しの結果.json')) && (best === null || Number(m[1]) > best.round)) best = { round: Number(m[1]), dir: path.join(resultsDir, n) };
  }
  if (best) return { dir: best.dir, name: '調べ直しの結果', recheck: true };
  if (fs.existsSync(path.join(resultsDir, '指摘の一覧.json'))) return { dir: resultsDir, name: '指摘の一覧', recheck: false };
  return null;
}

// 選べる指摘の質問(チャットで聞く文)。件数によらず、HTML で選んで文を貼る答え方を先に出す
export function questionText(items, html) {
  return [
    `選べる指摘は ${items.length} 件です。一覧の HTML の「直す指摘を選ぶ」で直す指摘にチェックを入れ、「チャットに貼る文をコピー」を押し、できた文を変えずにこのチャットに貼ってください。`,
    '画面を使えないときは、番号を直接書いてください(「全部直して。決めてもらう指摘は、勧める案で」、「1、3 を直して。9 は案 2」、「7 は 80 で直して」、「4 は直さない(理由)」の形)。',
    STOP_GUIDE,
    `一覧の HTML: ${html}`,
  ].join('\n');
}

export function main(argv) {
  const answerAt = argv.indexOf('--answer-file');
  const answerFile = answerAt >= 0 ? argv[answerAt + 1] : null;
  const rest = answerAt >= 0 ? argv.filter((_, i) => i !== answerAt && i !== answerAt + 1) : argv;
  const [resultsArg, ...nums] = rest;
  try {
    if (!resultsArg) throw new Stop(2, '結果のフォルダを渡していない。', 'node "<SKILL.md があるフォルダ>/scripts/make-fix-request.mjs" "<結果のフォルダ>" [--answer-file "<答えの文のファイルのパス>"] [<番号>...] の形で、もう一度実行する。');
    if (answerAt >= 0 && (!answerFile || nums.length > 0)) throw new Stop(2, '--answer-file のあとに答えの文のファイルのパスがないか、番号と一緒に渡している。', '--answer-file と番号は、どちらか 1 つだけを渡して、もう一度実行する。');
    // 番号と取り違えた引数を、番号として読まないため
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
    stopIf({ 種: '一覧の形', 道: slash(listFile), code: shape.code, 行: shape.lines });
    const bytes = fs.readFileSync(listFile);
    const sarif = JSON.parse(bytes.toString('utf8'));
    const screens = sarif.runs?.[0]?.properties?.画面 ?? [];
    const request = screens.length > 0 ? `${request0}\n画面のパス: ${screens.join(' ')}` : request0;
    const version = listVersion(bytes);
    const view = listView(sarif);
    const recommended = new Map(view.filter((f) => f.recommended !== undefined).map((f) => [f.number, f.recommended]));
    // 承認の 1 件に、一覧の指摘を指す指紋と規則を、番号の次に入れる
    const byNumber = new Map(view.map((f) => [f.number, f]));
    const identified = ({ number, ...rest }) => ({ number, fingerprint: byNumber.get(number).fingerprint, ruleId: byNumber.get(number).rule_id, ...rest });
    // 今回の突き合わせで見つからなかった前の回の写しは、fixing-ui-against-design-md が直せないので、選べる指摘に入れない
    const { 位置 } = decide({ 種: '選べる指摘', 指摘: view.map(({ display, not_found_again }) => ({ display, not_found_again })), 表示: [...SELECTABLE_LABELS] });
    const items = 位置.map((i) => view[i]).map((f) => ({ ...f, options: Array.isArray(f.fix_after) ? f.fix_after.length : 0, recommended: recommended.get(f.number) ?? null }));
    const reread = () => decide({ 種: '選び直し', 道: html }).選び直し;
    // 形に合わない記録には追記できないので、選び直しでなく、記録を退けてもらう
    const read = () => {
      try { return readSelection(selFile); } catch (e) { stopIf({ 種: '記録の読み取り', 道: slash(selFile), 誤り: `${e.message}` }); }
    };

    // 承認の fix と skip の件が、一覧の指摘を指し、案の番号と値の指定が合うかの外れ
    const problemsOf = ({ fix, skip }) => linkProblems({ fix, skip }, approvalTargets(sarif));
    // 承認を使うか、止める文、使わない理由は、references/まとめ.sql/承認を選ぶ.sql が決める
    const judge = (sel, bad) => judgeApproval(sel, version, listName, slash(selFile), bad);
    const verify = (approval) => {
      const { 止め } = judge({ 承認: [] }, problemsOf(approval));
      if (止め) throw new Stop(1, 止め, reread());
    };

    const nothing = () => tell({ 種: '選べる指摘の数', 道: html, 件: items.length });

    if (answerAt >= 0) {
      let answer;
      try { answer = fs.readFileSync(answerFile, 'utf8'); } catch { throw new Stop(2, `答えの文のファイル ${slash(answerFile)} を読めない。`, 'ユーザーの答えの文を 1 字も変えずに書いたファイルのパスを渡して、もう一度実行する。'); }
      const ended = tell({ 種: '答え', 道: html, 文: answer, 終える答え: STOP_ANSWER });
      if (ended) return ended;
      read();
      const none = nothing();
      if (none) return none;
      const r = parseAnswer(answer, items, version);
      const unread = tell({ 種: '答えの読み', 道: html, 古い: r.stale || '', ok: r.ok, unknown: (r.unknown ?? []).map(String), bad: (r.bad ?? []).map(String) });
      if (unread) return unread;
      const approval = { 一覧: listName, 一覧の版: version, 承認した日: today(), fix: r.fix.map(identified), skip: r.skip.map(identified), ...(r.useRec ? { 勧める案で: true } : {}), 選んだもの: 'checking-ui-against-design-md のチャットの答え' };
      verify(approval);
      appendApprovals(selFile, [approval]);
      process.stdout.write(`${request}\n`);
      return 0;
    }

    if (nums.length > 0) {
      // 渡された順によらず、同じ番号から同じ承認を作るため
      const numbers = [...new Set(nums.map(Number))].sort((a, b) => a - b);
      // 渡せる番号かと、値の要らない残りの番号は、references/まとめ.sql/渡す番号の確かめ.sql が決める
      const judged = judgeSync({ rules: path.join(path.dirname(LIST_SHAPE), 'まとめ.sql/渡す番号の確かめ.sql'), inputs: { 渡す: { 中身: { 番号: numbers, 表示: NEW_FIXED } }, 一覧: { 中身: view.map(({ number, display, needs_value }) => ({ number, display, needs_value })) } } });
      const [stop] = judged.問題;
      if (stop?.終了 === 1) throw new Stop(1, stop.理由, reread());
      if (stop) { process.stdout.write(`${stop.理由}\n`); return 6; }
      const rest = judged.出す物.残り;
      const approval = { 一覧: listName, 一覧の版: version, 承認した日: today(), fix: rest.map((number) => identified({ number })), skip: [], 勧める案で: true, 選んだもの: 'checking-ui-against-design-md の step 9-6' };
      read();
      verify(approval);
      appendApprovals(selFile, [approval]);
      process.stdout.write(`${request}\n`);
      return 0;
    }

    const sel = read();
    const approval = pickApproval(sel, version, listName);
    // 番号と指紋と規則が食い違う承認は、別の指摘を直さないように使わず、聞き直す
    const { 使う, 止め, 理由 } = judge(sel, approval ? problemsOf(approval) : []);
    if (使う) {
      if (止め) throw new Stop(1, 止め, reread());
      process.stdout.write(`${request}\n`);
      return 0;
    }
    if (理由) process.stdout.write(`${理由}\n`);
    const none = nothing();
    if (none) return none;
    process.stdout.write(`${questionText(items, html)}\n`);
    return 7;
  } catch (e) {
    if (!(e instanceof Stop)) {
      e = new Stop(2, `make-fix-request.mjs で想定外の誤りが起きた(${e?.message ?? e})。`, '結果のフォルダの 指摘の一覧.json と 直す指摘の選択.json を読み書きできるかを確かめてから、もう一度実行する。');
    }
    process.stderr.write(`${止まる文(e.reason, e.next)}\n`);
    return e.code;
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) process.exitCode = main(process.argv.slice(2));
