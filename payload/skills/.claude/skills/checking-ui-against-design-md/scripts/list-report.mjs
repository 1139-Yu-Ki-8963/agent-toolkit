#!/usr/bin/env node
// 目的: 指摘の一覧.json(SARIF)から、一覧の中身を組み立て(buildModel)、人が読んで直す指摘を選べる 1 ファイルの HTML(renderHtml)に書き出す部品。HTML の画面「直す指摘を選ぶ」は、選んだ結果から、チャットに貼る文(1 行目「<結果のフォルダ> の指摘を直して。」、2 行目「一覧の版: <先頭 12 桁>」、3 行目から「1、3 を直して。」「9 は案 2。」「7 は 80 で直して。」「4 は直さない(理由)。」のうち当たる行)を作り、読むだけの欄に出してクリップボードに写す。HTML は、ファイルを保存も書き換えもしない。HTML の章の本文は、一覧の JSON から作る内部の文字列(renderBody)を HTML にして作り、この文字列はファイルに書かない。表示の名前は、前の回と比べた状態と直さない記録との照合から list-sarif.mjs の displayOf が決める。write-recommendations.mjs と write-list-files.mjs と show-result.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: スキルのフォルダの assets/skill-output.css(HTML の <style> の先頭に入れる)と assets/skill-output-theme.js(<style> のあとの <script> に入れる)と、buildModel が <一時フォルダのパス> の 確定した入力.json、DESIGN.mdの規則の一覧.json と、一覧の JSON(指摘の一覧.json か調べ直しの結果.json)と、直さないと決めた箇所の一覧.json(あるとき)と references/直さないと決めた箇所の一覧.schema.json を読む
// 書くもの: なし
// 終了コード: なし(読めないときは ListError を投げる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OTHER, NEW_FIXED, NEW_OTHER, SELECTABLE_LABELS, listVersion, listView } from './list-sarif.mjs';
import { allRecords, readRecords } from './not-fix-records.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_OUTPUT_CSS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');
const SKILL_OUTPUT_THEME_JS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output-theme.js'), 'utf8');

export class ListError extends Error {}

export const FIRST_NAME = '指摘の一覧';
export const RECHECK_NAME = '調べ直しの結果';
export { NEW_FIXED, NEW_OTHER };
const WEIGHTS = ['直す', 'できれば直す'];
const SCREEN_WHERE = ['画面', 'コードと画面'];
// 開いたあとに出る部品の語(大文字と小文字を区別しない)。photograph-screens.mjs は、画面を開いた直後の画面だけを撮るので、この語が指す状態は写真と測った値に出ない。
export const OPENED_WORDS = ['押したとき', '押したあと', '押すと', '押下', 'ホバー', 'hover', '指を乗せ', 'マウスを乗せ', 'フォーカス', 'focus', 'active', '選択中', 'メニュー', 'ドロップダウン', 'ダイアログ', 'モーダル', 'ツールチップ', 'tooltip', 'トースト', '通知', 'ポップオーバー', '開いた', '開くと', '展開', '読み込み中', 'ローディング', 'loading', 'エラーの表示', 'エラーメッセージ', '入力の誤り', 'disabled', '無効の状態'];

const slash = (p) => String(p).split(path.sep).join('/');
// 1 件 1 行の表示が崩れないように、改行と前後の空白を 1 つの空白にする
const oneLine = (s) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
const joinList = (xs) => (xs.length > 0 ? xs.join('、') : 'なし');
// 規則の番号から、DESIGN.md の節を表す頭の語を取り出すため、末尾の「-<数>」を除く
const head = (id) => String(id).replace(/-\d+$/, '');

// ---- 入力の読み込み ----

function readJson(file, step, optional = false) {
  if (optional && !fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new ListError(`${slash(file)} を読めない(${e.code ?? 'JSON の形でない'})。${step} で書いたかを確かめる`);
  }
}

