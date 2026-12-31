#!/usr/bin/env node
// 目的: プロジェクトが持つ部品 screens/<画面>/adapter.ts の、雛形との版の比べと、info/準備情報.json の欄「プロジェクトが持つ部品」への記録と、記録の書く中身と今の準備情報との比べを行う。記録を書くときは、準備情報の項目の欄「識別」と欄「番号」と、前の版が空の字で書いた値も補う。スキルはプロジェクトの adapter.ts を上書きせず、雛形が新しいときは差分と直す提案だけを出す。
// 引数: compare --kit "<準備の一式のフォルダ>" --screen "<画面>" か、record --kit "<準備の一式のフォルダ>" --screen "<画面>" --wrote "<何を調べて書いたかの 1 行>" --check "<合格 か 不合格: <理由> か 未確認>" か、record-preview に record と同じ引数と [--adapter "<版を取るアダプタのパス>"]
// 読むもの: このスクリプトの 1 つ上のフォルダの assets/adapter.ts(雛形)と ../共通/assets/e2e-layout.json、<準備の一式のフォルダ>/screens/<画面>/adapter.ts(record-preview で --adapter があるときは、そのファイル)、<準備の一式のフォルダ>/info/準備情報.json、../共通/references/準備情報.schema.json(read-preparation-info.mjs が読む)
// 書くもの: record のときだけ <準備の一式のフォルダ>/info/準備情報.json(欄「プロジェクトが持つ部品」の 1 件を追加するか直し、項目の「識別」と「番号」がないときと、空の字の値があるときは補う。ほかの値は変えない)。前の形の一式(info/準備情報.json がなく、直下に 準備情報.json がある)では直下の 準備情報.json に書く。どちらもないときは書かず、「記録しない: 前の形」を標準出力に出す。アダプタの 1 行目に「// 雛形: <名前> <版>」の行がないときは、版を「なし」として記録する。record が空の字の欄に「なし」を入れたときは、欄ごとに「警告: 」の 1 行を出す。record-preview は何も書かず、record が書く中身を、今の中身に識別と番号と空の字の値を補ったものと比べた「同じ: <準備情報のパス>」か「違う: <準備情報のパス>」か「記録しない: 前の形」の 1 行を出す
// 終了コード: 0 は compare で版が同じかプロジェクトのファイルがないか、record で書けたか記録しない、record-preview で比べられた。1 は compare で雛形の版のほうが新しい(差分と直す提案を標準出力に出す)。2 は引数の誤りか、ファイルを読めないか、部品の記録の形が違う(標準エラーに「失敗: 」の行と、直し方が決まるときは「ユーザーが次にすること: 」の行)
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { judgeSync, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { e2ePath } from '../../共通/scripts/e2e-layout.mjs';
import { numberItems } from '../../共通/scripts/number-preparation-items.mjs';
import { fillEmpty, partProblems } from '../../共通/scripts/read-preparation-info.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE = path.join(here, '..', 'assets', 'adapter.ts');
const KEY = 'プロジェクトが持つ部品';
const USAGE = '使い方: node project-parts.mjs compare --kit "<準備の一式のフォルダ>" --screen "<画面>" か、record --kit "<準備の一式のフォルダ>" --screen "<画面>" --wrote "<1 行>" --check "<合格 か 不合格: <理由> か 未確認>" か、record-preview に record と同じ引数と [--adapter "<版を取るアダプタのパス>"]';

// 頭の 1 行「// 雛形: <雛形の名前> <版>」から、名前と版を取る。版は <整数>.<整数>.<整数> とする。
export function headerOf(text) {
  // 頭の 1 行だけを見て、雛形の名前と、点で区切った 3 つの整数の版を取り出すため。
  const m = String(text).split('\n')[0].match(/^\/\/ 雛形: (\S+) (\d+)\.(\d+)\.(\d+)$/);
  return m ? { template: m[1], version: `${m[2]}.${m[3]}.${m[4]}` } : null;
}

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

// 版の比べと出す行は、決まり 決まり/まとめ.sql/check-adapter-version.sql が決める。雛形のほうが新しいときだけ、差分を続ける。
export function compare(kit, screen) {
  const file = e2ePath(kit, 'screens/<画面>/adapter.ts', { 画面: screen });
  const r = judgeSync({ rules: path.join(here, '決まり/まとめ.sql/check-adapter-version.sql'), inputs: { 部品: { 値: file }, 雛形: { 値: TEMPLATE } } });
  if (r.問題.length) throw new Error(r.問題[0].理由);
  const { 行, 差分 } = r.出す物;
  return 差分 ? { code: 1, lines: [...行, ...lineDiff(fs.readFileSync(file, 'utf8'), fs.readFileSync(TEMPLATE, 'utf8'))] } : { code: 0, lines: 行 };
}

// 失敗の理由と、理由ごとの直し方を、呼ぶ側の中止の表示に渡すため。
class Fail extends Error {
  constructor(reason, next, code = 2) { super(reason); this.next = next; this.code = code; }
}

// 部品の記録の形の外れの行を返す。形のファイルを読めないときは、その文の「次にすること」を直し方にする。
function problemsOf(data) {
  try { return partProblems(data); } catch (e) {
    // 確かめる.mjs の 1 行の文を、理由と直し方に分けるため。
    const m = /^理由: (.*)。ユーザーが次にすること: (.*)$/su.exec(e.message);
    throw m ? new Fail(m[1], m[2] + '。') : e;
  }
}

// NUL と片方だけのサロゲートは、SQL を通すと字が変わる。欄の名前と値の中のその字を、値にない私用領域の字に替えて run に渡し、run が返した値の字は元に戻して返す。
function throughSql(value, run) {
  const text = JSON.stringify(value);
  const { 替える: send, 戻す } = 字を替える(value);
  // NUL と、対にならないサロゲートを、1 種ずつ別の字にするため。
  const sent = JSON.parse(text, (_, v) => {
    if (typeof v === 'string') return send(v);
    return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [send(k), x])) : v;
  });
  const got = run(sent);
  // 私用領域の字のうち、替えた字だけを元に戻すため。
  return 戻す(got);
}

