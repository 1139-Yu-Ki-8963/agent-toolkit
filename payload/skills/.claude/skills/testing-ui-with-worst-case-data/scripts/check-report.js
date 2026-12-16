#!/usr/bin/env node
// 目的: 実行者が文の欄だけを書いた texts.json を、形(facts.js の checkFacts('texts') と assets/texts.schema.json。where の file と line があるかも facts.js が確かめる)で確かめたあと、レポートの下書き draft.json と照らし合わせ、番号と欄の名前の違いと、文の決まりに合わない文を挙げる。指摘がないときは、draft.json と texts.json からレポートの中身 report.json を、draft.json と同じフォルダに書く。
// 引数: <レポートの下書きの JSON のパス> <文の欄の JSON のパス> [--base <作業フォルダ>] [--tmp <一時フォルダ>]
// 読むもの: draft.json、texts.json、assets/texts.schema.json、texts.json の where が指すファイル
// 書くもの: 下書きと同じフォルダの report.json(外れがないときだけ)と、<一時フォルダ>/attempts/texts
// 終了コード: 0 は合格(report.json を書く)、1 は直せる外れ(「外れ:」の行。2 回直しても外れたときは「進展なし:」の行も)、3 は決まらない(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)、2 は中止か呼び出しの誤り(標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)
// 使い方: node check-report.js <レポートの下書きの JSON のパス> <文の欄の JSON のパス> [--base <where のファイルの相対パスの基準にする作業フォルダ。既定は今のフォルダ>] [--tmp <一時フォルダ。既定は下書きと同じフォルダ>]
// where は [{ "file": "<作業フォルダからの相対パス(絶対パスと「..」は外れ)>", "line": <1 から始まる行番号>, "text": "<直す場所の言い回し>" }] の配列(1 件以上)とする。facts.js が、file がその作業フォルダにあり、line がその行数以内かを確かめる。このスクリプトは、text が「最悪」「見本」「確かめていない」「未確認」を持たないかを確かめる(file のパスの中は確かめない)。line は、切り替えを組み込む前の元のファイルの行とする。
// 外れた回数は facts.js の finish が <一時フォルダ>/attempts/texts に数え、3 回目(2 回直しても外れた)は、外れの行のあとに「進展なし: texts を 2 回直しても外れた」を出して終了コード 1 で終わる。合うと数を消す。
// texts.json の形: { "fixes": [{ "no": 1, "trouble"(困りごと), "form"(下書きの forms の候補のどれか 1 つと字が全部同じ言い回し), "fix", "where" }](題 title と本来の表示 expected は、下書きの titleHead と expectedHead に trouble と form をつないで、このスクリプトが組み立てる。actual は下書きの measured から measure-breaks.js が書いたもの、frameLabel は下書きの measured.label から書く), "decisions": [{ "no": 1, "title", "expected", "actual", "candidates", "recommend" }]。決めてほしいことの actual は、下書きの actual が空でないとき下書きのものを使い、texts.json の actual は読まない。
// draft.json と同じフォルダに photos.json があり、その fixes.<番号>.frames が 0 の直すところは、frameLabel を空でよいとする(photo.frames が空でないのに写真で枠が描けなかったとき)。photos.json がないときは、photo.frames が空の直すところだけが空でよい。
// 終了コード: 0 は正常(標準出力に「合っている:」で始まる 1 行。report.json を書く)、1 は直せる外れ(標準出力に「外れ: <texts.json の道>: <理由>」を 1 件 1 行。2 回直しても外れたときは、そのあとに「進展なし:」の 1 行。report.json を書かない)、3 は決まらない(texts.json に文字列「決まらない」がある。標準出力に「決まらない: <道>」を 1 行ずつ、標準エラーに「理由: 」と「ユーザーが次にすること: 」の 2 行)、2 は中止か呼び出しの誤り(標準エラーに「理由: 文の欄を確かめられない(…)」と「ユーザーが次にすること: 」の 2 行)。
'use strict';
const fs = require('fs');
const path = require('path');
const { checkFacts, finish, soften } = require('./facts.js');