// 一時フォルダの 勧める案.json(rank-options.js が書く)を読む。
export function readRanks(tmp) {
  const ranks = readJson(path.join(tmp, '勧める案.json'), 'step 8-2');
  if (!Array.isArray(ranks)) throw new ListError('勧める案.json が配列でない');
  return ranks;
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
    throw new ListError(`${slash(listFile)} を読めない。step 8-1 で書いたかを確かめる`);
  }
  let sarif;
  try {
    sarif = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new ListError(`${slash(listFile)} が JSON の形でない`);
  }
  if (!sarif || !Array.isArray(sarif.runs) || !sarif.runs[0] || !Array.isArray(sarif.runs[0].results)) throw new ListError(`${slash(listFile)} が SARIF の形(runs[0].results の配列)でない`);
  const run = sarif.runs[0];
  const design = readJson(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'step 4-2');
  if (!design || !Array.isArray(design.rules)) throw new ListError('DESIGN.mdの規則の一覧.json が rules の配列を持たない');
  const root = input.プロジェクトのフォルダ;
  let records = [];
  try { records = allRecords(readRecords(path.join(root, 'ui-check-results', '直さないと決めた箇所の一覧.json'))); } catch { records = []; }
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

// 画面で確かめていない規則と理由
export function unverifiedRules(model) {
  const { design, input, measured } = model;
  const urls = input['画面のパスの一覧'] ?? [];
  const nullRatio = measured.some((m) => (m.contrast ?? []).some((e) => e.ratio === null));
  const out = [];
  for (const r of design.rules) {
    if (!SCREEN_WHERE.includes(r.where)) continue;
    if (urls.length === 0) { out.push(`${r.id}: 画面のパスがない`); continue; }
    const body = `${r.text ?? ''}\n${r.pass_example ?? ''}\n${r.fail_example ?? ''}`.toLowerCase();
    const word = OPENED_WORDS.find((w) => body.includes(w.toLowerCase()));
    if (word) { out.push(`${r.id}: 開いたあとに出る部品(語「${word}」)。読み込み直後の画面の写真と測った値には出ない`); continue; }
    if (r.section === 'Motion') { out.push(`${r.id}: 動き。写真は動きを写さない`); continue; }
    // 色の比を定める規則かを、規則の文の語で見分けるため
    if (nullRatio && /色の比|コントラスト|contrast/i.test(body)) out.push(`${r.id}: 色の比が決まらない(測った値の contrast に ratio が null の文字がある)`);
  }
  return out;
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
  if (f.recommended === undefined) throw new ListError(`一覧の JSON に指摘 ${f.number} の勧める案がない。step 8-3 の write-recommendations.mjs を実行する`);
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
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
textarea{display:block;width:100%;max-width:100%;margin:var(--so-space-xs) 0 var(--so-space-md);padding:var(--so-space-sm);font:inherit;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-th);color:var(--so-fg)}
#msg{margin-top:var(--so-space-md);font-weight:var(--so-weight-h3)}#msg.err{color:var(--so-fix)}
@media (max-width:720px){.wrap{display:block}nav{width:auto;border-right:0;border-bottom:1px solid var(--so-line)}main{padding:var(--so-space-lg)}}
`;

// 画面「直す指摘を選ぶ」を動かすスクリプト。テンプレートの文字列の中で改行を書くときは '\\n' と書く(出力に \n の 2 文字が残るように)。
const APP = `
(function () {
var data = JSON.parse(document.getElementById('data').textContent);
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
function el(tag, attrs, text) {
  var e = document.createElement(tag), k;
  for (k in (attrs || {})) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
}
var form = document.getElementById('form');
data.findings.forEach(function (f) {
  var card = el('div', { 'class': 'so-card card' });
  card.appendChild(el('h3', {}, f.number + '. ' + f.weight));
  card.appendChild(el('div', { 'class': 'so-sub' }, '場所: ' + f.place + ' / 規則の観点: ' + f.viewpoint));
  card.appendChild(el('p', {}, '問題: ' + f.problem));
  var row = el('div');
  ['fix', 'skip'].forEach(function (v) {
    var lab = el('label');
    var r = el('input', { type: 'radio', name: 'd' + f.number, value: v });
    if (v === 'fix') r.checked = true;
    lab.appendChild(r);
    lab.appendChild(document.createTextNode(v === 'fix' ? '直す' : '直さない'));
    row.appendChild(lab);
  });
  card.appendChild(row);
  card.appendChild(el('div', { 'class': 'so-sub' }, '直さない理由(直さないときだけ書く)'));
  card.appendChild(el('input', { type: 'text', id: 'r' + f.number }));
  if (f.decision_needed) {
    card.appendChild(el('div', { 'class': 'so-sub' }, '直し方の案(初めは勧める案 ' + f.recommended + ')'));
    var sel = el('select', { id: 'p' + f.number });
    f.options.forEach(function (o, i) {
      var op = el('option', { value: String(i + 1) }, '案 ' + (i + 1) + ': ' + o);
      if (i + 1 === f.recommended) op.selected = true;
      sel.appendChild(op);
    });
    card.appendChild(sel);
  }
  if (f.needs_value === '\\u5024') {
    card.appendChild(el('div', { 'class': 'so-sub' }, '入力の上限の値(値を入れないと、直す対象に入りません)'));
    card.appendChild(el('input', { type: 'number', min: '1', id: 'v' + f.number }));
  } else if (f.needs_value) card.appendChild(el('div', { 'class': 'so-sub' }, '値の決まらない箇所を手で直す指摘です。直す対象に入りません。'));
  form.appendChild(card);
});
function msg(text, bad) { var m = document.getElementById('msg'); m.textContent = text; m.className = bad ? 'err' : ''; }
// 理由の丸括弧の対が崩れると、文の終わりが分からなくなるので、丸括弧をかぎ括弧に替える。読む側が全角の字を半角にそろえたときに丸括弧になる字も替える
function plainReason(text) {
  // 半角にそろえると丸括弧になる字だけを替え、ほかの字は変えないため
  var out = Array.from(text).map(function (ch) { var n = ch.normalize('NFKC'); return n.indexOf('(') < 0 && n.indexOf(')') < 0 ? ch : n.split('(').join('\u300C').split(')').join('\u300D'); }).join('');
  // 理由の中の改行で文が切れないように、空白の並びを 1 つの空白にする
  return out.replace(/\\s+/g, ' ').trim();
}
function collect() {
  var fix = [], skip = [], errs = [], wrong = [];
  data.findings.forEach(function (f) {
    var picked = document.querySelector('input[name="d' + f.number + '"]:checked');
    if (picked && picked.value === 'skip') {
      var reason = plainReason(document.getElementById('r' + f.number).value);
      if (reason === '') errs.push(f.number); else skip.push({ number: f.number, reason: reason });
    } else {
      var item = { number: f.number };
      if (f.decision_needed) item.plan = Number(document.getElementById('p' + f.number).value);
      if (f.needs_value === '\\u5024') {
        var input = document.getElementById('v' + f.number), v = input.value.trim();
        if (v === '' && !(input.validity && input.validity.badInput)) return;
        // 0 と小数と符号の付いた値を除くため
        if (!/^[1-9][0-9]*$/.test(v)) { wrong.push(f.number); return; }
        item.value = Number(v);
      } else if (f.needs_value) return;
      fix.push(item);
    }
  });
  return { fix: fix, skip: skip, errs: errs, wrong: wrong };
}
// 選んだ結果から、チャットに貼る文を作る。当たるものがない行は出さない。直しのスキルと突き合わせのスキルの読むスクリプトが、この形のまま読む
function pasteText(c) {
  var plain = c.fix.filter(function (x) { return x.plan === undefined && x.value === undefined; }).map(function (x) { return x.number; });
  var lines = [data.resultsDir + ' の指摘を直して。', '一覧の版: ' + data.listVersion.slice(0, 12)];
  if (plain.length > 0) lines.push(plain.join('、') + ' を直して。');
  c.fix.forEach(function (x) { if (x.plan !== undefined) lines.push(x.number + ' は案 ' + x.plan + '。'); });
  c.fix.forEach(function (x) { if (x.value !== undefined) lines.push(x.number + ' は ' + x.value + ' で直して。'); });
  c.skip.forEach(function (x) { lines.push(x.number + ' は直さない(' + x.reason + ')。'); });
  return lines.join('\\n');
}
var box = document.getElementById('paste');
// クリップボードを使えないときは、欄の文を選んだ状態にして、手で写してもらう
function byHand() {
  box.focus();
  box.select();
  msg('自動ではコピーできませんでした。下の欄の文を選んであるので、手でコピー(Mac は command + C、Windows は Ctrl + C)して、チャットに貼ってください。', true);
}
// 選び直したあとに前の文を貼らないように、欄を空にする
function clearText() {
  if (box.value === '') return;
  box.value = '';
  msg('選び直したので、もう一度「チャットに貼る文をコピー」を押してください。');
}
form.addEventListener('input', clearText);
form.addEventListener('change', clearText);
document.getElementById('copy').addEventListener('click', function () {
  var c = collect();
  box.value = '';
  if (c.errs.length > 0) { msg('直さない指摘 ' + c.errs.join('、') + ' の理由が空です。理由を書いてください。', true); return; }
  if (c.wrong.length > 0) { msg('指摘 ' + c.wrong.join('、') + ' の値が 1 以上の整数でありません。', true); return; }
  if (c.fix.length === 0 && c.skip.length === 0) { msg('直す指摘も直さない指摘もありません。値が要る指摘は、値を入れてください。', true); return; }
  // 文の番号を、小さい順に並べるため
  c.fix.sort(function (a, b) { return a.number - b.number; });
  // 直さない番号も、小さい順に並べるため
  c.skip.sort(function (a, b) { return a.number - b.number; });
  var text = pasteText(c);
  box.value = text;
  if (!navigator.clipboard || !navigator.clipboard.writeText) { byHand(); return; }
  try {
    navigator.clipboard.writeText(text).then(function () {
      if (box.value === text) msg('コピーしました。この文を、変えずにチャットに貼ってください。');
    }, function () { if (box.value === text) byHand(); });
  } catch (e) { byHand(); }
});
})();
`;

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
  // 画面「直す指摘を選ぶ」には、残っている指摘と新しく出た指摘だけを出す(直った、範囲の外、直さないと決めた、別の決まりの指摘、規則が消えたは、選べない)。今回の突き合わせで見つからなかった前の回の写しは、直しのスキルが直せないので出さない。
  const findings = list.filter((f) => SELECTABLE_LABELS.has(f.display) && !f.not_found_again).map((f) => {
    return { number: f.number, weight: f.weight, place: placeKey(f), viewpoint: oneLine(f.rule_viewpoint), problem: `${f.split === true ? `【照合する人で分かれた】1 人は「当たる」(${oneLine(f.split_yes)})、もう 1 人は「当たらない」(${oneLine(f.split_no)})。` : ''}${oneLine(f.problem)}`, decision_needed: f.decision_needed === true, options: f.decision_needed === true ? optionsOf(f).map((o) => oneLine(o)) : [], recommended: f.recommended ?? 1, needs_value: f.needs_value ?? null };
  });
  // 値の中の「</script>」で script 要素が閉じないように、「<」を JSON の書き方に替える
  const data = JSON.stringify({ listName: model.listName, listVersion: model.listVersion, resultsDir: slash(model.input.結果のフォルダ), findings }).replace(/</g, '\\u003c');
  const selectPane = `<section id="select"><h2>直す指摘を選ぶ</h2><p>指摘ごとに「直す」か「直さない」を選び、「チャットに貼る文をコピー」を押してください。できた文を、変えずにチャットに貼ると、直しが始まります。</p>${findings.length === 0 ? '<p>選べる指摘は 0 件です。</p>' : ''}<div id="form"></div><button class="so-btn-primary" id="copy" type="button">チャットに貼る文をコピー</button><div id="msg" role="status"></div><div class="so-sub">チャットに貼る文(ボタンを押すと出ます)</div><textarea id="paste" rows="8" readonly aria-label="チャットに貼る文"></textarea></section>`;
  const nav = menu.map((m) => `<a href="#${m.id}"${m.sub ? ' data-sub="1"' : ''}>${esc(m.title)}</a>`).join('');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}</title>
<style>${CSS}</style>
<script>${SKILL_OUTPUT_THEME_JS}</script>
</head>
<body>
<div class="top"><b>${esc(name)}</b> 直す指摘は、左のメニューの「直す指摘を選ぶ」で選び、「チャットに貼る文をコピー」でできた文を、チャットに貼ってください。</div>
<div class="wrap"><nav class="so-nav">${nav}</nav><main>${selectPane}${panes.join('')}</main></div>
<script type="application/json" id="data">${data}</script>
<script>${APP}</script>
</body>
</html>
`;
}
