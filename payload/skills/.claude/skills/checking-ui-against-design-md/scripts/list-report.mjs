#!/usr/bin/env node
// 目的: 指摘の一覧.json(SARIF)から、一覧の中身を組み立て(buildModel)、人が読んで直す指摘を選べる 1 ファイルの HTML(renderHtml)に書き出す部品。HTML の画面「直す指摘を選ぶ」は、selection-screen.js の部品で、最初は何も選ばれていない状態から、チェックした指摘だけを直す文(1 行目「<結果のフォルダ> の指摘を直して。」、2 行目「一覧の版: <先頭 12 桁>」、3 行目から「1、3 を直して。」「9 は案 2。」「7 は 80 で直して。」「4 は直さない(理由)。」のうち当たる行)を作り、クリップボードに写す。HTML は、ファイルを保存も書き換えもしない。HTML の章の本文は、一覧の JSON から作る内部の文字列(renderBody)を HTML にして作り、この文字列はファイルに書かない。表示の名前は、前の回と比べた状態と直さない記録との突き合わせから list-sarif.mjs の displayOf が決める。step 8-4 では、HTMLを作る.mjs(定義 決まり/一覧の画面.json)が htmlOf を呼び、書く
// 引数: なし(部品。実行しない)
// 読むもの: スキルのフォルダの ../共通/assets/skill-output.css(HTML の <style> の先頭に入れる)と ../共通/assets/skill-output-theme.js(<style> のあとの <script> に入れる)と、buildModel が <一時フォルダのパス> の 確定した入力.json、DESIGN.mdの規則の一覧.json と、一覧の JSON(指摘の一覧.json か調べ直しの結果.json)と、直さないと決めた箇所の一覧.json(あるとき)と ../共通/references/直さないと決めた箇所の一覧.schema.json を読む。止まる条件と文は references/まとめ.sql/一覧の画面の止め.sql が決める
// 書くもの: なし
// 終了コード: htmlOf は、読めないか一覧に足りない物があるときは 2、一時フォルダの JSON が形に合わないときは 1 で、理由の 2 行を出して終わる。ほかの関数は ListError を投げる
import スキル from '../../共通/scripts/スキル.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OTHER, NEW_FIXED, NEW_OTHER, SELECTABLE_LABELS, listVersion, listView } from './list-sarif.mjs';
import { allRecords, keepChars, readRecords } from './list-sarif.mjs';
import { judgeSync } from '../../共通/scripts/shared/確かめる.mjs';
import { esc } from '../../共通/scripts/build-report.mjs';
import selectionScreen from '../../共通/scripts/selection-screen.js';
import { readShaped, reportStop } from './json-files.mjs';
import { 止まる文 } from '../../共通/scripts/shared/止まる文.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_OUTPUT_CSS = fs.readFileSync(スキル.part(path.join(HERE, '..', 'assets', 'skill-output.css')), 'utf8');
const SKILL_OUTPUT_THEME_JS = fs.readFileSync(スキル.part(path.join(HERE, '..', 'assets', 'skill-output-theme.js')), 'utf8');

export class ListError extends Error {}

export const FIRST_NAME = '指摘の一覧';
export const RECHECK_NAME = '調べ直しの結果';
export { NEW_FIXED, NEW_OTHER };
const WEIGHTS = ['直す', 'できれば直す'];

const slash = (p) => String(p).split(path.sep).join('/');
// 1 件 1 行の表示が崩れないように、改行と前後の空白を 1 つの空白にする
const oneLine = (s) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
const joinList = (xs) => (xs.length > 0 ? xs.join('、') : 'なし');
// 規則の番号から、DESIGN.md の節を表す頭の語を取り出すため、末尾の「-<数>」を除く
const head = (id) => String(id).replace(/-\d+$/, '');

// ---- 入力の読み込み ----

// 値の型の材料(配列かどうか)
const kindOf = (v) => (Array.isArray(v) ? '配列' : 'ほか');

// 止まるかと文は、references/まとめ.sql/一覧の画面の止め.sql が決める
function judgeList(material) {
  const { sent, restore } = keepChars(material, [JSON.stringify(material)]);
  const [p] = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/一覧の画面の止め.sql'), inputs: { 材料: { 中身: sent } } }).問題;
  return p && { 終了: p.終了, 理由: restore(p.理由), 直し方: restore(p.直し方) };
}
function stopList(material) {
  const p = judgeList(material);
  if (p) throw new ListError(p.理由);
}

function readJson(file, step, optional = false) {
  if (optional && !fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    stopList({ 種: '読み取り', 道: slash(file), code: e.code ?? null, step });
  }
}