// 引数の形と記録の形の合否は、決まり 決まり/まとめ.sql/check-part-record.sql が決める。外れの 1 件(ないときは undefined)を返す。
const recordProblem = (values) => throughSql(values, (sent) => judgeSync({ rules: path.join(here, '決まり/まとめ.sql/check-part-record.sql'), inputs: { 記録: { 中身: sent } } }).問題)[0];

// record が書く準備情報のパスと全文を作る。same は、識別と番号と空の字の値を補っただけの今の中身と、書く中身が同じか。none は「なし」を入れた欄と理由。adapter は版を取るアダプタのパスで、ないときは screens/<画面>/adapter.ts とする。
function planRecord(kit, screen, wrote, check, adapter) {
  const wrong = recordProblem({ wrote: String(wrote || ''), check: String(check || '') });
  if (wrong) throw new Error(wrong.理由);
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
  try { previous = JSON.parse(before); } catch (e) {
    const bad = throughSql({ 道: target, 行: e.message.split('\n')[0] }, (sent) => judgeSync({ rules: path.join(here, '決まり/まとめ.sql/止まりの文.sql'), inputs: { 段: { 値: '準備情報を読めない' }, 事実: { 中身: sent } } }).問題)[0];
    throw new Fail(bad.理由, bad.直し方, bad.終了);
  }
  const filled = fillEmpty(previous);
  const data = filled.data;
  // 前の版の形を補っただけの違いで、使う人に上書きを聞かないように、今の中身にも同じ補いをしてから比べるため。
  const now = numberItems(filled.data, previous);
  // 今の欄を引き継ぐかは、決まり 決まり/まとめ.sql/check-part-record.sql が決める
  const field = data[KEY];
  const { 引き継ぐ } = judgeSync({ rules: path.join(here, '決まり/まとめ.sql/check-part-record.sql'), inputs: { 記録: { 中身: { 欄の型: field === undefined ? 'なし' : Array.isArray(field) ? 'array' : field === null ? 'null' : typeof field } } } }).出す物;
  const list = 引き継ぐ ? [...field] : [];
  // 記録の 1 件の例(架空の画面。step 8-6 か 8-9 の save-adapter.mjs が書く): e2e/info/準備情報.json の欄「プロジェクトが持つ部品」の
  // "プロジェクトが持つ部品": [{ "file": "screens/会員の一覧/adapter.ts", "template": "checking-ui-breakage/adapter.ts", "version": "1.0.0", "wrote": "afterOpen: 開いたあと 1.5 秒待つ", "lastCheck": "合格" }]
  // 欄「識別」と欄「番号」は、number-preparation-items.mjs が補う。
  // --wrote の改行を空白に変え、記録の 1 項目を 1 行に保つため。
  const item = { file: rel, template: h.template, version: h.version, wrote: wrote.replace(/\s*\n\s*/g, ' '), lastCheck: check };
  const k = list.findIndex((x) => x && x.file === rel);
  if (k >= 0) list[k] = item; else list.push(item);
  const after = numberItems({ ...data, [KEY]: list }, previous);
  const bad = recordProblem({ 対象: target, 外れ: throughSql(after, problemsOf) });
  if (bad) throw new Fail(bad.理由, bad.直し方);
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
    return e instanceof Fail ? e.code : 2;
  }
}

// リンクを通ったパスで直接実行しても動くように、実体のパスで比べる
if (直接か(import.meta.url)) process.exit(main(process.argv.slice(2)));
