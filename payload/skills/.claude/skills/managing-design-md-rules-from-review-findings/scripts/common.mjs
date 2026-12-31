#!/usr/bin/env node
// 目的: このスキルのスクリプトが import して使う部品。JSON の読み書き、形の確かめ、決定の記録の読み込みとつながりの確かめ、DESIGN.md の読み取り、ハッシュ、失敗の表示をまとめる
// 引数: <取り込む|書き戻す> <動作の引数>(直接実行するとき)。import したときは引数なし
// 読むもの: 引数で渡されたファイルと references/ の形のファイルとつながりの一覧。形の確かめは、同じフォルダの 確かめる.mjs の形 を呼ぶ。決定の記録のつながりの確かめは、画面の見た目の現状調査結果.json と、根拠が指すプロジェクトのファイルも読む
// 書くもの: writeJson に渡されたファイル。決定の記録の形の確かめは、一時ファイルを書き、終わる前に消す
// 終了コード: 直接実行するとき、0 は終わった。1 は入力が決まりに外れた(形、番号、つながりなど)。2 は引数の誤りや読めないファイルなどの失敗。失敗の表示と終了は fail が行う
// 2 つ以上の step が使う理由: 引数の違い
// 動作ごとの引数(引数の行の続き)
//   取り込む:3 つの出どころ(DESIGN.md との突き合わせの指摘の一覧、lint の検査、外部の検査の指摘)の指摘を、回に正規化して、記録の置き場の指摘の回の記録.json に追記する。引数は "<プロジェクトのフォルダ>" "<記録の置き場>" [--ui "<結果のフォルダ>"]... [--ui-root "<結果の置き場>"]... [--lint] [--external "<外部の検査の指摘.json>"]... [--除く <回の識別>]...
//   書き戻す: 承認が今の案の内容のハッシュと合う案だけを、決定の記録.json と書き戻しの記録.json に書き、結果の表示の文を標準出力に出す。承認が古い案、未回答の案、却下の案は書かない。引数は "<プロジェクトのフォルダ>" "<記録の置き場>" "<書き戻しの案.json>" [--決めた日 <YYYY-MM-DD。既定は今日>]
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { INVENTORY_NAME } from '../../共通/scripts/inventory-file.mjs';
import { addRecordIds, fillRecordIds } from '../../共通/scripts/record-ids.mjs';
import { judgeSync, ない字, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';
import { fileQuote } from '../../共通/scripts/fingerprint.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';
import { 直接か } from '../../共通/scripts/shared/動作を選ぶ.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SKILL_DIR = path.dirname(HERE);
export const REFS = path.join(SKILL_DIR, 'references');
export const PREFIXES = ['Colors', 'Typography', 'Layout', 'Elevation', 'Shapes', 'Motion', 'Components', 'Accessibility'];

// 失敗の表示。標準エラーに「理由」と「直し方」を出し、終了コードで終わる
export function fail(code, reason, fix) {
  console.error(止まる文(reason, fix));
  process.exit(code);
}

export class StopError extends Error {
  constructor(code, reason, fix) { super(reason); this.code = code; this.fix = fix; }
}

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// 事実を決まり(rules)に渡し、問題があれば StopError を投げ、なければ出す物を返す。SQL は NUL で字が切れ、片方だけのサロゲートを別の字にするので、事実の字にない私用領域の字に替えて渡し、戻った字で元に戻す
function judged(rules, 事実) {
  const { 替える, 戻す: restore } = 字を替える(事実);
  const sent = 替える(事実);
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(HERE, rules), inputs: { 事実: { 中身: sent } } });
  if (p) throw new StopError(p.終了, restore(p.理由), restore(p.直し方));
  return 出す物;
}

export function readJson(p, what = 'ファイル') {
  let text;
  // 止まる文と終了コードは 決まり/まとめ.sql/読みの止まり.sql が決める
  try { text = fs.readFileSync(p, 'utf8'); } catch (e) { judged('決まり/まとめ.sql/読みの止まり.sql', { 何: `${what}`, 道: `${p}`, 読めない: `${e.code ?? e.message}` }); }
  try { return JSON.parse(text); } catch (e) { judged('決まり/まとめ.sql/読みの止まり.sql', { 何: `${what}`, 道: `${p}`, JSONの誤り: `${e.message}` }); }
}

// 字下げは空白 2 つ、末尾は改行 1 つ。中身が同じときは書かず、false を返す
export function writeJson(p, data) {
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') === text) return false;
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return true;
}