// 一時フォルダのファイルと一覧の JSON(SARIF)から、一覧の中身を組み立てる。
export function buildModel(tmp) {
  const input = readJson(path.join(tmp, '確定した入力.json'), 'step 2-4');
  const recheck = input.調べ直しか === '調べ直し';
  const listName = recheck ? `${RECHECK_NAME}.json` : `${FIRST_NAME}.json`;
  const dir = recheck ? input.書く先のフォルダ : input.結果のフォルダ;
  const listFile = path.join(dir, listName);
  let bytes;
  try {
    bytes = fs.readFileSync(listFile);
  } catch {
    stopList({ 種: '一覧の読み取り', 道: slash(listFile) });
  }
  let sarif;
  try {
    sarif = JSON.parse(bytes.toString('utf8'));
  } catch {
    stopList({ 種: '一覧の字の形', 道: slash(listFile) });
  }
  stopList({ 種: 'SARIF の形', 道: slash(listFile), runs: kindOf(sarif?.runs), results: kindOf(sarif?.runs?.[0]?.results) });
  const run = sarif.runs[0];
  const design = readJson(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'step 4-2');
  stopList({ 種: '規則の一覧の形', rules: kindOf(design?.rules) });
  const root = input.プロジェクトのフォルダ;
  let records = [];
  try { records = allRecords(readRecords(path.join(root, 'ui-check-results', '直さないと決めた箇所の一覧.json'))); }
  catch (e) {
    // 読めないときに空で続けるかは、決まりが決める
    const material = { 種: '記録', 読めた: false, 誤り: String(e?.message) };
    const { sent } = keepChars(material, [JSON.stringify(material)]);
    if (!judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/一覧の画面の止め.sql'), inputs: { 材料: { 中身: sent } } }).出す物.空で続ける) throw e;
  }
  const p = run.properties;
  return {
    input, recheck, listName, dir, listFile, listVersion: listVersion(bytes), sarif, list: listView(sarif, records), design,
    checkedFiles: p.照合した画面のファイル, passed: p.合格, unverified: p.画面で確かめていない規則.map((r) => `${r.規則の番号}: ${r.理由}`),
    dropped: p.直し方の案を出せなかった箇所.map((d) => ({ rule_id: d.ruleId, file: d.file ?? '', line: d.line ?? 0, problem: d.problem, undefined_vars: d.undefined_vars })),
    undecided: (p.決まらなかった箇所 ?? []).map((u) => ({ rule_id: u.ruleId, file: u.file, line: u.line, reason: u.reason })),
    mismatches: p['DESIGN.md の形に合わない点'], gone: p.当たらなくなった直さない記録,
  };
}

// ---- 章の本文の文字列の部品 ----

// フェンス(``` か ~~~ が 3 つ以上並ぶ行)の中の行を見分ける。複数行の fix_after をフェンスに入れたとき、その中の「## 」や「**1. 」を章や塊に数えないため。
// 開きの行と同じ字で、開きの数以上の並びの行で閉じる(CommonMark のフェンスの決まり)。
export function markFences(lines) {
  const inFence = [];
  let open = null;
  for (const l of lines) {
    // 3 つまでの字下げを許す、フェンスの行を見分けるため
    const m = l.match(/^ {0,3}(`{3,}|~{3,})/);
    if (open === null && m) { open = m[1]; inFence.push(true); continue; }
    if (open !== null) {
      if (m && m[1][0] === open[0] && m[1].length >= open.length && l.trim() === m[1]) open = null;
      inFence.push(true);
      continue;
    }
    inFence.push(false);
  }
  return inFence;
}

// コードの値を、バッククォートで囲んだ行の中のコードにする。値の中のバッククォートの並びより 1 つ長い並びで囲む。
export function inline(v) {
  const s = String(v);
  // 値の中のバッククォートの、最も長い並びを数えるため
  const runs = Math.max(0, ...(s.match(/`+/g) ?? []).map((r) => r.length));
  if (runs === 0) return `\`${s}\``;
  const d = '`'.repeat(runs + 1);
  return `${d} ${s} ${d}`;
}

// 文の中の山かっこの組(<div> など)を、コードにする。バッククォートで囲まれた中は、そのままにする。
export function safeProse(text) {
  const s = oneLine(text);
  let out = '';
  let i = 0;
  while (i < s.length) {
    if (s[i] !== '`') {
      let j = s.indexOf('`', i);
      if (j < 0) j = s.length;
      // タグの形の文が、HTML のタグとして消えないように、コードにするため
      out += s.slice(i, j).replace(/<[^<>\n]+>/g, (m) => inline(m));
      i = j;
      continue;
    }
    let n = 0;
    while (s[i + n] === '`') n++;
    let close = -1;
    let j = i + n;
    while (j < s.length) {
      const k = s.indexOf('`', j);
      if (k < 0) break;
      let m = 0;
      while (s[k + m] === '`') m++;
      if (m === n) { close = k; break; }
      j = k + m;
    }
    if (close < 0) { out += s.slice(i, i + n); i += n; continue; }
    out += s.slice(i, close + n);
    i = close + n;
  }
  return out;
}

// コードの中のバッククォートの並びより長いフェンスで囲むため
const fenceOf = (code) => '`'.repeat(Math.max(3, ...(code.match(/`+/g) ?? []).map((r) => r.length + 1)));

// コードの値を、1 行なら行の中のコード、2 行以上なら「次のコード <番号>」と、あとに置く字下げした塊にする。
function codeRef(value, st, extra) {
  // 末尾の改行だけの違いで、1 行のコードを塊にしないため
  const v = String(value ?? '').replace(/\r?\n+$/, '');
  if (v === '') return 'なし';
  if (!v.includes('\n')) return inline(v);
  const n = ++st.codeNo;
  const fence = fenceOf(v);
  // 改行の書き方の違いによらず、行ごとに字下げするため
  extra.push(`  次のコード ${n}:`, `  ${fence}`, ...v.split(/\r?\n/).map((l) => (l === '' ? '' : `  ${l}`)), `  ${fence}`);
  return `次のコード ${n}`;
}
const bullet = (text, extra) => [`- ${text}`, ...extra.splice(0)];

const relProject = (project, p) => {
  if (!p) return p;
  const s = slash(p);
  if (!path.posix.isAbsolute(s)) return s;
  const r = path.posix.relative(slash(project), s);
  return r.startsWith('..') || path.posix.isAbsolute(r) ? s : r;
};

const placeKey = (f) => (f.file ? `${f.file}:${f.line}` : String(f.url ?? ''));
const asArray = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const optionsOf = (f) => asArray(f.fix_after);

// 確かめ方
export function checkedBy(f) {
  const names = { code: 'コードで確かめた', measure: '測った値で確かめた', photo: '写真で確かめた' };
  if (Array.isArray(f.checked_by) && f.checked_by.length > 0) return f.checked_by.map((x) => names[x] ?? x).join('、');
  // checked_by を持たない前の形の指摘(古い方法)
  if (!('url' in f)) return names.code;
  return 'photo_area' in f ? names.photo : names.measure;
}

// 勧める案の理由。勧める案とほかの案の値が違う最初の観点(a)(b)(c)を書き、比のある案の比を添える。
export function recommendReason(rank) {
  const opts = rank.options ?? [];
  const rec = opts.find((o) => o.option === rank.recommended);
  const nums = (xs) => xs.map((o) => o.option).join('、');
  const aspects = [
    ['(a)', (o) => o.uses_known_values === true, '定義のある値だけを使う案は', '使わない案は'],
    ['(b)', (o) => o.changes_design_md !== true, 'DESIGN.md を書き換えない案は', '書き換える案は'],
  ];
  let reason = null;
  if (rec) {
    for (const [mark, val, yes, no] of aspects) {
      if (opts.some((o) => val(o) !== val(rec))) {
        reason = `${mark} ${yes} 案 ${nums(opts.filter(val))}、${no} 案 ${nums(opts.filter((o) => !val(o)))}`;
        break;
      }
    }
    if (reason === null && opts.some((o) => o.ratio_ok !== rec.ratio_ok)) {
      const parts = [];
      const ok = opts.filter((o) => o.ratio_ok === true);
      const low = opts.filter((o) => o.ratio_ok === false);
      const none = opts.filter((o) => o.ratio_ok === null || o.ratio_ok === undefined);
      if (ok.length > 0) parts.push(`4.5:1 以上の案は 案 ${nums(ok)}`);
      if (low.length > 0) parts.push(`4.5:1 より低い案は 案 ${nums(low)}`);
      if (none.length > 0) parts.push(`比を出せない案は 案 ${nums(none)}`);
      reason = `(c) 色の比が ${parts.join('、')}`;
    }
  }
  if (reason === null) reason = '(a)、(b)、(c) で案の差がないので、案の番号の小さい案が先になった';
  const ratios = opts.filter((o) => o.ratio !== null && o.ratio !== undefined);
  if (ratios.length > 0) reason += `。(c) の比: ${ratios.map((o) => `案 ${o.option} は ${o.ratio}:1`).join('、')}`;
  return reason;
}

// 1 件分の指摘の塊。章「指摘」と章「新しく出た」の塊で同じ形とする。
function findingBlock(f, model, st) {
  const lines = [`**${f.number}. ${f.weight}**`];
  const extra = [];
  const rule = `- DESIGN.md の規則: ${f.rule_id}(DESIGN.md の ${f.rule_line} 行目)「${safeProse(f.rule_quote)}」`;
  lines.push(rule);
  if (Array.isArray(f.related_rules) && f.related_rules.length > 0) {
    const items = f.related_rules.map((r) => `${r.rule_id}(DESIGN.md の ${r.rule_line} 行目)「${safeProse(r.rule_quote)}」`);
    lines.push(`- 同じ直しで合う規則: ${items.join('、')}`);
  }
  if (Array.isArray(f.same_place_numbers) && f.same_place_numbers.length > 0) lines.push(`- 同じ箇所のほかの指摘: ${f.same_place_numbers.join('、')}`);
  lines.push(`- 場所: ${placeText(f, model, extra)}`);
  lines.push(...extra.splice(0));
  if ('photo_area' in f) lines.push(`- 写真の中の場所: ${safeProse(f.photo_area)}`);
  if (f.kind === 'insert') lines.push(`- 置く先: ${inline(f.file)} ${f.insert_after === '' || f.insert_after === undefined ? 'のファイルの末尾' : `の ${codeRef(f.insert_after, st, extra)} の行の後ろ`}`, ...extra.splice(0));
  lines.push(...bullet(`違反しているコードの引用: ${codeRef(f.quote, st, extra)}`, extra));
  lines.push(`- 何が合わないか: ${safeProse(f.problem)}`);
  if (f.decision_needed === true) lines.push(`- 直し方の案: 決めてもらうことの ${f.number} を見る。`);
  else lines.push(...bullet(`直し方の案: 直す前 ${codeRef(f.fix_before, st, extra)}、直した後 ${codeRef(optionsOf(f)[0] ?? '', st, extra)}、理由: ${safeProse(f.fix_reason)}`, extra));
  if (f.decision_needed !== true) lines.push(...lookLines(f, 0, st, extra));
  if (f.needs_value === '値') lines.push(`- 値: 入力の上限の値は人が決める。値を決めて「${f.number} は (値) で直して」の形で返事をする。`);
  else if (f.needs_value === '手') lines.push(`- 値: 値は人が決める。案の値の決まらない箇所は返事の値では埋められないので、手で直すか、「${f.number} は直さない(理由)」と返事をする。`);
  lines.push(`- 確かめ方: ${checkedBy(f)}`);
  if (f.split === true) lines.push(`- 照合する人で分かれた: 1 人は「当たる」(${safeProse(f.split_yes)})、もう 1 人は「当たらない」(${safeProse(f.split_no)})`);
  else if (f.single === true) lines.push('- 1 人だけが指摘');
  return lines;
}

// 案 k(0 から)の、直したあとの見た目の行と、変更の組の 2 件目からの変更の行。
function lookLines(f, k, st, extra, label = '') {
  const out = [];
  const looks = asArray(f.after_look);
  if (looks[k] !== undefined) out.push(`- ${label}直したあとの見た目: ${safeProse(looks[k])}`);
  const others = Array.isArray(f.other_changes) && Array.isArray(f.other_changes[k]) ? f.other_changes[k] : [];
  others.forEach((c, i) => out.push(...bullet(`${label}同じ直しで変えるほかの場所 ${i + 1}: ${inline(c.file)} の直す前 ${codeRef(c.before, st, extra)}、直した後 ${codeRef(c.after, st, extra)}`, extra)));
  return out;
}

function placeText(f, model, extra) {
  if (!('url' in f)) return inline(`${f.file}:${f.line}`);
  const widths = asArray(f.width);
  // 写真は、一覧を書き終えるときに消す一時フォルダにあるので、写真のファイルの名前だけを書く。
  const photos = asArray(f.photo).map((p) => `写真/${path.posix.basename(slash(p))}`);
  const parts = [`画面のパス ${f.url}`, `幅 ${joinList(widths)}`, `写真 ${joinList(photos)}`];
  if (f.selector) parts.push(`部品 ${inline(f.selector)}`);
  if (f.file) parts.push(f.file_guessed === true ? `推し量ったファイル ${inline(`${f.file}:${f.line}`)}(推測)` : `ファイル ${inline(`${f.file}:${f.line}`)}`);
  return parts.join('、');
}

function decisionBlock(f, model, st) {
  stopList({ 種: '勧める案の有無', 番号: `${f.number}`, ある: f.recommended !== undefined });
  const lines = [`**${f.number}. ${f.rule_id} ${inline(placeKey(f))} の直し方を決める**`];
  const extra = [];
  lines.push(...bullet(`直す前: ${codeRef(f.fix_before, st, extra)}`, extra));
  optionsOf(f).forEach((o, i) => {
    lines.push(...bullet(`案 ${i + 1}: ${codeRef(o, st, extra)}`, extra));
    lines.push(...lookLines(f, i, st, extra, `案 ${i + 1} の`));
  });
  lines.push(`- 勧める案と理由: 案 ${f.recommended}。${f.recommend_reason}`);
  return lines;
}

// HTML の章の本文になる文字列を作る(ファイルには書かない)。章の並びは、assets/手順の進め方/指摘の一覧の形.md の章と同じ
function renderBody(model) {
  const { input, recheck, list, design, dropped, checkedFiles } = model;
  const project = input.プロジェクトのフォルダ;
  const st = { codeNo: 0 };
  const L = [];
  const chapter = (name, body) => L.push('', `## ${name}`, '', ...(body.length > 0 ? body : ['なし']));
  L.push(recheck ? `# 調べ直しの結果(${input.調べ直しの回} 回目)` : `# ${FIRST_NAME}`);

  // 突き合わせの入力
  const designPath = relProject(project, input['DESIGN.md のパス']);
  const urls = input['画面のパスの一覧'] ?? [];
  const prevVer = recheck && input['前の回の DESIGN.md の版'] && input['前の回の DESIGN.md の版'] !== input['DESIGN.md の版'] ? `(前の回の版: ${input['前の回の DESIGN.md の版']})` : '';
  const head1 = [
    `- プロジェクトのフォルダ: ${project}`,
    `- DESIGN.md: ${designPath}`,
    `- DESIGN.md の版: ${input['DESIGN.md の版']}${prevVer}`,
    `- 範囲: ${input.調べる範囲}`,
    `- 入口のファイルか: ${input.入口のファイルか}`,
    `- 画面: ${joinList(urls)}`,
    `- 突き合わせた画面のファイル: ${joinList(checkedFiles)}`,
  ];
  if (recheck) head1.push(`- 直した画面のファイル: ${joinList((input.直した画面のファイルの一覧 ?? []).map((p) => relProject(project, p)))}`, `- 前の回の一覧: ${input['前の回の一覧の json']}`);
  chapter('突き合わせの入力', head1);

  const of = (label) => list.filter((f) => f.display === label);
  const newFixed = of(NEW_FIXED);
  const newOther = of(NEW_OTHER);
  const rest = of('残っている');
  const other = of(OTHER);
  const notFix = of('直さないと決めた');

  // 件数のまとめ
  if (recheck) {
    chapter('件数のまとめ', [
      `- 直った: ${of('直った').length} 件`, `- 範囲の外: ${of('範囲の外').length} 件`, `- 直さないと決めた: ${notFix.length} 件`, `- ${OTHER}: ${other.length} 件`, `- 規則が消えた: ${of('規則が消えた').length} 件`,
      `- ${NEW_FIXED}: ${newFixed.length} 件`, `- ${NEW_OTHER}: ${newOther.length} 件`, `- 残り: ${rest.length + newFixed.length + newOther.length} 件`,
    ]);
  } else {
    const shown = newOther;
    const order = [...new Set(design.rules.map((r) => r.section))];
    // 件数の行を、DESIGN.md の節の順に並べるため(節の一覧にない語は最後)
    const sections = [...new Set(shown.map((f) => head(f.rule_id)))].sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)));
    chapter('件数のまとめ', [
      ...WEIGHTS.map((w) => `- ${w}: ${shown.filter((f) => f.weight === w).length} 件`),
      ...sections.map((s) => `- DESIGN.md の節 ${s}: ${shown.filter((f) => head(f.rule_id) === s).length} 件`),
    ]);
  }

  const blocks = (xs) => xs.flatMap((f, i) => [...(i > 0 ? [''] : []), ...findingBlock(f, model, st)]);
  const item = (f) => `- ${f.number}. ${inline(placeKey(f))} ${safeProse(f.rule_viewpoint)}`;
  const otherLine = (f) => `- ${f.number}. ${inline(placeKey(f))} ${inline(oneLine(f.quote || placeKey(f)))} 今回: ${f.rule_id} / 前に直さないと決めた規則: ${f.not_fix_rule ?? 'なし'}(理由: ${safeProse(f.not_fix_reason ?? 'なし')})`;
  const restLine = (f) => {
    let t = item(f);
    if (Array.isArray(f.related_rules) && f.related_rules.length > 0) t += `、同じ直しで合う規則: ${f.related_rules.map((r) => r.rule_id).join('、')}`;
    if (f.note) t += `、${f.note}`;
    return t;
  };
  if (recheck) {
    chapter('直った', of('直った').map(item));
    chapter('範囲の外', of('範囲の外').map((f) => `${item(f)}(今回突き合わせていないファイルか画面のパス)`));
    chapter('直さないと決めた', notFix.map(item));
    chapter(OTHER, other.map(otherLine));
    chapter('規則が消えた', of('規則が消えた').map(item));
    chapter(NEW_FIXED, blocks(newFixed));
    chapter(NEW_OTHER, blocks(newOther));
    chapter('残っている', rest.map(restLine));
  } else {
    chapter('指摘', blocks(newOther));
    const hasFinding = new Set(list.map((f) => f.file));
    chapter('合格', model.passed.filter((f) => !hasFinding.has(f)).map((f) => `- ${f}`));
    chapter('直さないと決めた', notFix.map(item));
    chapter(OTHER, other.map(otherLine));
  }

  const need = list.filter((f) => f.decision_needed === true && SELECTABLE_LABELS.has(f.display));
  chapter('決めてもらうこと', need.flatMap((f, i) => [...(i > 0 ? [''] : []), ...decisionBlock(f, model, st)]));
  chapter('画面で確かめていない規則', model.unverified.map((t) => `- ${safeProse(t)}`));
  // 「決まらなかった箇所」は、1 件もないときは章ごと書かない(「決まらない」と答えられ、「当たる」と答えた人がいない行があるときだけ)。
  if (model.undecided.length > 0) chapter('決まらなかった箇所', model.undecided.map((u) => `- ${u.rule_id} ${inline(`${u.file}:${u.line}`)} ${safeProse(u.reason)}`));
  chapter('直し方の案を出せなかった箇所', dropped.map((d) => `- ${d.rule_id} ${inline(`${d.file}:${d.line}`)} ${safeProse(d.problem)}${(d.undefined_vars ?? []).length > 0 ? `(案が書いた定義のない CSS の変数: ${d.undefined_vars.join('、')})` : ''}`));
  chapter('DESIGN.md の形に合わない点', model.mismatches.map((m) => `- ${safeProse(m)}`));
  chapter('当たらなくなった直さない記録', model.gone.map((r) => `- ${r.指摘の番号}. ${r.ファイル ? `${inline(`${r.ファイル}:${r.行 ?? 0}`)} ` : ''}${inline(oneLine(r.引用))} 規則: ${r.規則}(理由: ${safeProse(r.理由)}、決めた日: ${r.決めた日})`));
  return `${L.join('\n')}\n`;
}

// ---- HTML ----

// 文の中の記号が HTML のタグや属性の終わりとして読まれないようにするため
// 行の中の文を HTML にする。バッククォートで囲んだ部分は code にする。
function inlineHtml(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '`') {
      let j = text.indexOf('`', i);
      if (j < 0) j = text.length;
      out += esc(text.slice(i, j));
      i = j;
      continue;
    }
    let n = 0;
    while (text[i + n] === '`') n++;
    let close = -1;
    let j = i + n;
    while (j < text.length) {
      const k = text.indexOf('`', j);
      if (k < 0) break;
      let m = 0;
      while (text[k + m] === '`') m++;
      if (m === n) { close = k; break; }
      j = k + m;
    }
    if (close < 0) { out += esc(text.slice(i, i + n)); i += n; continue; }
    // バッククォートを含む値を囲むときに足した、前後の空白 1 つを除くため
    out += `<code class="so-code">${esc(text.slice(i + n, close).replace(/^ (.*) $/, '$1'))}</code>`;
    i = close + n;
  }
  return out;
}