// 測った向きを直す語。fix は、測った向き(下書きの measured.direction)の語を 1 つ以上持つ(英字は大文字と小文字を区別しない)。右と横は幅の語、下と縦は高さの語、右と下と、横と縦は、両方の語のどれか。向きを持たない崩れ(direction が null)は確かめない。
const WIDTH_WORDS = ['width', 'white-space', 'overflow-wrap', 'word-break', 'text-overflow', 'overflow-x', '幅', '折り返', '切り詰'];
const HEIGHT_WORDS = ['height', 'overflow-y', 'line-clamp', '高さ', '行数'];
const FIX_WORDS = { 横: WIDTH_WORDS, 右: WIDTH_WORDS, 縦: HEIGHT_WORDS, 下: HEIGHT_WORDS, 横と縦: WIDTH_WORDS.concat(HEIGHT_WORDS), 右と下: WIDTH_WORDS.concat(HEIGHT_WORDS) };
// 赤い枠が囲んでいる所の、画面の文字による呼び名(下書きの measured.label)。呼び名がないときは、空の文字列。
const frameLabelOf = fix => (fix && fix.measured && fix.measured.label) || '';
// 題は「<titleHead>、<trouble>」、本来の表示は「<expectedHead><form>。」とする。titleHead と expectedHead は、measure-breaks.js が下書きに書いたもの、trouble と form は、AI が texts.json に書いたもの。
const assembleTitle = (titleHead, trouble) => titleHead + '、' + trouble;
const assembleExpected = (expectedHead, form) => expectedHead + form + '。';

// 直すところの文の欄は、AI が書く 4 つ(困りごと trouble、本来の表示の言い回し form(下書きの forms から選ぶ)、直し方 fix、直す場所 where)だけとする。題 title(「<titleHead>、<trouble>」)と本来の表示 expected(「<expectedHead><言い回し>。」)は、このスクリプトが組み立て、実際の表示 actual と titleHead と forms は、下書きにスクリプトが書いたものを使い、赤い枠が囲んでいる所 frameLabel は、下書きの measured.label から書く。
const TEXTS = { fixes: ['trouble', 'form', 'fix', 'where'], decisions: ['title', 'expected', 'actual', 'candidates', 'recommend'] };
const FREE = ['fix', 'where'];
const UNSURE = ['確かめていない', '未確認'];
const OLD = ['最悪', '見本'];
const INNER = ['入れ物', '箱', '帯', '要素', 'サロゲートペア', '禁則', 'null'];
const CONDITION_WORDS = ['ふだんの幅', '320px', '狭い画面', '広い画面', '最大の幅', '拡大', '暗い配色'];
const NAMES = { trouble: '困りごと', form: '本来の表示の言い回し', title: '題', expected: '本来の表示', actual: '実際の表示', frameLabel: '赤い枠が囲んでいる所', fix: '直し方', where: '直す場所', candidates: '候補', recommend: '勧めと理由' };
const LABELS = { fixes: '直すところ', decisions: '決めてほしいこと' };
const USAGE = '使い方: node check-report.js <レポートの下書きの JSON のパス> <文の欄の JSON のパス> [--base <作業フォルダ>] [--tmp <一時フォルダ>]\n';
const TROUBLE_MAX = 20;
const noFrame = x => Array.isArray(x.photo && x.photo.frames) && x.photo.frames.length === 0;

function blank(d) {
  const c = JSON.parse(JSON.stringify(d));
  for (const part of Object.keys(TEXTS)) for (const x of c[part] || []) for (const k of TEXTS[part]) x[k] = '';
  // スクリプトが組み立てる欄(題、本来の表示、赤い枠が囲んでいる所)も、数で決まる欄とは別に空にして比べる。実際の表示、titleHead、expectedHead、forms は、下書きのまま比べる。
  for (const x of c.fixes || []) { x.title = ''; x.expected = ''; x.frameLabel = ''; }
  return c;
}

function diff(a, b, at, out) {
  if (a === b) return;
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], at ? at + '.' + k : k, out);
    return;
  }
  out.push(at);
}