// 形のファイル(references/<形の名前>.schema.json)で JSON のファイルを確かめる。合否と止まる文は 決まり/まとめ.sql/形の止まり.sql が決める。外れたときは StopError を投げる。text を渡すと、ファイルを読まずに、その JSON の字を確かめる
export function guardShape(shapeName, jsonPath, text) {
  const [p] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/形の止まり.sql'), inputs: { 形: { 値: path.join(REFS, `${shapeName}.schema.json`) }, 形の名: { 値: shapeName }, 道: { 値: path.resolve(jsonPath) }, ...(text === undefined ? {} : { 中身の字: { 値: text } }) }, 守る: [] }).問題;
  // 文の片方だけのサロゲートは、標準エラーに出るときと同じ U+FFFD にそろえる
  if (p) throw new StopError(p.終了, p.理由.toWellFormed(), p.直し方.toWellFormed());
}

// つながりの一覧(references/<形の名前>.つながり.json)で、JSON の番号の欄が指す先にあるかを確かめる。合否と止まる文は 決まり/まとめ.sql/つながりの止まり.sql が決める
export function guardLinks(shapeName, jsonPath, baseDir) {
  const list = スキル.part(path.join(REFS, `${shapeName}.つながり.json`));
  const r = spawnSync(process.execPath, [path.join(HERE, '../../共通/scripts/shared', '確かめる.mjs'), 'つながり', list, jsonPath, baseDir], { encoding: 'utf8' });
  // NUL は SQL の字の終わりになるので、文にない私用領域の字に替えて渡し、戻った字で元に戻す
  const mark = ない字(r.stderr);
  const [q] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/つながりの止まり.sql'), inputs: { 終了: { 値: String(r.status) }, 誤りの文: { 値: r.stderr.replaceAll('\0', mark) } } }).問題;
  const back = (s) => s.replaceAll(mark, '\0');
  if (q) throw new StopError(q.終了, `${path.basename(jsonPath)} ${back(q.理由)}`, back(q.直し方));
}

// 形を確かめてから、JSON を読む(読む直前に、同じ形のファイルで確かめるため)
export function readShaped(shapeName, p, what) {
  guardShape(shapeName, p);
  return readJson(p, what);
}

// 決定の記録の中身の形を確かめる。外れの表示に記録のファイル名が出るように、同じ名前の道を渡す
export const guardRecordShape = (record) => guardShape('DESIGN.mdの決定の記録', 'DESIGN.mdの決定の記録.json', JSON.stringify(record));

// 決定の記録を読む。前の版の記録(識別なし)は、識別と行を補ってから形を確かめる。中身と合わない番号があるときは止まる
export function readRecord(p) {
  const record = fillRecordIds(readJson(p, '決定の記録'));
  guardRecordShape(record);
  // 守る は、番号を付ける record-ids.mjs と同じ字で番号を作るため。番号を付け直すと食い違いが消えるので、読んだままの番号を確かめる。合否と止まる文は 決まり/まとめ.sql/決定の記録の止まり.sql が決める
  const [q] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/決定の記録の止まり.sql'), inputs: { 記録の字: { 値: JSON.stringify(record) } }, 守る: ['記録の字'] }).問題;
  if (q) throw new StopError(q.終了, `${path.basename(p)} ${q.理由}`, q.直し方);
  return record;
}

// つながりの一覧(list)の行のすべてを、決まり/まとめ.sql/番号と引用の先.sql で決定の選択か決定の記録(data)と突き合わせた外れの行。place は 画面の見た目の現状調査結果.json があるフォルダ、project は根拠のファイルの基準のフォルダ
export const recordLinkLines = (list, data, place, project) => judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/番号と引用の先.sql'), base: place, inputs: { 一覧: { 中身: { つながり: list } }, 中身: { 中身: data }, プロジェクト: { 値: project === undefined ? null : path.resolve(project) } } }).問題.map((p) => `${p.場所}: ${p.理由}。直し方: ${p.直し方}`);