// 章の本文の行を、見出しの塊(**<番号>. …**)に分ける。
function splitBlocks(lines) {
  const blocks = [];
  let cur = null;
  const intro = [];
  lines.forEach((l) => {
    // 指摘 1 件の見出しの行から、番号と題を取り出すため
    const h = l.match(/^\*\*(\d+)\. (.*?)\*\*\s*$/);
    if (h) { cur = { number: Number(h[1]), title: h[2], lines: [] }; blocks.push(cur); } else if (cur) cur.lines.push(l);
    else intro.push(l);
  });
  return { blocks, intro };
}

// 章か塊の中の行を HTML にする。「- 」の行は箇条書き、字下げしたフェンスは pre にする。
function linesHtml(lines) {
  const fence = markFences(lines);
  let html = '';
  let open = false;
  let pre = null;
  lines.forEach((l, i) => {
    if (fence[i]) {
      const first = !fence[i - 1] || (i > 0 && !fence[i - 1]);
      if (first) { pre = []; return; }
      const last = !fence[i + 1];
      if (last) { html += `<pre class="so-code">${esc(pre.join('\n'))}</pre>`; pre = null; return; }
      // コードの塊に足した 2 つの空白の字下げを除くため
      pre.push(l.replace(/^ {1,2}/, ''));
      return;
    }
    if (l.trim() === '') return;
    if (l.startsWith('- ')) { html += `${open ? '</li>' : '<ul>'}<li>${inlineHtml(l.slice(2))}`; open = true; return; }
    // 字下げした「次のコード」の行を、箇条書きの続きとして出すため
    if (/^ {2}\S/.test(l)) { html += `<div class="so-sub">${inlineHtml(l.trim())}</div>`; return; }
    if (open) { html += '</li></ul>'; open = false; }
    html += `<p>${inlineHtml(l)}</p>`;
  });
  if (open) html += '</li></ul>';
  return html;
}