// 下書きと照らし合わせた外れ [{ path, reason }] を返す。report は、下書きに文の欄を入れたレポートの中身。index は「<part>:<番号>」から texts.json の中の位置を引く Map(なければ report の位置)。
// 形(空、型、where の file と line)は facts.js が先に確かめるので、ここでは確かめない。where は、text だけを確かめる。
function review(draft, report, photos, index) {
  const notDrawn = x => !!(photos && photos.fixes && photos.fixes[x.no] && photos.fixes[x.no].frames === 0);
  const problems = [];
  const add = (at, reason) => problems.push({ path: at, reason });
  const changed = [];
  diff(blank(draft), blank(report), '', changed);
  for (const at of changed) add(at, '数で決まる欄が下書きと違う');
  const nos = { fixes: new Set((draft.fixes || []).map(x => x.no)), decisions: new Set((draft.decisions || []).map(x => x.no)) };
  for (const part of Object.keys(TEXTS)) {
    (report[part] || []).forEach((x, i) => {
      const pos = index && index.has(part + ':' + x.no) ? index.get(part + ':' + x.no) : i;
      const base = part + '[' + pos + ']';
      for (const k of TEXTS[part]) {
        const v = x[k];
        const at = base + '.' + k;
        if (part === 'fixes' && k === 'where') {
          (Array.isArray(v) ? v : []).forEach((w, j) => {
            if (!w || typeof w.text !== 'string') return;
            const wat = at + '[' + j + '].text';
            if (w.text.trim() === '') add(wat, 'text が空');
            for (const w2 of UNSURE) if (w.text.includes(w2)) add(wat, 'text が「' + w2 + '」を持つ');
            for (const w2 of OLD) if (w.text.includes(w2)) add(wat, 'text が「' + w2 + '」を持つ(「点検用のデータ」「ふだんのデータ」と書く)');
          });
          continue;
        }
        if (typeof v !== 'string' || v.trim() === '') {
          if (!(part === 'fixes' && k === 'frameLabel' && (noFrame(x) || notDrawn(x)))) add(at, NAMES[k] + 'が空');
          continue;
        }
        if (part === 'fixes' && k === 'form') {
          const draftFix = (draft.fixes || []).find(d => d.no === x.no) || {};
          const cands = Array.isArray(draftFix.forms) ? draftFix.forms : [];
          // 候補は、下書きの forms の 1 つ 1 つ。候補が 2 つ以上の組でも、言い回しのどれか 1 つと字が全部同じなら通し、組の言い回しをつないだ 1 つの字とは比べない。
          if (!cands.includes(v)) add(at, NAMES.form + 'が、候補(' + cands.map(c => '「' + c + '」').join('、') + ')のどれとも同じ字でない(候補から選び、そのままの字で書く)');
        }
        if (part === 'fixes' && k === 'trouble') {
          if ([...v].length > TROUBLE_MAX) add(at, NAMES.trouble + 'が ' + TROUBLE_MAX + ' 字を超える(' + [...v].length + ' 字)');
          for (const w of CONDITION_WORDS) if (v.includes(w)) add(at, NAMES.trouble + 'が条件の語「' + w + '」を持つ');
          if (/px/i.test(v)) add(at, NAMES.trouble + 'が「px」を持つ(量は、実際の表示にスクリプトが書く)');
        }
        if (part === 'fixes' && k === 'fix') {
          const dir = ((draft.fixes || []).find(d => d.no === x.no) || {}).measured;
          const words = dir && FIX_WORDS[dir.direction];
          if (words && !words.some(w => v.toLowerCase().includes(w))) add(at, NAMES.fix + 'が、測った向き(' + dir.direction + ')を直す語を持たない(' + words.map(w => '「' + w + '」').join('、') + 'のどれか 1 つ以上を書く)');
        }
        for (const w of UNSURE) if (v.includes(w)) add(at, NAMES[k] + 'が「' + w + '」を持つ');
        for (const w of OLD) if (v.includes(w)) add(at, NAMES[k] + 'が「' + w + '」を持つ(「点検用のデータ」「ふだんのデータ」と書く)');
        // 画面の文字の引用を除き、使う人が読む欄の作りの言葉だけを知らせるため。
        if (!FREE.includes(k)) for (const w of INNER) if (v.replace(/「[^」]*」/g, '').includes(w)) add(at, NAMES[k] + 'が、直し方と直す場所のほかに書かない語「' + w + '」を持つ');
        // ほかの項目を指す番号を確かめるため。
        for (const m of v.matchAll(/(直すところ|決めてほしいこと)( ?)(\d+)/g)) {
          const target = m[1] === LABELS.fixes ? 'fixes' : 'decisions';
          // 参照の書き方を、語と番号の間に空白を置く形に揃えるため。
          if (m[2] === '') add(at, NAMES[k] + 'が、空白のない「' + m[0] + '」を持つ(「' + m[1] + ' ' + m[3] + '」と書く)');
          // ない項目を指す参照を残さないため。
          else if (!nos[target].has(Number(m[3]))) add(at, NAMES[k] + 'が、ない「' + m[1] + ' ' + m[3] + '」を指す');
        }
      }
      if (part === 'decisions') {
        const rec = typeof x.recommend === 'string' ? x.recommend : '', can = typeof x.candidates === 'string' ? x.candidates : '';
        if (rec.trim() !== '' && !rec.includes('。')) add(base + '.recommend', NAMES.recommend + 'が「。」を持たない(勧めを 1 文で言い切り、続けて理由を書く)');
        const first = rec.split('。')[0].trim();
        // 候補を読点で並べさせ、候補が 1 つで勧めと同じときだけ許すため。
        if (can.trim() !== '' && !can.includes('、') && can.trim().replace(/。$/, '') !== first) add(base + '.candidates', NAMES.candidates + 'が読点「、」を持たない(候補を読点で並べる)');
      }
      // 直すところの題は、スクリプトが組み立てるので、困りごと trouble で確かめる。決めてほしいことの題は、ここで確かめる。
      if (part === 'decisions' && typeof x.title === 'string') {
        if ([...x.title].length > 40) add(base + '.title', '題が 40 字を超える(' + [...x.title].length + ' 字)');
        for (const w of CONDITION_WORDS) if (x.title.includes(w)) add(base + '.title', '題が条件の語「' + w + '」を持つ');
      }
    });
  }
  return problems;
}

