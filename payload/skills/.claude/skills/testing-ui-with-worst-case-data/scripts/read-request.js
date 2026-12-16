#!/usr/bin/env node
// 目的: 依頼の文の写し(request.txt)と、AI が項目ごとに依頼の文の引用を書いた request.json から、引用が request.txt の中にあるかを確かめ、引用から値を取り出して confirmed-request.json を書く。
// 引数: --tmp <一時フォルダ>
// 読むもの: <一時フォルダ> の request.txt と request.json、assets/request.schema.json
// 書くもの: <一時フォルダ>/confirmed-request.json と、空のフォルダ <一時フォルダ>/write/(後の step のスクリプトが、書く前に比べる中身を置く)
// 終了コード: 5 は対象のパスが依頼の文にないので、対象のパスをユーザーに聞く(標準出力に「聞く: <理由>」の 1 行。確定した依頼 confirmed-request.json は書かない)、0 は合格、1 は外れあり(対象がリポジトリの根のときと、対象のフォルダの中のファイルが 100 件の上限を超えるときを含む)、3 は止まる(2 回直しても外れたか、決まらない)、2 は呼び出しの誤りか request.txt を読めない(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
// 使い方: node read-request.js --tmp <一時フォルダ>
// 入力: <一時フォルダ>/request.txt(依頼の文の全文そのまま)、<一時フォルダ>/request.json
//   request.json の形(assets/request.schema.json): { target、writeTo、devUrl、scope、normalWidth、wideWidth: { "quote": "<依頼の文の引用>" } か "ない"、noReport: { "answer": "はい"|"いいえ"|"決まらない", "quote": "<引用。はいのとき要る>" } }
//   noReport は、問い「依頼の文が、レポートは要らず、点検用のデータと切り替えだけを作ると書いているか」の答え。
// 値の取り出し方: target と writeTo は引用の中の最初のパス(「/」を持つ語か、拡張子を持つ語。~/ ./ ../ / で始まってよい)、devUrl は最初の http(s) の URL、normalWidth と wideWidth は最初の「<数>px」の数(320 以上の整数)、scope は引用に`でくくった語があればその中、なければ引用そのまま。取り出せないときは外れにする。writeTo は、フォルダのパスとする。取り出したパスの最後の部分が拡張子を持つ(ファイルの名前に見える)ときは、外れ「writeTo: フォルダのパスでない(<パス>)。書く先は、フォルダのパスを書く」にする。崩れのレポートを書くフォルダは、依頼から読まず、read-target.js が e2e/ の reports/ に決める。
// 出力: <一時フォルダ>/confirmed-request.json = { target, writeTo, devUrl, scope, normalWidth, wideWidth, range }。依頼の文に書かれていない項目は "ない"。range は "点検用のデータと切り替えだけ"(noReport が はい)か "すべての流れ"。devUrl が "ない" のときも "ない" のまま(既定の値で埋めない)。
// 終了コード: 5 は対象のパスが依頼の文にないので、対象のパスをユーザーに聞く(標準出力に「聞く: 対象のパスが依頼の文にない」の 1 行。確定した依頼は書かない)、0 は合格(標準出力に「書いた:」の 1 行)、1 は外れあり(標準出力に「外れ: <道>: <理由>」を 1 行ずつ。対象がリポジトリの根のとき(「外れ: target: …はリポジトリの根で、対象にできない」)と、対象のフォルダの中のファイルが 100 件の上限を超えるときも、この外れ。2 回直しても外れた 3 回目は「止まる:」で 3)、3 は止まる(決まらない)、2 は呼び出しの誤り。
'use strict';
const fs = require('fs');
const path = require('path');
const { checkFacts, finish, readJson } = require('./facts.js');

const USAGE = '使い方: node read-request.js --tmp <一時フォルダ>\n';
const FIELDS = ['target', 'writeTo', 'devUrl', 'scope', 'normalWidth', 'wideWidth'];
const PATH_CHAR = '[^\\s"\'`、。，,;；:：()（）「」『』<>]';
// 引用を、パスに使える字の続きごとの語に分けてパスを探すため。
const PATH_TOKEN = new RegExp(PATH_CHAR + '+', 'g');