const CSS = `
${SKILL_OUTPUT_CSS}
/* このスキルが持つ CSS は並びだけ。色、文字の大きさ、角、余白は var(--so-…) */
*{box-sizing:border-box}
.top{padding:var(--so-space-md) var(--so-space-lg);border-bottom:1px solid var(--so-line);background:var(--so-surface)}
.top b{color:var(--so-accent)}
.wrap{display:flex;min-height:calc(100vh - 56px)}
nav{width:300px;flex:none;border-right:1px solid var(--so-line);background:var(--so-surface);padding:var(--so-space-md) var(--so-space-sm);overflow:auto}
nav a{display:flex;align-items:center;min-height:44px}
nav a.sub{margin-left:var(--so-space-lg);color:var(--so-sub)}
main{flex:1;min-width:0;padding:var(--so-space-xl) var(--so-space-3xl) var(--so-space-3xl)}
main section{display:none;max-width:960px}
main section.on{display:block}
h2{margin:0 0 var(--so-space-md)}h3{margin:var(--so-space-lg) 0 var(--so-space-xs)}
pre{overflow:auto;margin:var(--so-space-xs) 0;padding:var(--so-space-sm) var(--so-space-md)}
ul{padding-left:var(--so-space-xl)}li{margin:var(--so-space-xs) 0}
.card{margin:var(--so-space-md) 0}.card h3{margin:0 0 var(--so-space-xs)}
label{display:inline-flex;align-items:center;min-height:44px;line-height:var(--so-leading-body);margin-right:var(--so-space-lg)}
input[type=text]{width:100%;max-width:560px;min-height:44px;padding:0 var(--so-space-sm);font:inherit;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-th);color:var(--so-fg)}
select{max-width:100%;min-height:44px;padding:0 var(--so-space-sm);font:inherit;background:var(--so-th);color:var(--so-fg);border:1px solid var(--so-line);border-radius:var(--so-radius-sm)}
.swatches{display:flex;flex-wrap:wrap;gap:var(--so-space-md);align-items:center}.swatch{display:inline-block;width:44px;height:44px;vertical-align:middle;border:1px solid var(--so-line)}
@media (max-width:720px){.top::before{content:"";float:right;width:56px;height:40px}.wrap{display:block}nav{width:auto;border-right:0;border-bottom:1px solid var(--so-line)}main{padding:var(--so-space-lg)}}
`;

