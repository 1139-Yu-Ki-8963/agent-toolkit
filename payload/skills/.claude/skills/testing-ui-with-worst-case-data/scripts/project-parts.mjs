#!/usr/bin/env node
// 目的: プロジェクトが持つ部品 screens/<画面>/adapter.ts の、雛形との版の比べと、info/準備情報.json の欄「プロジェクトが持つ部品」への記録と、記録の書く中身と今の準備情報との比べを行う。記録を書くときは、準備情報の項目の欄「識別」と欄「番号」と、前の版が空の字で書いた値も補う。スキルはプロジェクトの adapter.ts を上書きせず、雛形が新しいときは差分と直す提案だけを出す。
// 引数: compare --kit "<準備の一式のフォルダ>" --screen "<画面>" か、record --kit "<準備の一式のフォルダ>" --screen "<画面>" --wrote "<何を調べて書いたかの 1 行>" --check "<合格 か 不合格: <理由> か 未確認>" か、record-preview に record と同じ引数と [--adapter "<版を取るアダプタのパス>"]
// 読むもの: このスクリプトの 1 つ上のフォルダの assets/adapter.ts(雛形)と assets/e2e-layout.json、<準備の一式のフォルダ>/screens/<画面>/adapter.ts(record-preview で --adapter があるときは、そのファイル)、<準備の一式のフォルダ>/info/準備情報.json、references/準備情報.schema.json と Ajv 一式(read-preparation-info.mjs が読む)
// 書くもの: record のときだけ <準備の一式のフォルダ>/info/準備情報.json(欄「プロジェクトが持つ部品」の 1 件を追加するか直し、項目の「識別」と「番号」がないときと、空の字の値があるときは補う。ほかの値は変えない)。前の形の一式(info/準備情報.json がなく、直下に 準備情報.json がある)では直下の 準備情報.json に書く。どちらもないときは書かず、「記録しない: 前の形」を標準出力に出す。アダプタの 1 行目に「// 雛形: <名前> <版>」の行がないときは、版を「なし」として記録する。record が空の字の欄に「なし」を入れたときは、欄ごとに「警告: 」の 1 行を出す。record-preview は何も書かず、record が書く中身を、今の中身に識別と番号と空の字の値を補ったものと比べた「同じ: <準備情報のパス>」か「違う: <準備情報のパス>」か「記録しない: 前の形」の 1 行を出す
// 終了コード: 0 は compare で版が同じかプロジェクトのファイルがないか、record で書けたか記録しない、record-preview で比べられた。1 は compare で雛形の版のほうが新しい(差分と直す提案を標準出力に出す)。2 は引数の誤りか、ファイルを読めないか、部品の記録の形が違うか、Ajv 一式を読めない(標準エラーに「失敗: 」の行と、直し方が決まるときは「ユーザーが次にすること: 」の行)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { e2ePath } from './e2e-layout.mjs';
import { numberItems } from './number-preparation-items.mjs';
import { fillEmpty, partProblems } from './read-preparation-info.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE = path.join(here, '..', 'assets', 'adapter.ts');
const KEY = 'プロジェクトが持つ部品';
const USAGE = '使い方: node project-parts.mjs compare --kit "<準備の一式のフォルダ>" --screen "<画面>" か、record --kit "<準備の一式のフォルダ>" --screen "<画面>" --wrote "<1 行>" --check "<合格 か 不合格: <理由> か 未確認>" か、record-preview に record と同じ引数と [--adapter "<版を取るアダプタのパス>"]';

// 頭の 1 行「// 雛形: <雛形の名前> <版>」から、名前と版を取る。版は <整数>.<整数>.<整数> とする。
export function headerOf(text) {
  // 頭の 1 行だけを見て、雛形の名前と、点で区切った 3 つの整数の版を取り出すため。
  const m = String(text).split('\n')[0].match(/^\/\/ 雛形: (\S+) (\d+)\.(\d+)\.(\d+)$/);
  // 2〜4 番目の取り出した値を、版の 3 つの数として比べられる形にするため。
  return m ? { template: m[1], version: `${m[2]}.${m[3]}.${m[4]}`, parts: [+m[2], +m[3], +m[4]] } : null;
}