// 決定の記録(record)の番号と根拠の引用が、指す先にあるかを確かめる。before は書き戻す前の記録、inventoryDir は 画面の見た目の現状調査結果.json のフォルダ、projectDir は根拠のファイルの基準のフォルダ
export function guardRecordLinks(record, before, inventoryDir, projectDir) {
  // 現状調査結果が壊れているときに、理由と直し方を表示して止まるため、先に読む
  readJson(path.join(inventoryDir, INVENTORY_NAME), INVENTORY_NAME);
  const list = readJson(スキル.part(path.join(REFS, 'DESIGN.mdの決定の記録.つながり.json')), 'つながりの一覧').つながり;
  // 合否と止まる文は 決まり/まとめ.sql/書き戻す記録のつながり.sql が決める
  const [q] = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/書き戻す記録のつながり.sql'), base: inventoryDir, inputs: { 一覧: { 中身: list }, 記録: { 中身: record }, 前の記録: { 中身: before }, プロジェクト: { 値: projectDir === undefined ? null : path.resolve(projectDir) }, 突き合わせ: { 値: path.join(HERE, '決まり/まとめ.sql/番号と引用の先.sql') } } }).問題;
  if (q) throw new StopError(q.終了, q.理由, q.直し方);
}

// テキストのファイルを読む。読めないときは、終了コード 2 の止まり方にする
export function readText(p, what) {
  try { return fs.readFileSync(p, 'utf8'); } catch (e) { judged('決まり/まとめ.sql/読みの止まり.sql', { 何: `${what}`, 道: `${p}`, 読めない: `${e.code ?? e.message}` }); }
}

// スクリプトの本体を包み、StopError を失敗の表示と終了コードに変える
export function main(body) {
  try { body(); } catch (e) {
    if (e instanceof StopError) fail(e.code, e.message, e.fix);
    throw e;
  }
}

// 引数を、位置の引数と、`--名前 値` の組と、値のない `--名前` に分ける。同じ名前は配列に集める
export function parseArgs(argv, flags = []) {
  const positional = [];
  const named = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const name = a.slice(2);
      if (flags.includes(name)) named[name] = true;
      else { (named[name] ??= []).push(argv[i + 1]); i += 1; }
    } else positional.push(a);
  }
  return { positional, named };
}

// 空白の連続を 1 つにして前後を除く(引用を突き合わせるとき、字下げの違いを無視するため)
export const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

export const pad2 = (n) => String(n).padStart(2, '0');