// texts.json の番号と欄の名前を下書きと照らし合わせ、下書きに文の欄を入れたレポートの中身を作る。形は facts.js が確かめたあとの texts を受ける。
function build(draft, texts) {
  const problems = [];
  const index = new Map();
  const report = JSON.parse(JSON.stringify(draft));
  for (const part of Object.keys(TEXTS)) {
    const label = LABELS[part];
    const given = new Map();
    (texts && Array.isArray(texts[part]) ? texts[part] : []).forEach((t, i) => {
      const at = part + '[' + i + ']';
      if (!t || typeof t !== 'object' || !Number.isInteger(t.no)) { problems.push({ path: at, reason: label + ' の文の欄に、番号 no がない項目がある' }); return; }
      if (!report[part].some(x => x.no === t.no)) { problems.push({ path: at + '.no', reason: label + ' ' + t.no + ' は、下書きにない番号' }); return; }
      if (given.has(t.no)) problems.push({ path: at + '.no', reason: label + ' ' + t.no + ' が 2 回ある' });
      given.set(t.no, t);
      index.set(part + ':' + t.no, i);
      for (const k of Object.keys(t)) if (k !== 'no' && !TEXTS[part].includes(k)) problems.push({ path: at + '.' + k, reason: label + ' ' + t.no + ' の「' + k + '」は、文の欄の名前でない' });
    });
    for (const x of report[part]) {
      const t = given.get(x.no);
      if (!t) { problems.push({ path: part, reason: label + ' ' + x.no + ' の文の欄が、texts.json にない' }); continue; }
      const own = part === 'decisions' && typeof x.actual === 'string' && x.actual.trim() !== '';
      for (const k of TEXTS[part]) if (!(own && k === 'actual')) x[k] = t[k];
      if (part === 'fixes') {
        // 測った事実と、題の頭、本来の表示の頭、言い回しの候補は、スクリプトが下書きに書く。ないときは、外れにする。
        if (!x.measured || typeof x.measured !== 'object' || typeof x.titleHead !== 'string' || typeof x.expectedHead !== 'string' || !Array.isArray(x.forms)) { problems.push({ path: part, reason: label + ' ' + x.no + ' の下書きに、測った事実 measured か titleHead、expectedHead、forms がない(measure-breaks.js を流し直す)' }); continue; }
        // 題と本来の表示は、スクリプトが組み立てる。
        x.title = typeof t.trouble === 'string' ? assembleTitle(x.titleHead, t.trouble) : '';
        x.expected = typeof t.form === 'string' ? assembleExpected(x.expectedHead, t.form) : '';
        x.frameLabel = frameLabelOf(x) || (noFrame(x) ? '' : x.kind + 'の所');
      }
    }
  }
  return { problems, report, index };
}

