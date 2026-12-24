#!/usr/bin/env node
// 目的: 「修正まで」のときに fixing-ui-against-design-md へ渡す依頼の文(1 行目「<結果のフォルダ> の指摘を直して。」と、一覧の properties「画面」が 1 件以上のときの 2 行目「画面のパス: <パスを空白で区切る>」)を、スクリプトで固定し、直す指摘の承認を 直す指摘の選択.json(承認の記録。このスクリプトだけが書く。追記だけ)に残す。直す対象の一覧は、<結果のフォルダ>/調べ直し-<回>/調べ直しの結果.json のうち回の数が最も大きいもので、なければ <結果のフォルダ>/指摘の一覧.json。3 つの使い方がある。(1) 番号も答えもない(step 9-1)は、承認の記録から、このスクリプトが書き(欄「選んだもの」を持ち)、一覧の版が今の一覧と合う最後の承認を一時ファイルに書いて、つながり(承認の fix と skip の番号と指紋と規則が、一覧の同じ 1 件を指すこと)を確かめ、合うときだけ依頼の文を出す。承認の fix と skip の 1 件は、番号に加えて、一覧の指摘の指紋と規則の番号を持つ。指紋と規則を持たない前の形の承認と、番号と指紋と規則が食い違う承認は、使わない。使える承認がないときは、記録を変えずに、選べる指摘が 4 件以下なら終了コード 7、5 件以上なら終了コード 8 で、ユーザーに聞く文を出す。前の承認を使わないときは、使わない理由を標準出力の 1 行目に出す。聞く文は、選べる指摘が 10 件以下なら番号付きの一覧と一覧の HTML のパスと答え方、11 件以上なら一覧の HTML の「直す指摘を選ぶ」で選んで文をコピーして貼る答え方と、番号を直接書く答え方とする。(2) --answer-file(step 9-4)は、実行者がユーザーの答えの文を 1 字も変えずに書いたファイルから、番号を読んで承認を記録に追記する。一覧の HTML が作った文の一覧の版が今の一覧と合わないときと、読めないときは、終了コード 5。答えの文が、前後の空白と句点を除いて「直さずに終える」のときは、承認を書かずに、直しを頼まずに終える 1 行を出し、終了コード 6。(3) 番号(step 9-7)は、最新の調べ直しの結果の、直しで書き換えた行の新しい指摘の番号だけを渡せ、その番号の承認を記録に追記する
// 引数: "<結果のフォルダ>" [--answer-file "<答えの文のファイルのパス>"] [<番号>...](番号は数字だけ。--answer-file と番号は一緒に使えない)
// 読むもの: 直す対象の一覧の JSON(勧める案を持つ)、同じフォルダの 直す指摘の選択.json、答えの文のファイル。部品が読む references/指摘の一覧.schema.json、references/直す指摘の選択.schema.json、references/直す指摘の選択.つながり.json
// 書くもの: 直す対象の一覧と同じフォルダの 直す指摘の選択.json(承認を追記したときだけ)。標準出力に、依頼の文か、ユーザーに見せる文(終了コード 5、6、7、8 のとき)。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は依頼の文を出した。1 は止めた(一覧か承認の記録が形に合わない、承認の番号が一覧と合わない、渡せない番号がある)。2 は呼び出しの誤り(数字でない引数、一覧がない、答えの文のファイルを読めない)か、想定外の誤り。5 は答えを読めない(標準出力の理由を添えて、もう一度聞く)。6 は直す番号がない(答えの文が「直さずに終える」か、選べる指摘が 0 件か、番号を渡して残りが値の要る指摘と手で直す指摘だけ。標準出力の行をユーザーに出す)。7 は使える承認がなく、選べる指摘が 4 件以下(標準出力の質問の一覧を見せて聞く)。8 は使える承認がなく、選べる指摘が 5 件以上(標準出力の質問の文を見せて聞く)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SELECTABLE_LABELS, NEW_FIXED, listView, listVersion, today } from './list-sarif.mjs';
import { SELECTION, appendApprovals, approvalLinks, checkApproval, pickApproval, readSelection, unusedReason } from './selection.mjs';
import { parseAnswer } from './parse-answer.mjs';
import { run as runShape } from './check-shape.mjs';
import { SHAPE_FILE as LIST_SHAPE } from './check-list-json.mjs';