// 版の 3 つの数を、先頭から順に比べて新しいかを決めるため。
const newer = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };

// 行ごとの差分。同じ行を前から順に合わせる簡単な形で、消す行に「-」、追加する行に「+」を付ける。
export function lineDiff(before, after) {
  const a = before.split('\n'), b = after.split('\n');
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    // 同じ行の数が減らない側を選び、同じときは消す行を先に出す。
    if (i < n && j < m && a[i] === b[j]) { i++; j++; } else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) out.push('-' + a[i++]); else out.push('+' + b[j++]);
  }
  return out;
}

export function compare(kit, screen) {
  const file = e2ePath(kit, 'screens/<画面>/adapter.ts', { 画面: screen });
  if (!fs.existsSync(file)) return { code: 0, lines: [`なし: ${file}(初回なので、雛形から作る)`] };
  const tpl = fs.readFileSync(TEMPLATE, 'utf8');
  const cur = fs.readFileSync(file, 'utf8');
  const t = headerOf(tpl), c = headerOf(cur);
  if (!t) throw new Error(`雛形 ${TEMPLATE} の 1 行目が「// 雛形: <名前> <版>」の形でない。`);
  if (!c) return { code: 1, lines: [`雛形が新しい: ${file} の 1 行目に雛形の名前と版がない(雛形は ${t.template} ${t.version})`, '直す提案: 次の差分のうち、4 つの差し込み口の外の行を、プロジェクトの adapter.ts に追加する。差し込み口の中身は変えない。', ...lineDiff(cur, tpl)] };
  if (!newer(t.parts, c.parts)) return { code: 0, lines: [`同じか新しい: ${file}(${c.version}。雛形は ${t.version})`] };
  return { code: 1, lines: [`雛形が新しい: ${file} は ${c.version}、雛形は ${t.version}`, '直す提案: 次の差分のうち、4 つの差し込み口の外の行を、プロジェクトの adapter.ts に追加し、頭の版の行を雛形の版にする。差し込み口の中身は変えない。', ...lineDiff(cur, tpl)] };
}

// 失敗の理由と、理由ごとの直し方を、呼ぶ側の中止の表示に渡すため。
class Fail extends Error {
  constructor(reason, next) { super(reason); this.next = next; }
}

// 部品の記録の形の外れの行を返す。Ajv 一式を読めないときは、前提ツールの入れ方を直し方にする。
function problemsOf(data) {
  try { return partProblems(data); } catch (e) {
    // load-ajv.mjs の 1 行の文を、理由と直し方に分けるため。
    const m = /^理由: (.*)。ユーザーが次にすること: (.*)$/su.exec(e.message);
    throw m ? new Fail(m[1], m[2] + '。') : e;
  }
}