// 中止の理由とユーザーが次にすることを、中止の表示に写せる 2 行で標準エラーに出すため。
function stop(why) {
  process.stderr.write('理由: 文の欄を確かめられない(' + why.replace(/\n+$/, '') + ')。\nユーザーが次にすること: texts.json が JSON の形かを確かめてから、もう一度実行する。\n');
  return 2;
}

function main(args) {
  const opt = {}, argv = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base' || args[i] === '--tmp') { if (args[i + 1] === undefined || opt[args[i]] !== undefined) return stop(USAGE); opt[args[i]] = args[++i]; }
    else argv.push(args[i]);
  }
  if (argv.length !== 2) return stop(USAGE);
  const tmp = opt['--tmp'] || path.dirname(path.resolve(argv[0]));
  let draft, texts;
  try {
    draft = JSON.parse(fs.readFileSync(argv[0], 'utf8'));
    texts = JSON.parse(fs.readFileSync(argv[1], 'utf8'));
    if (!Array.isArray(draft.fixes) || !Array.isArray(draft.decisions)) throw new Error('下書きが fixes と decisions の配列を持たない。draft.json に fixes と decisions の配列を書いてください。');
  } catch (e) { return stop(e.message); }
  let photos;
  try { photos = JSON.parse(fs.readFileSync(path.join(path.dirname(path.resolve(argv[0])), 'photos.json'), 'utf8')); } catch (e) { photos = undefined; }
  let built;
  let result;
  try {
    result = checkFacts('texts', texts, {
      baseDir: opt['--base'] ? path.resolve(opt['--base']) : process.cwd(),
      extra: data => {
        built = build(draft, data);
        return built.problems.concat(review(draft, built.report, photos, built.index));
      },
    });
    const raw = finish('texts', result, tmp);
    // 外れと進展がないときは、終了コード 1 と頭の語の行(「外れ:」、2 回直しても外れたときは「進展なし:」)で返し、report.json を書かない。
    // 決まらないときは、終了コード 3 と「決まらない:」の行を標準出力に出し、中止の理由を標準エラーに出す。
    const out = soften(raw);
    if (out.lines.length) process.stdout.write(out.lines.join('\n') + '\n');
    if (raw.code !== 0 && out.code === 0) return 1;
    if (raw.code !== 0) {
      process.stderr.write('理由: ' + out.lines.filter(l => l.startsWith('決まらない: ')).join('、') + '\nユーザーが次にすること: その行が挙げた欄を、リファレンス references/記入の書き方.md の「文の欄の書き方」の章で確かめて書き直してから、もう一度実行する。\n');
      return out.code;
    }
  } catch (e) { return stop(e.message); }
  const out = path.join(path.dirname(path.resolve(argv[0])), 'report.json');
  try { fs.writeFileSync(out, JSON.stringify(built.report, null, 2) + '\n'); } catch (e) { return stop(e.message); }
  process.stdout.write('合っている: 直すところ ' + built.report.fixes.length + ' 件、決めてほしいこと ' + built.report.decisions.length + ' 件(書いた: ' + out.split(path.sep).join('/') + ')\n');
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { TEXTS, review, build, FIX_WORDS, frameLabelOf, assembleTitle, assembleExpected };