function pathIn(q) {
  // 文末のピリオドをパスに含めないため。
  const tokens = (q.match(PATH_TOKEN) || []).map(s => s.replace(/[.]+$/, ''));
  const slash = tokens.find(s => s.includes('/'));
  if (slash) return slash;
  // / を持たない語は、1〜5 字の拡張子で終わるものだけをファイルの名前とみなすため。
  return tokens.find(s => /\.[A-Za-z0-9]{1,5}$/.test(s));
}
// パスの最後の部分(末尾の「/」を除く)が拡張子を持つとき、ファイルの名前に見えるとする。
function looksLikeFile(p) { const last = String(p).replace(/\/+$/, '').split('/').pop(); return /[^.]\.[A-Za-z0-9]{1,5}$/.test(last); }
// URL を空白、引用符、句読点、閉じ括弧の手前で切り、末尾の句読点を URL に含めないため。
function urlIn(q) { const m = /https?:\/\/[^\s"'`、。，)）」』<>]+/.exec(q); return m ? m[0].replace(/[.,;]+$/, '') : undefined; }
// 引用の中の 2〜5 桁の数と px を、画面の幅の値として取るため。
function widthIn(q) { const m = /(\d{2,5})\s*px/i.exec(q); return m ? Number(m[1]) : undefined; }
// バッククォートで囲んだ部分があれば、それを範囲の書き方とし、なければ引用の全体を使うため。
function scopeIn(q) { const m = /`([^`]+)`/.exec(q); return (m ? m[1] : q).trim(); }

const EXTRACT = {
  target: [pathIn, 'パスの形(「/」か拡張子を持つ語)の語がない'],
  writeTo: [pathIn, 'パスの形(「/」か拡張子を持つ語)の語がない'],
  devUrl: [urlIn, 'http か https の URL がない'],
  scope: [scopeIn, '範囲の文字がない'],
  normalWidth: [widthIn, '「<数>px」の形の数がない'],
  wideWidth: [widthIn, '「<数>px」の形の数がない'],
};

// 引用が依頼の文の中にあるかと、引用から値を取り出せるかを確かめる。取り出した値を持つ確定した依頼も返す。
function confirm(data, text) {
  const problems = [];
  const confirmed = {};
  const inText = (at, q) => { if (!text.includes(q)) { problems.push({ path: at, reason: '引用「' + q + '」が依頼の文(request.txt)にない' }); return false; } return true; };
  for (const k of FIELDS) {
    const v = data[k];
    if (v === 'ない') { confirmed[k] = 'ない'; continue; }
    if (!inText(k + '.quote', v.quote)) continue;
    const [fn, why] = EXTRACT[k];
    const got = fn(v.quote);
    if (got === undefined || got === '') { problems.push({ path: k + '.quote', reason: '引用から値を取り出せない(' + why + ')' }); continue; }
    // スマホの最小幅 320 より狭い値を通さないため。
    if ((k === 'normalWidth' || k === 'wideWidth') && got < 320) { problems.push({ path: k + '.quote', reason: '幅 ' + got + ' は 320 以上の整数でない' }); continue; }
    if (k === 'writeTo' && looksLikeFile(got)) { problems.push({ path: k, reason: 'フォルダのパスでない(' + got + ')。書く先は、フォルダのパスを書く' }); continue; }
    // 対象がリポジトリの根のときと、フォルダの中のファイルが上限を超えるときは、対象を直す外れにする。
    if (k === 'target') { const bad = askReason(got); if (bad) { problems.push({ path: 'target.quote', reason: bad + '(対象の部品のファイルか画面のフォルダのパスを、依頼の文から選び直す)' }); continue; } }
    confirmed[k] = got;
  }
  const nr = data.noReport;
  if (nr.answer === 'はい') inText('noReport.quote', nr.quote);
  const noReport = nr.answer === 'はい';
  confirmed.range = noReport ? '点検用のデータと切り替えだけ' : 'すべての流れ';
  const ordered = {};
  for (const k of FIELDS.concat('range')) ordered[k] = confirmed[k];
  return { problems, confirmed: ordered };
}

// 対象にできるフォルダの上限。read-target.js の MAX_FILES と同じ字。
const MAX_FILES = 100;
const SKIP_DIRS = new Set(['node_modules', '.git']);
const TEST_DIRS = new Set(['test', 'tests', '__tests__']);
// 対象のパスの外れの理由。外れでないときは null。フォルダがリポジトリの根(.git を持つ)のとき、フォルダの中のファイルが上限を超えるときが外れ。存在しないパスは、step 3-1 が中止の表示で止める。対象のパスが依頼の文にないとき(「ない」)は、ここでは外れにせず、main が終了コード 5 で聞く。
function askReason(target, root) {
  if (target === 'ない') return null;
  const abs = path.resolve(root || process.cwd(), target);
  let st;
  try { st = fs.statSync(abs); } catch (e) { return null; }
  if (!st.isDirectory()) return null;
  if (fs.existsSync(path.join(abs, '.git'))) return target + ' はリポジトリの根で、対象にできない';
  let n = 0;
  const seen = new Set();
  const walk = d => {
    let real; try { real = fs.realpathSync(d); } catch (e) { return; }
    if (seen.has(real) || n > MAX_FILES) return;
    seen.add(real);
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      let k = e.isDirectory() ? 'dir' : e.isFile() ? 'file' : null;
      if (!k && e.isSymbolicLink()) { try { const s = fs.statSync(p); k = s.isDirectory() ? 'dir' : s.isFile() ? 'file' : null; } catch (x) { k = null; } }
      if (k === 'dir') { if (!SKIP_DIRS.has(e.name) && !TEST_DIRS.has(e.name)) walk(p); } else if (k === 'file' && !/\.(test|spec)\./.test(e.name)) n++;
    }
  };
  walk(abs);
  return n > MAX_FILES ? target + ' の中のファイルが ' + MAX_FILES + ' 件を超え、対象にできない' : null;
}

// 中止の理由とユーザーが次にすることを、全スキル共通の決まりの中止の表示に写せる 2 行で、標準エラーに出すため。
function stop(reason, next) { process.stderr.write('理由: ' + reason + '\nユーザーが次にすること: ' + next + '\n'); }

function main(argv) {
  const ti = argv.indexOf('--tmp');
  if (argv.length !== 2 || ti !== 0 || !argv[1]) { stop("依頼を読み取れない(引数が --tmp <一時フォルダ> の形でない)", "step の引数の形を確かめてから、もう一度実行する。"); process.stderr.write(USAGE); return 2; }
  const tmp = argv[1];
  // 後の step のスクリプトが、書く前に比べる中身を置く write/ を、一時フォルダを作った直後のこの step で用意するため。
  try { fs.mkdirSync(path.join(tmp, 'write'), { recursive: true }); } catch (e) { stop('依頼を読み取れない(一時フォルダに write/ を作れない(' + e.message + '))', 'OS の一時フォルダに書けるかを確かめてから、もう一度実行する。'); return 2; }
  let text;
  try { text = fs.readFileSync(path.join(tmp, 'request.txt'), 'utf8'); } catch (e) { stop('依頼を読み取れない(request.txt を読めない(' + e.message + '))', '一時フォルダに request.txt があり、読めるかを確かめてから、もう一度実行する。'); return 2; }
  const r = readJson(path.join(tmp, 'request.json'));
  let result, confirmed;
  if (r.error) result = { ok: false, violations: [r.error], undecided: [] };
  else {
    result = checkFacts('request', r.data, { extra: d => { const c = confirm(d, text); confirmed = c.confirmed; return c.problems; } });
  }
  const out = finish('request', result, tmp);
  if (out.code === 0) {
    // 対象のパスが依頼の文にないときだけ、聞く(終了コード 5)。確定した依頼は書かない。
    if (confirmed.target === 'ない') { process.stdout.write('聞く: 対象のパスが依頼の文にない\n'); return 5; }
    fs.writeFileSync(path.join(tmp, 'confirmed-request.json'), JSON.stringify(confirmed, null, 2) + '\n');
    out.lines.push('書いた: ' + path.join(tmp, 'confirmed-request.json'));
    process.stdout.write(out.lines.join('\n') + '\n');
    return 0;
  }
  if (out.lines.length) process.stdout.write(out.lines.join('\n') + '\n');
  return out.code;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { askReason, looksLikeFile, FIELDS, confirm, pathIn, urlIn, widthIn, scopeIn };