// 左のメニューで画面を切り替えるスクリプト。選ぶ画面の動きは、selection-screen.js が持つ
const APP = `
(function () {
var panes = document.querySelectorAll('main section');
var links = document.querySelectorAll('nav a');
function route() {
  var id = (location.hash || '#select').slice(1);
  var found = false, i;
  for (i = 0; i < panes.length; i++) { var on = panes[i].id === id; panes[i].className = on ? 'on' : ''; if (on) found = true; }
  if (!found) { panes[0].className = 'on'; id = panes[0].id; }
  for (i = 0; i < links.length; i++) { links[i].className = (links[i].getAttribute('data-sub') ? 'sub' : '') + (links[i].getAttribute('href') === '#' + id ? ' on' : ''); }
}
window.addEventListener('hashchange', route);
route();
})();
`;

// 色の値だけを style に入れるため、この形に合う値だけを取り出す
const COLOR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z])|rgba?\([\d\s.,%]+\)/;

// 選ぶ画面の小さな絵。直す前と直した後の色は見本の四角で描き、コードは前後をそのまま出す
function pictureOf(before, after) {
  const b = String(before ?? '').trim();
  const a = String(after ?? '').trim();
  if (!b && !a) return '';
  const box = (color) => (color ? `<span class="swatch" role="img" aria-label="色 ${esc(color)}" style="background:${color}"></span>` : '');
  const cb = b.match(COLOR)?.[0], ca = a.match(COLOR)?.[0];
  const colors = cb && ca ? `<div class="swatches">直す前 ${box(cb)} 直した後 ${box(ca)}</div>` : '';
  return `${colors}<pre class="so-code">${esc(`直す前: ${b || 'なし'}\n直した後: ${a || 'なし'}`)}</pre>`;
}