class Stop extends Error {
  constructor(code, reason, next) { super(reason); this.code = code; this.reason = reason; this.next = next; }
}
const slash = (p) => p.split(path.sep).join('/');
// 番号付きの一覧をチャットに出す件数の上限と、実行者が選択肢で聞ける件数の上限
export const MAX_CHAT = 10;
export const MAX_CHOICES = 4;
// 直さずに終えるときの答えの文と、その答え方
const STOP_ANSWER = '直さずに終える';
const STOP_GUIDE = `直さないときは「${STOP_ANSWER}」と答えてください。`;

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

// 選べる指摘の質問(チャットで聞く文)。11 件以上は、一覧を出すと答え漏れが起きるので、HTML で選んで文を貼る答え方を出す
export function questionText(items, html) {
  if (items.length > MAX_CHAT) {
    return [
      `選べる指摘は ${items.length} 件です。一覧の HTML の「直す指摘を選ぶ」で直す指摘を選び、「チャットに貼る文をコピー」を押し、できた文を変えずにこのチャットに貼ってください。`,
      '画面を使えないときは、番号を直接書いてください(「全部直して。決めてもらう指摘は、勧める案で」、「1、3 を直して。9 は案 2」、「7 は 80 で直して」、「4 は直さない(理由)」の形)。',
      STOP_GUIDE,
      `一覧の HTML: ${html}`,
    ].join('\n');
  }
  const lines = ['直す指摘の番号を、次の一覧から選んで、「全部直して」、「1、3 を直して。9 は案 2」、「4 は直さない(理由)」のどれかの形で答えてください。決めてもらう指摘(案が 2 つ以上ある指摘)を直すときは、「決めてもらう指摘は、勧める案で」か「9 は案 2」を添えてください。一覧の HTML の「直す指摘を選ぶ」で選び、「チャットに貼る文をコピー」でできた文を貼っても答えられます。' + STOP_GUIDE];
  for (const e of items) {
    const where = e.file ? `${e.file}${e.line ? `:${e.line}` : ''}` : e.url ?? '';
    lines.push(`${e.number}. ${e.weight} ${where} ${e.rule_id} ${e.problem}${e.decision_needed ? `(決めてもらう指摘。案 ${e.options} つ。勧める案: 案 ${e.recommended ?? 1})` : ''}${e.needs_value === '値' ? `(値が要る指摘。「${e.number} は (値) で直して」の形で値を添える)` : e.needs_value === '手' ? '(値の決まらない箇所を手で直す指摘。番号で頼めない)' : ''}`);
  }
  lines.push(`一覧の HTML: ${html}`);
  return lines.join('\n');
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
    if (shape.code !== 0) throw new Stop(1, `${slash(listFile)} が指摘の一覧の形に合わない(${shape.lines.slice(0, 3).join(' / ')})。`, '突き合わせ直して一覧を作り直してから、もう一度実行する。');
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
    const items = view.filter((f) => SELECTABLE_LABELS.has(f.display) && !f.not_found_again).map((f) => ({ ...f, options: Array.isArray(f.fix_after) ? f.fix_after.length : 0, recommended: recommended.get(f.number) ?? null }));
    const reread = `${html} の「直す指摘を選ぶ」で選び直し、「チャットに貼る文をコピー」でできた文を、チャットに貼る。`;
    // 形に合わない記録には追記できないので、選び直しでなく、記録を退けてもらう
    const read = () => {
      try { return readSelection(selFile); } catch (e) { throw new Stop(1, `${e.message}。`, `${slash(selFile)} を別のフォルダに移してから、もう一度「直して」と頼む。`); }
    };

    const verify = (approval) => {
      const r = checkApproval(approval, listFile);
      if (r.code !== 0) throw new Stop(1, `承認 ${slash(selFile)} が一覧の確かめに合わない(${r.lines.slice(0, 3).join(' / ')})。`, reread);
    };

    const nothing = `選べる指摘が 0 件なので、直しを頼みません。一覧の HTML: ${html}\n`;

    if (answerAt >= 0) {
      let answer;
      try { answer = fs.readFileSync(answerFile, 'utf8'); } catch { throw new Stop(2, `答えの文のファイル ${slash(answerFile)} を読めない。`, 'ユーザーの答えの文を 1 字も変えずに書いたファイルのパスを渡して、もう一度実行する。'); }
      // 前後の空白と句点の違いで、読めない答えにしないため
      if (answer.replace(/^[\s。]+|[\s。]+$/g, '') === STOP_ANSWER) { process.stdout.write(`直しを頼まずに終えます。一覧の HTML: ${html}\n`); return 6; }
      read();
      if (items.length === 0) { process.stdout.write(nothing); return 6; }
      const r = parseAnswer(answer, items, version);
      if (r.stale) {
        process.stdout.write(`${r.stale}。今の一覧の HTML ${html} で選び直してください。\n`);
        return 5;
      }
      if (!r.ok) {
        const parts = [r.unknown.length ? `一覧にない番号: ${r.unknown.join('、')}` : '', r.bad.length ? `読み取れない返事: ${r.bad.join('、')}` : ''].filter(Boolean);
        process.stdout.write(`${parts.join('。')}\n`);
        return 5;
      }
      const approval = { 一覧: listName, 一覧の版: version, 承認した日: today(), fix: r.fix.map(identified), skip: r.skip.map(identified), ...(r.useRec ? { 勧める案で: true } : {}), 選んだもの: 'checking-ui-against-design-md のチャットの答え' };
      verify(approval);
      appendApprovals(selFile, [approval]);
      process.stdout.write(`${request}\n`);
      return 0;
    }

    if (nums.length > 0) {
      // 渡された順によらず、同じ番号から同じ承認を作るため
      const numbers = [...new Set(nums.map(Number))].sort((a, b) => a - b);
      const allowed = new Set(view.filter((f) => f.display === NEW_FIXED).map((f) => f.number));
      const notAllowed = numbers.filter((n) => !allowed.has(n));
      if (notAllowed.length > 0) throw new Stop(1, `番号 ${notAllowed.join('、')} は、最新の調べ直しの結果で、表示が「${NEW_FIXED}」の指摘でない。`, reread);
      const needOf = new Map(view.map((f) => [f.number, f.needs_value]));
      const rest = numbers.filter((n) => !needOf.get(n));
      if (rest.length === 0) {
        const valued = numbers.filter((n) => needOf.get(n) === '値');
        process.stdout.write(`残りは値を人が決める指摘だけなので、直しを頼みません。${valued.length > 0 ? `指摘 ${valued.join('、')} は、値を決めて「${valued[0]} は (値) で直して」の形で頼んでください。` : '値の決まらない箇所は手で直してください。'}\n`);
        return 6;
      }
      const approval = { 一覧: listName, 一覧の版: version, 承認した日: today(), fix: rest.map((number) => identified({ number })), skip: [], 勧める案で: true, 選んだもの: 'checking-ui-against-design-md の step 9-7' };
      read();
      verify(approval);
      appendApprovals(selFile, [approval]);
      process.stdout.write(`${request}\n`);
      return 0;
    }

    const sel = read();
    const approval = pickApproval(sel, version, listName);
    // 番号と指紋と規則が食い違う承認は、別の指摘を直さないように使わず、聞き直す
    const loose = approval ? approvalLinks(approval, sarif) : [];
    if (approval && loose.length === 0) {
      verify(approval);
      process.stdout.write(`${request}\n`);
      return 0;
    }
    const unused = loose.length > 0 ? `前の承認は使わない: ${slash(selFile)} の承認は、番号と、指紋か規則が、今の一覧 ${listName} の同じ指摘を指さない。` : unusedReason(sel, version, listName, slash(selFile));
    if (unused) process.stdout.write(`${unused}\n`);
    if (items.length === 0) { process.stdout.write(nothing); return 6; }
    process.stdout.write(`${questionText(items, html)}\n`);
    return items.length <= MAX_CHOICES ? 7 : 8;
  } catch (e) {
    if (!(e instanceof Stop)) {
      e = new Stop(2, `make-fix-request.mjs で想定外の誤りが起きた(${e?.message ?? e})。`, '結果のフォルダの 指摘の一覧.json と 直す指摘の選択.json を読み書きできるかを確かめてから、もう一度実行する。');
    }
    process.stderr.write(`理由: ${e.reason}\nユーザーが次にすること: ${e.next}\n`);
    return e.code;
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