// 日時の文字列(YYYY-MM-DDTHH:MM)を、ローカル時刻の今から作る
export function nowStamp(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// DESIGN.md を読み、front matter のトークンの名前と、規則の塊と、節ごとの最大の番号を決める
export function parseDesignMd(text) {
  const lines = text.split('\n');
  const tokens = [];
  if (lines[0].trim() === '---') {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    let group = null;
    let name = null;
    for (const l of lines.slice(1, end < 0 ? lines.length : end)) {
      let m;
      // 字下げのない「colors:」の行は、トークンの組の始まり(組の名前を覚える)
      if ((m = l.match(/^([A-Za-z]+):\s*$/))) { group = m[1]; name = null; continue; }
      if (!group || !['colors', 'rounded', 'spacing', 'typography', 'components'].includes(group)) continue;
      // 字下げ 2 つの行は、トークンの名前。colors、rounded、spacing は、値が同じ行にあるものだけを名前に数える
      if ((m = l.match(/^ {2}([A-Za-z0-9_-]+):\s*(.*)$/))) {
        name = m[1];
        if (m[2] !== '' && ['colors', 'rounded', 'spacing'].includes(group)) tokens.push(`${group}.${name}`);
      } else if ((m = l.match(/^ {4}([A-Za-z0-9_-]+):\s*(.*)$/)) && name && ['typography', 'components'].includes(group)) {
        tokens.push(`${group}.${name}.${m[1]}`);
      }
    }
  }
  const rules = [];
  const max = Object.fromEntries(PREFIXES.map((p) => [p, 0]));
  lines.forEach((l, i) => {
    // 規則の見出し「### Colors-01: 規則の文」を、頭の語と番号と文に分ける
    const m = l.match(new RegExp(`^### (${PREFIXES.join('|')})-([0-9]{2,}): (.*)$`));
    if (!m) return;
    const rule = { 見出し: `${m[1]}-${m[2]}`, 頭の語: m[1], 番号: Number(m[2]), 規則の文: m[3].trim(), 行: i + 1, 消した: m[3].trim() === '(消した規則)', 項目: {} };
    for (let j = i + 1; j < lines.length && !/^#{1,3} /.test(lines[j]); j += 1) {
      // 規則の塊の「- 重さ: 直す」のような行を、項目の名前と値に分ける
      const f = lines[j].match(/^- (出典|決まりの対象|重さ|確かめる場所|合格の例|違反の例|トークン|番号の由来): (.*)$/);
      if (f) rule.項目[f[1]] = f[2].trim();
    }
    // 「S1 foundations/a.md 「引用」」の形の出典を、文書の id とファイルと引用に分ける
    const s = (rule.項目.出典 ?? '').match(/^(S[0-9]+)(?: (\S+))? 「(.*)」$/);
    rule.出典 = s ? { '文書の id': s[1], ファイル: s[2] ?? null, 文: s[3] } : null;
    rules.push(rule);
    max[m[1]] = Math.max(max[m[1]], rule.番号);
  });
  return { tokens, rules, max };
}

// 書き出す.mjs の --事実 で呼ぶ。決まり/まとめ.sql/classify-repeats.sql に、形を確かめて読んだ指摘の回の記録と書き戻しの記録と、DESIGN.md の読み取りの結果を渡す。値「仕分け」があるとき(決まり/まとめ.sql/書き戻しの案.sql)は、書き戻しの記録の代わりに、決定の記録と仕分け結果と判断の結果を渡す。読めないか形に合わないときは、理由を渡して決まりが止める
export default (値) => {
  if (値.プロジェクト === undefined || 値.記録の置き場 === undefined) return {};
  const [project, dir] = [path.resolve(値.プロジェクト), path.resolve(値.記録の置き場)];
  const runs = () => readShaped('指摘の回の記録', path.join(dir, '指摘の回の記録.json'), '指摘の回の記録').回;
  const design = () => parseDesignMd(readText(path.join(project, 'DESIGN.md'), 'DESIGN.md'));
  try {
    if (値.仕分け !== undefined && 値.判断 !== undefined) return { 入力: { 決定: readRecord(path.join(project, 'DESIGN.mdの決定の記録.json')), 設計: design(), 回: runs(), 仕分け: readShaped('仕分け結果', path.resolve(値.仕分け), '仕分け結果'), 判断: readShaped('判断の結果', path.resolve(値.判断), '判断の結果') } };
    const 回 = runs();
    const log = path.join(dir, '書き戻しの記録.json');
    const 記録 = fs.existsSync(log) ? readShaped('書き戻しの記録', log, '書き戻しの記録').記録 : [];
    return { 入力: { 回, 記録, 設計: design() } };
  } catch (e) { if (e instanceof StopError) return { 読みの誤り: { 理由: e.message, 直し方: e.fix, 終了: e.code } }; throw e; }
};

// ここから、動作「取り込む」
const UI = 'checking-ui-against-design-md';
const SCREEN_EXTS = new Set(['css', 'scss', 'html', 'htm', 'jsx', 'tsx']);

// 引用([{番, file, 始, 終, quote, kind}])が、今のファイルの行にあるかを 決まり/まとめ.sql/引用の場所.sql で確かめ、ない物の 番 → 理由の文 を返す。確かめる行は、決まりが選ぶ
const quoteProblems = (projectDir, list) => new Map(judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/引用の場所.sql'), base: projectDir, inputs: { 引用: { 中身: list.map((q) => ({ ...q, 頭: norm(q.quote).slice(0, 30) })) } } }).問題.map((p) => [Number(p.場所), p.理由]));

// 規則の識別と日時の決め方は、出どころごとに違う。ここでは 1 件の回の記録の形にそろえる
function fromUi(folder, projectDir, exclude) {
  const base = path.basename(folder.replace(/\/$/, ''));
  // 結果のフォルダの名前 <YYYY-MM-DD-HHMM> を、回の日時にするために分ける
  const m = base.match(/^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})$/);
  // 名前の形の合否は 決まり/まとめ.sql/取り込みの止まり.sql が決める
  judged('決まり/まとめ.sql/取り込みの止まり.sql', { 名前: base });
  const file = path.join(folder, '指摘の一覧.json');
  const sarif = readJson(file, '指摘の一覧');
  const id = `ui-${sha256(fs.readFileSync(file, 'utf8')).slice(0, 16)}`;
  // --除く で外した回は、形とつながりと引用を確かめずに飛ばす
  if (exclude.includes(id)) return null;
  guardShape('指摘の一覧', file);
  guardLinks('指摘の一覧', file, projectDir);
  const run = sarif.runs[0];
  const ruleText = new Map(run.tool.driver.rules.map((r) => [r.id, r.fullDescription.text]));
  const checks = [];
  const findings = [];
  const quoted = quoteProblems(projectDir, run.results.map((r, 番) => {
    const at = r.locations?.[0]?.physicalLocation;
    const 始 = at?.region.startLine;
    return { 番, file: at?.artifactLocation.uri, 始, 終: at?.region.endLine ?? 始, quote: at?.region.snippet.text, kind: r.properties.kind };
  }));
  for (const [i, r] of run.results.entries()) {
    const p = r.properties;
    // 前の回の写し(なくなった)と、直さないと決めた箇所は、今回の繰り返しに数えない
    if (p['前の回との比較'] === 'なくなった' || p['直さない記録との照合'] === '直さないと決めた') continue;
    const loc = r.locations?.[0]?.physicalLocation;
    const fileName = loc?.artifactLocation.uri ?? null;
    const start = loc?.region.startLine ?? null;
    const quote = loc?.region.snippet.text ?? null;
    // 行を持たない指摘の snippet は、引用の代わりの文(ファイルのパスか URL と場所)のことがある。回の記録の引用は、規則の「違反の例」になるので、行を持つ指摘の引用だけを残す
    const real = start !== null;
    checks.push({ 番号: `${p.number}`, 合わない: quoted.get(i) ?? null, 推し量り: p['画面']?.file_guessed ?? null });
    // 引用のないコードの指摘は、引用の代わりの文が同じファイルで同じになる。別の行の指摘を 1 箇所と数えないように、突き合わせの側がファイルと行から作った指紋の値を識別に使う。前の版は、この指紋も fileQuote/v1 の名前で書くので、名前でなく、行を持たないことで見分ける
    const byLine = fileName && start === null && p['画面'] === undefined ? Object.values(r.partialFingerprints)[0].split(':')[1] : null;
    findings.push({
      識別: byLine ? `fileQuote/v1:${byLine}` : fileQuote(fileName ?? r.ruleId, quote ?? r.message.text), 番号: '', 単位: r.ruleId, 規則の文: ruleText.get(r.ruleId),
      重さ: p['重さ'], ファイル: fileName, 行: real ? start : null, 引用: real ? quote : null, 画面の指摘: p['画面'] !== undefined, 文: r.message.text,
    });
  }
  // 引用が合わない指摘で止めるか、行と引用を空にして残すかは 決まり/まとめ.sql/取り込みの止まり.sql が決める
  for (const k of judged('決まり/まとめ.sql/取り込みの止まり.sql', { 回: { base, id }, 指摘: checks }).空にする) Object.assign(findings[k], { 行: null, 引用: null });
  return { 回の識別: id, 出どころ: UI, 日時: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`, 元のファイル: path.relative(projectDir, file), 指摘: findings };
}

// lint のメッセージの、値(引用符の中、色の値、数値と単位)を <値> にして、繰り返しを数える単位にする
export function lintUnit(message) {
  return message.replace(/"[^"]*"/g, '"<値>"').replace(/#[0-9a-fA-F]{3,8}\b/g, '<値>').replace(/\b\d+(\.\d+)?(px|rem|em|%)?/g, '<値>').trim();
}

function screenFiles(projectDir) {
  let names;
  try { names = execFileSync('git', ['-C', projectDir, 'ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean); } catch {
    names = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '.git', '.design-md-lint'].includes(e.name)) continue;
        if (e.isDirectory()) walk(path.join(dir, e.name)); else names.push(path.relative(projectDir, path.join(dir, e.name)));
      }
    };
    walk(projectDir);
  }
  return names.filter((n) => SCREEN_EXTS.has(path.extname(n).slice(1).toLowerCase()) && !n.split('/').includes('node_modules') && !n.startsWith('.design-md-lint/')).sort();
}

function fromLint(projectDir) {
  const checker = path.join(projectDir, '.design-md-lint', 'check-file.mjs');
  if (!fs.existsSync(checker)) throw new StopError(2, `${checker} がない。lint の仕組みが入っていない`, 'スキル setting-up-design-md-lint-hook を流して lint を入れてから、もう一度実行する');
  const findings = [];
  const raw = [];
  for (const rel of screenFiles(projectDir)) {
    const abs = path.join(projectDir, rel);
    const r = spawnSync(process.execPath, [checker], { input: JSON.stringify({ tool_input: { file_path: abs }, cwd: projectDir }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir } });
    // 9 は、lint のパッケージがないか、壊れている(step 3-1 が、入れてよいかを聞いて、入れて、続ける)
    // hook の検査は、足りないパッケージを終了コード 2 で返す(規則の違反と同じ番号)ので、標準エラーの文で分ける
    const lacks = r.status !== 0 && /lint のパッケージが足りず|node_modules にない|Cannot find (?:module|package) ['"](?![./\\]|[A-Za-z]:)/.test(r.stderr);
    if (r.status === 1 || lacks) {
      throw new StopError(lacks ? 9 : 2, `lint を動かせなかった(${rel}): ${r.stderr.trim().slice(0, 200)}`, lacks ? 'lint のパッケージを入れてよいかを 1 回だけ聞き、入れて、同じコマンドを実行し直して続ける(SKILL.md の step 3-1)。' : '理由が挙げる lint の設定を直してから、もう一度実行する');
    }
    for (const line of r.stderr.split('\n')) {
      // hook の検査が出す「- <パス>:<行>:<列> <メッセージ>」の行を、パスと位置とメッセージに分ける
      const m = line.match(/^- (.+?):(\d+):(\d+) (.+)$/);
      if (!m) continue;
      const lineNo = Number(m[2]);
      const text = (fs.readFileSync(abs, 'utf8').split('\n')[lineNo - 1] ?? '').trim();
      raw.push(`${m[1]}:${m[2]}:${m[3]} ${m[4]}`);
      findings.push({
        識別: fileQuote(m[1], text || m[4]), 番号: '', 単位: `lint:${lintUnit(m[4])}`, 規則の文: lintUnit(m[4]), 重さ: '直す',
        ファイル: m[1], 行: lineNo, 引用: text || null, 画面の指摘: false, 文: m[4],
      });
    }
  }
  raw.sort();
  return { 回の識別: `lint-${sha256(raw.join('\n')).slice(0, 16)}`, 出どころ: 'lint', 日時: nowStamp(), 元のファイル: null, 指摘: findings };
}

function fromExternal(file, projectDir, exclude) {
  const data = readJson(file, '外部の検査の指摘');
  const id = `${data.出どころ === 'axe-core' ? 'axe' : 'vrt'}-${sha256(fs.readFileSync(file, 'utf8')).slice(0, 16)}`;
  if (exclude.includes(id)) return null;
  guardShape('外部の検査の指摘', file);
  const problems = [...quoteProblems(projectDir, data.指摘.map((f, 番) => ({ 番, file: f.ファイル, 始: f.行, 終: f.行, quote: f.引用 }))).values()];
  const findings = data.指摘.map((f) => {
    return {
      識別: fileQuote(f.ファイル ?? f.単位, f.引用 ?? f.文), 番号: '', 単位: f.単位, 規則の文: f.規則の文, 重さ: f.重さ,
      ファイル: f.ファイル, 行: f.行, 引用: f.引用, 画面の指摘: f.画面の指摘, 文: f.文,
    };
  });
  // 引用が合わない指摘があれば止めるかは 決まり/まとめ.sql/取り込みの止まり.sql が決める
  judged('決まり/まとめ.sql/取り込みの止まり.sql', { 外部: { file: `${file}`, id }, 合わない: problems });
  return { 回の識別: id, 出どころ: data.出どころ, 日時: data.日時, 元のファイル: path.relative(projectDir, file), 指摘: findings };
}

// 結果の置き場の直下から、名前が <YYYY-MM-DD-HHMM> で、指摘の一覧.json を持つフォルダを、名前の順に集める。見つからないときは 0 件
export function uiFoldersIn(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((n) => /^\d{4}-\d{2}-\d{2}-\d{4}$/.test(n) && fs.existsSync(path.join(root, n, '指摘の一覧.json'))).sort().map((n) => path.join(root, n));
}

export function collect(projectDir, recordDir, opts) {
  const uiFolders = [...(opts.ui ?? []), ...(opts.uiRoot ?? []).flatMap(uiFoldersIn)];
  // 出どころが 0 件かは 決まり/まとめ.sql/取り込みの止まり.sql が決める
  judged('決まり/まとめ.sql/取り込みの止まり.sql', { 出どころ: { ui: uiFolders.length, lint: Boolean(opts.lint), external: (opts.external ?? []).length } });
  const exclude = opts.除く ?? [];
  const runs = [
    ...uiFolders.map((f) => fromUi(f, projectDir, exclude)),
    ...(opts.lint ? [fromLint(projectDir)] : []),
    ...(opts.external ?? []).map((f) => fromExternal(f, projectDir, exclude)),
  ].filter((r) => r !== null && !exclude.includes(r.回の識別));
  const recordPath = path.join(recordDir, '指摘の回の記録.json');
  const record = fs.existsSync(recordPath) ? readShaped('指摘の回の記録', recordPath, '指摘の回の記録') : { 回: [] };
  const have = new Set(record.回.map((r) => r.回の識別));
  const added = [];
  const existing = [];
  for (const r of runs) {
    if (have.has(r.回の識別)) { existing.push(r.回の識別); continue; }
    // 番号は、回の中の通し番号。同じ識別の指摘が回の中に 2 件以上あっても、番号で見分ける
    r.指摘.forEach((f, i) => { f.番号 = `F${String(i + 1).padStart(3, '0')}`; });
    record.回.push(r);
    have.add(r.回の識別);
    added.push(r.回の識別);
  }
  // 日時の順、同じ日時は回の識別の順に並べ、取り込む順に依らず同じ並びにする
  record.回.sort((a, b) => (a.日時 < b.日時 ? -1 : a.日時 > b.日時 ? 1 : a.回の識別 < b.回の識別 ? -1 : 1));
  if (added.length) {
    writeJson(recordPath, record);
    guardShape('指摘の回の記録', recordPath);
  }
  return { 追加した回: added, 既にあった回: existing };
}

// ここから、動作「書き戻す」
const KIND_TO_LOG = { 規則の追加: '書き戻した', 規則の強化: '書き戻した', 機械へ移す: '移した', 剪定: '剪定した' };

// 決定の記録の写しに、承認した案を反映した新しい記録を返す。元の記録は変えない
export function applyPlansToRecord(record, plans) {
  const next = structuredClone(record);
  for (const p of plans) {
    if (p.種類 === '剪定') {
      next.規則 = next.規則.filter((r) => r.見出し !== p.消す規則);
      if (!next.消す規則.includes(p.消す規則)) next.消す規則.push(p.消す規則);
      continue;
    }
    const rule = structuredClone(p.決定の記録に書く規則);
    const at = next.規則.findIndex((r) => r.見出し === rule.見出し);
    if (at >= 0) next.規則[at] = rule; else next.規則.push(rule);
    next.規則の番号の最大[rule.頭の語] = Math.max(next.規則の番号の最大[rule.頭の語] ?? 0, rule.番号);
  }
  return next;
}

// 最も新しい画面の見た目の現状調査結果のフォルダ(つながりの確かめの基準)を決める
export function inventoryDir(projectDir) {
  const root = path.join(projectDir, 'design-inventory-results');
  const names = fs.existsSync(root) ? fs.readdirSync(root).filter((n) => fs.existsSync(path.join(root, n, '画面の見た目の現状調査結果.json'))).sort() : []; // フォルダの名前は日時なので、名前の順の最後が最も新しい
  if (!names.length) throw new StopError(2, `${root} の下に画面の見た目の現状調査結果.json がない`, 'スキル reporting-repository-design-inventory を流してから、もう一度実行する');
  return path.join(root, names.at(-1));
}

export function apply(projectDir, recordDir, planPath, day) {
  const plan = readShaped('書き戻しの案', planPath, '書き戻しの案');
  const approvalPath = path.join(recordDir, '承認の記録.json');
  const approvals = fs.existsSync(approvalPath) ? readShaped('承認の記録', approvalPath, '承認の記録').承認 : [];
  // 案の仕分けは 決まり/まとめ.sql/承認の仕分け.sql が決める
  const sorted = judgeSync({ rules: path.join(HERE, '決まり/まとめ.sql/承認の仕分け.sql'), inputs: { 案: { 中身: plan.案 }, 承認: { 中身: approvals } } }).出す物;
  const status = Object.fromEntries(Object.entries(sorted).map(([k, list]) => [k, list.map((i) => plan.案[i])]));
  const lines = ['**書き戻しの結果**'];
  const show = (label, list) => lines.push(`- ${label}: ${list.length === 0 ? 'なし' : list.map((p) => `${p.番号} ${p.種類} ${p.規則の番号}(単位 ${p.単位})`).join('、')}`);
  show('書いた案', status.書く);
  show('承認が古いので聞き直す案', status.聞き直す);
  show('未回答の案', status.未回答);
  show('却下の案', status.却下);
  if (status.書く.length) {
    const recordPath = path.join(projectDir, 'DESIGN.mdの決定の記録.json');
    // 規則を変えると通し番号の並びが変わるので、書く直前に番号を付け直す
    const before = readRecord(recordPath);
    const next = addRecordIds(applyPlansToRecord(structuredClone(before), status.書く));
    guardRecordShape(next);
    guardRecordLinks(next, before, inventoryDir(projectDir), projectDir);
    const wrote = writeJson(recordPath, next);
    lines.push(`- 決定の記録: ${path.relative(projectDir, recordPath)}(${wrote ? '書き換えた' : '変更なし'})`);
    const runsPath = path.join(recordDir, '指摘の回の記録.json');
    const runs = readShaped('指摘の回の記録', runsPath, '指摘の回の記録').回;
    const latest = runs.at(-1);
    const logPath = path.join(recordDir, '書き戻しの記録.json');
    const log = fs.existsSync(logPath) ? readShaped('書き戻しの記録', logPath, '書き戻しの記録') : { 記録: [] };
    for (const p of status.書く) {
      const id = `rec-${sha256(`${p.単位}|${p.種類}|${latest.回の識別}`).slice(0, 16)}`;
      // 同じ状態で 2 回流しても、同じ記録を 2 件にしない
      if (log.記録.some((r) => r.識別 === id)) continue;
      log.記録.push({
        識別: id, 番号: `W${String(log.記録.length + 1).padStart(3, '0')}`, 単位: p.単位,
        種類: KIND_TO_LOG[p.種類], 回の識別: latest.回の識別, 回の日時: latest.日時, 規則の番号: p.規則の番号, 写し先: p.写し先, 移した先: p.移す先, 決めた日: day,
      });
    }
    writeJson(logPath, log);
    guardShape('書き戻しの記録', logPath);
    const next2 = ['generating-design-md-and-system-html'];
    if (status.書く.some((p) => p.種類 === '機械へ移す' || p.種類 === '剪定')) next2.push('setting-up-design-md-lint-hook');
    lines.push(`- 次に流すスキル: ${next2.join("、")}${next2.length > 1 ? "(この順)" : ""}`);
  }
  return lines.join('\n');
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const ACTIONS = {
  取り込む: (argv) => {
    const { positional, named } = parseArgs(argv, ['lint']);
    if (positional.length !== 2) throw new StopError(2, '引数が足りない', 'node common.mjs 取り込む "<プロジェクトのフォルダ>" "<記録の置き場>" [--ui <結果のフォルダ>] [--lint] [--external <ファイル>] の形で実行する');
    if (!named.ui && !named['ui-root'] && !named.lint && !named.external) throw new StopError(2, '出どころの指定がない', '--ui、--ui-root、--lint、--external のどれかを 1 つ以上付ける');
    const result = collect(path.resolve(positional[0]), path.resolve(positional[1]), { ui: named.ui?.map((f) => path.resolve(f)), uiRoot: named['ui-root']?.map((f) => path.resolve(f)), lint: named.lint, external: named.external?.map((f) => path.resolve(f)), 除く: named['除く'] });
    console.log(JSON.stringify(result));
  },
  書き戻す: (argv) => {
    const { positional, named } = parseArgs(argv);
    if (positional.length !== 3) throw new StopError(2, '引数が足りない', 'node common.mjs 書き戻す "<プロジェクトのフォルダ>" "<記録の置き場>" "<書き戻しの案.json>" の形で実行する');
    const day = named['決めた日']?.[0] ?? today();
    // --決めた日 は、記録の欄「決めた日」の形(YYYY-MM-DD)だけを受ける
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new StopError(2, `--決めた日 の値 ${day} が YYYY-MM-DD の形でない`, '日付を YYYY-MM-DD の形で渡す');
    const [projectDir, recordDir, planPath] = positional.map((p) => path.resolve(p));
    console.log(apply(projectDir, recordDir, planPath, day));
  },
};

if (直接か(import.meta.url)) {
  main(() => {
    const [action, ...argv] = process.argv.slice(2);
    if (!Object.hasOwn(ACTIONS, action ?? '')) throw new StopError(2, '動作の名前がない', 'node common.mjs <取り込む|書き戻す> <動作の引数> の形で実行する');
    ACTIONS[action](argv);
  });
}