// 一覧の指摘を、選ぶ画面の部品の指摘の形にする。直せない指摘は、チェック欄を持たず理由を添える
function selectionItems(list) {
  return list.map((f) => {
    const options = f.decision_needed === true ? optionsOf(f).map((o, i) => ({ n: i + 1, label: oneLine(o) })) : [];
    const selectable = SELECTABLE_LABELS.has(f.display) && !f.not_found_again;
    const split = f.split === true ? `<p>【照合する人で分かれた】1 人は「当たる」(${esc(oneLine(f.split_yes))})、もう 1 人は「当たらない」(${esc(oneLine(f.split_no))})</p>` : '';
    return {
      number: f.number,
      title: oneLine(f.rule_viewpoint).replace(/`/g, ''),
      weight: f.weight,
      where: placeKey(f),
      picture: selectable ? pictureOf(f.fix_before, optionsOf(f)[0]) : '',
      detail: `${split}<p>${esc(oneLine(f.problem))}</p>`,
      options: options.length > 1 ? options : [],
      recommended: f.recommended ?? 1,
      needsValue: f.needs_value === '値',
      locked: selectable ? '' : (f.not_found_again ? '今回の突き合わせで見つからなかった' : f.display),
      manual: selectable && f.needs_value === '手' ? '値の決まらない箇所を手で直す指摘' : '',
    };
  });
}

// 1 ファイルの HTML を作る。外のファイルを読まない(link 要素も、src を持つ script 要素もない)。
export function renderHtml(model, md = renderBody(model)) {
  const { recheck, list } = model;
  const name = recheck ? RECHECK_NAME : FIRST_NAME;
  // 章に分ける(フェンスの中の行は見出しにしない)。改行の書き方の違いによらず、行に分ける
  const lines = md.split(/\r?\n/);
  const fence = markFences(lines);
  const chapters = [];
  lines.forEach((l, i) => {
    if (!fence[i] && l.startsWith('## ')) chapters.push({ name: l.slice(3).trim(), lines: [] });
    else if (chapters.length > 0) chapters[chapters.length - 1].lines.push(l);
  });
  const menu = [{ id: 'select', title: '直す指摘を選ぶ', sub: false }];
  const panes = [];
  chapters.forEach((c, ci) => {
    const { blocks, intro } = splitBlocks(c.lines);
    const id = `ch${ci + 1}`;
    menu.push({ id, title: c.name, sub: false });
    if (blocks.length === 0) {
      panes.push(`<section id="${id}"><h2>${esc(c.name)}</h2>${linesHtml(c.lines)}</section>`);
      return;
    }
    // 題は HTML の code に変えずに出すため、囲みの記号がそのまま見えないように除く
    const links = blocks.map((b) => `<li><a href="#${id}-${b.number}">${esc(b.number + '. ' + b.title.replace(/`/g, ''))}</a></li>`).join('');
    panes.push(`<section id="${id}"><h2>${esc(c.name)}</h2>${linesHtml(intro)}<ul>${links}</ul></section>`);
    blocks.forEach((b) => {
      // 題は HTML の code に変えずに出すため、囲みの記号がそのまま見えないように除く
      menu.push({ id: `${id}-${b.number}`, title: `${b.number}. ${b.title.replace(/`/g, '')}`, sub: true });
      panes.push(`<section id="${id}-${b.number}"><h2>${esc(c.name)}</h2><h3>${inlineHtml(`${b.number}. ${b.title}`)}</h3>${linesHtml(b.lines)}</section>`);
    });
  });
  // 画面「直す指摘を選ぶ」。直った、範囲の外、直さないと決めた指摘は、チェック欄なしで理由を添えて出す
  const items = selectionItems(list);
  const screen = selectionScreen.render({ items, listPlace: slash(model.input.結果のフォルダ), version: model.listVersion, kind: 'design' });
  const open = items.filter((e) => !e.locked && !e.manual).length;
  const selectPane = `<section id="select"><h2>直す指摘を選ぶ</h2><p>直したい指摘にチェックを入れ、「チャットに貼る文をコピー」を押して、できた文を変えずにチャットに貼ってください。チェックしない指摘は、今回は直さず、一覧に残ります。</p>${open === 0 ? '<p>直す対象に選べる指摘は 0 件です。</p>' : ''}${screen.html}</section>`;
  const nav = menu.map((m) => `<a href="#${m.id}"${m.sub ? ' data-sub="1"' : ''}>${esc(m.title)}</a>`).join('');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}</title>
<style>${CSS}${screen.css}</style>
<script>${SKILL_OUTPUT_THEME_JS}</script>
</head>
<body>
<div class="top"><b>${esc(name)}</b> 直す指摘は、左のメニューの「直す指摘を選ぶ」で選び、「チャットに貼る文をコピー」でできた文を、チャットに貼ってください。</div>
<div class="wrap"><nav class="so-nav">${nav}</nav><main>${selectPane}${panes.join('')}</main></div>
<script>${APP}</script>
<script>${screen.js}</script>
</body>
</html>
`;
}

// step 8-4。HTMLを作る.mjs(定義 決まり/一覧の画面.json の 後で呼ぶ)が呼ぶ。一時フォルダの JSON の形を確かめてから一覧を組み立て、HTML の字を返す。外れは理由の 2 行を出して終わる
export function htmlOf(tmp) {
  // 理由を 1 行に収めるため、改行を空白にする。
  const oneLineOf = (s) => String(s).replace(/\s*\r?\n\s*/g, ' ');
  try {
    readShaped(path.join(tmp, '確定した入力.json'), '確定した入力', 'step 2-4 の resolve-inputs.mjs');
    readShaped(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'DESIGN.mdの規則の一覧', 'step 4-2 の read-design-md.mjs');
    return renderHtml(buildModel(tmp));
  } catch (e) {
    if (!(e instanceof ListError)) process.exit(reportStop(e, 'list-report.mjs'));
    const p = judgeList({ 種: '画面の止め', 文: oneLineOf(e.message) });
    process.stderr.write(`${止まる文(p.理由, p.直し方)}\n`);
    process.exit(p.終了);
  }
}