// record が書く準備情報のパスと全文を作る。same は、識別と番号と空の字の値を補っただけの今の中身と、書く中身が同じか。none は「なし」を入れた欄と理由。adapter は版を取るアダプタのパスで、ないときは screens/<画面>/adapter.ts とする。
function planRecord(kit, screen, wrote, check, adapter) {
  // --check の値を、合格、未確認、理由付きの不合格の 3 つの形だけに限るため。
  if (!wrote || !/^(合格|未確認|不合格: .+)$/.test(check || '')) throw new Error('--wrote は空でない 1 行、--check は「合格」か「不合格: <理由>」か「未確認」にする。');
  const info = e2ePath(kit, 'info/準備情報.json');
  // 前の形の一式は info/ を持たず、直下の 準備情報.json に記録するため。どちらもないときは記録しない。
  const oldInfo = path.join(kit, '準備情報.json');
  const target = fs.existsSync(info) ? info : fs.existsSync(oldInfo) ? oldInfo : null;
  if (!target) return null;
  const rel = `screens/${screen}/adapter.ts`;
  const file = adapter || e2ePath(kit, 'screens/<画面>/adapter.ts', { 画面: screen });
  // 1 行目の版の行がない adapter.ts(前の版の雛形から作られたもの)は、版を「なし」として記録し、止めないため。
  const h = headerOf(fs.readFileSync(file, 'utf8')) || { template: headerOf(fs.readFileSync(TEMPLATE, 'utf8')).template, version: 'なし' };
  const before = fs.readFileSync(target, 'utf8');
  let previous;
  try { previous = JSON.parse(before); } catch (e) { throw new Fail(`${target} を JSON として読めない(${e.message.split('\n')[0]})`, `${target} を JSON の形に直してから、もう一度実行する。`); }
  const filled = fillEmpty(previous);
  const data = filled.data;
  // 前の版の形を補っただけの違いで、使う人に上書きを聞かないように、今の中身にも同じ補いをしてから比べるため。
  const now = numberItems(filled.data, previous);
  const list = Array.isArray(data[KEY]) ? [...data[KEY]] : [];
  // 記録の 1 件の例(架空の画面。step 8-6 か 8-9 の save-adapter.mjs が書く): e2e/info/準備情報.json の欄「プロジェクトが持つ部品」の
  // "プロジェクトが持つ部品": [{ "file": "screens/会員の一覧/adapter.ts", "template": "testing-ui-with-worst-case-data/adapter.ts", "version": "1.0.0", "wrote": "afterOpen: 開いたあと 1.5 秒待つ", "lastCheck": "合格" }]
  // 欄「識別」と欄「番号」は、number-preparation-items.mjs が補う。
  // --wrote の改行を空白に変え、記録の 1 項目を 1 行に保つため。
  const item = { file: rel, template: h.template, version: h.version, wrote: wrote.replace(/\s*\n\s*/g, ' '), lastCheck: check };
  const k = list.findIndex((x) => x && x.file === rel);
  if (k >= 0) list[k] = item; else list.push(item);
  const after = numberItems({ ...data, [KEY]: list }, previous);
  const bad = problemsOf(after);
  if (bad.length) throw new Fail(`${target} の欄「${KEY}」の記録が、準備情報の形に合わない(${bad.join('、')})`, `${target} の欄「${KEY}」を、理由の行の直し方のとおりに直してから、もう一度実行する。`);
  return { target, after: JSON.stringify(after, null, 2) + '\n', same: isDeepStrictEqual(after, now), none: filled.none, rel, version: h.version };
}

export function record(kit, screen, wrote, check) {
  const p = planRecord(kit, screen, wrote, check);
  if (!p) return { code: 0, lines: ['記録しない: 前の形'] };
  fs.writeFileSync(p.target, p.after);
  return { code: 0, lines: [`書いた: ${p.target} の ${KEY} の ${p.rel}(${p.version}、${check})`, ...p.none.map((x) => `警告: 空の字の欄に「なし」を入れた: ${x.at}。理由: ${x.reason}`)] };
}

// record が書く中身と今の準備情報を比べるだけで、ファイルは書かない。
export function recordPreview(kit, screen, wrote, check, adapter) {
  const p = planRecord(kit, screen, wrote, check, adapter);
  if (!p) return { code: 0, lines: ['記録しない: 前の形'] };
  return { code: 0, lines: [`${p.same ? '同じ' : '違う'}: ${p.target}`] };
}

function opt(argv, name) { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; }

export function main(argv) {
  try {
    const kit = opt(argv, '--kit'), screen = opt(argv, '--screen');
    if (!kit || !screen) throw new TypeError(USAGE);
    const r = argv[0] === 'compare' ? compare(kit, screen)
      : argv[0] === 'record' ? record(kit, screen, opt(argv, '--wrote'), opt(argv, '--check'))
        : argv[0] === 'record-preview' ? recordPreview(kit, screen, opt(argv, '--wrote'), opt(argv, '--check'), opt(argv, '--adapter'))
        : (() => { throw new TypeError(USAGE); })();
    if (r.lines.length) process.stdout.write(r.lines.join('\n') + '\n');
    return r.code;
  } catch (e) {
    process.stderr.write((e instanceof TypeError ? '' : '失敗: ') + e.message + '\n' + (e instanceof Fail ? `ユーザーが次にすること: ${e.next}\n` : ''));
    return 2;
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
