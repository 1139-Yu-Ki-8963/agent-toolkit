#!/usr/bin/env node
// 目的: 指摘の一覧の中身を、一時フォルダのファイルから組み立て(buildModel)、一覧の Markdown(renderMd)と、人が読んで直す指摘を選べる 1 ファイルの HTML(renderHtml)に書き出す部品。write-list-md.mjs と write-list-files.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: スキルのフォルダの assets/skill-output.css(HTML の <style> の先頭に入れる)と、buildModel が <一時フォルダのパス> の 確定した入力.json、画面のファイルと当てる節の組.json、DESIGN.mdの規則の一覧.json、外した指摘.json、勧める案.json、突き合わせた結果.json(調べ直しのとき)、測った値.json(あるとき)と、一覧の JSON を読む
// 書くもの: なし
// 終了コード: なし(読めないときは ListError を投げる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BROWSER_MARK, listVersion } from './reply-mark.mjs';
import { markFences, OTHER_RULE_STATUS } from './check-list-md.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_OUTPUT_CSS = fs.readFileSync(path.join(HERE, '..', 'assets', 'skill-output.css'), 'utf8');

export class ListError extends Error {}

export const FIRST_NAME = '指摘の一覧';
export const RECHECK_NAME = '調べ直しの結果';
export const NEW_FIXED = '新しく出た(直しで書き換えた行)';
export const NEW_OTHER = '新しく出た(書き換えていない行)';
const WEIGHTS = ['直す', 'できれば直す'];
const SCREEN_WHERE = ['画面', 'コードと画面'];
// 開いたあとに出る部品の語(大文字と小文字を区別しない)。measure-screen.js は読み込み直後の画面だけを撮るので、この語が指す状態は写真と測った値に出ない。
export const OPENED_WORDS = ['押したとき', '押したあと', '押すと', '押下', 'ホバー', 'hover', '指を乗せ', 'マウスを乗せ', 'フォーカス', 'focus', 'active', '選択中', 'メニュー', 'ドロップダウン', 'ダイアログ', 'モーダル', 'ツールチップ', 'tooltip', 'トースト', '通知', 'ポップオーバー', '開いた', '開くと', '展開', '読み込み中', 'ローディング', 'loading', 'エラーの表示', 'エラーメッセージ', '入力の誤り', 'disabled', '無効の状態'];

const slash = (p) => String(p).split(path.sep).join('/');
const oneLine = (s) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
const joinList = (xs) => (xs.length > 0 ? xs.join('、') : 'なし');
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

// 一時フォルダのファイルから、一覧の中身を組み立てる。
export function buildModel(tmp) {
  const input = readJson(path.join(tmp, '確定した入力.json'), 'step 2-3');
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
  let list;
  try {
    list = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new ListError(`${slash(listFile)} が JSON の形でない`);
  }
  if (!Array.isArray(list)) throw new ListError(`${slash(listFile)} が配列でない`);
  const pairs = readJson(path.join(tmp, '画面のファイルと当てる節の組.json'), 'step 5-2');
  const design = readJson(path.join(tmp, 'DESIGN.mdの規則の一覧.json'), 'step 4-2');
  const dropped = readJson(path.join(tmp, '外した指摘.json'), 'step 6-7');
  const ranks = readJson(path.join(tmp, '勧める案.json'), 'step 8-2');
  const compared = recheck ? readJson(path.join(tmp, '突き合わせた結果.json'), 'step 7-1') : null;
  const measured = readJson(path.join(tmp, '測った値.json'), 'step 6-1', true) ?? [];
  for (const [name, v] of [['画面のファイルと当てる節の組.json', pairs], ['外した指摘.json', dropped], ['勧める案.json', ranks]]) {
    if (!Array.isArray(v)) throw new ListError(`${name} が配列でない`);
  }
  if (!design || !Array.isArray(design.rules)) throw new ListError('DESIGN.mdの規則の一覧.json が rules の配列を持たない');
  return { input, recheck, listName, dir, listFile, listVersion: listVersion(bytes), list, pairs, design, dropped, ranks, compared, measured: Array.isArray(measured) ? measured : [] };
}

// ---- Markdown の部品 ----

// コードの値を、バッククォートで囲んだ行の中のコードにする。値の中のバッククォートの並びより 1 つ長い並びで囲む。
export function inline(v) {
  const s = String(v);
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

const fenceOf = (code) => '`'.repeat(Math.max(3, ...(code.match(/`+/g) ?? []).map((r) => r.length + 1)));

// コードの値を、1 行なら行の中のコード、2 行以上なら「次のコード <番号>」と、あとに置く字下げした塊にする。
function codeRef(value, st, extra) {
  const v = String(value ?? '').replace(/\r?\n+$/, '');
  if (v === '') return 'なし';
  if (!v.includes('\n')) return inline(v);
  const n = ++st.codeNo;
  const fence = fenceOf(v);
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
  const urls = input['画面の URL の一覧'] ?? [];
  const nullRatio = measured.some((m) => (m.contrast ?? []).some((e) => e.ratio === null));
  const out = [];
  for (const r of design.rules) {
    if (!SCREEN_WHERE.includes(r.where)) continue;
    if (urls.length === 0) { out.push(`${r.id}: 画面の URL がない`); continue; }
    const body = `${r.text ?? ''}\n${r.pass_example ?? ''}\n${r.fail_example ?? ''}`.toLowerCase();
    const word = OPENED_WORDS.find((w) => body.includes(w.toLowerCase()));
    if (word) { out.push(`${r.id}: 開いたあとに出る部品(語「${word}」)。読み込み直後の画面の写真と測った値には出ない`); continue; }
    if (r.section === 'Motion') { out.push(`${r.id}: 動き。写真は動きを写さない`); continue; }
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
    const items = f.related_rules.map((r) => `${r.rule_id}(DESIGN.md の ${r.rule_line} 行目)「${safeProse(r.rule_quote)}」${r.problem ? `。問題: ${safeProse(r.problem)}` : ''}`);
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
  lines.push(`- 確かめ方: ${checkedBy(f)}`);
  if (f.single === true) lines.push('- 1 人だけが指摘');
  return lines;
}

function placeText(f, model, extra) {
  if (!('url' in f)) return inline(`${f.file}:${f.line}`);
  const widths = asArray(f.width);
  // 写真は、一覧を書き終えるときに消す一時フォルダにあるので、写真のファイルの名前だけを書く。
  const photos = asArray(f.photo).map((p) => `写真/${path.posix.basename(slash(p))}`);
  const parts = [`URL ${f.url}`, `幅 ${joinList(widths)}`, `写真 ${joinList(photos)}`];
  if (f.selector) parts.push(`部品 ${inline(f.selector)}`);
  if (f.file) parts.push(f.file_guessed === true ? `推し量ったファイル ${inline(`${f.file}:${f.line}`)}(推測)` : `ファイル ${inline(`${f.file}:${f.line}`)}`);
  return parts.join('、');
}

function decisionBlock(f, model, st) {
  const rank = model.ranks.find((r) => r.number === f.number);
  if (!rank || rank.recommended === undefined || rank.recommended === null) throw new ListError(`勧める案.json に指摘 ${f.number} の recommended がない。step 8-2 の勧める案.json を書き直す`);
  const lines = [`**${f.number}. ${f.rule_id} ${inline(placeKey(f))} の直し方を決める**`];
  const extra = [];
  lines.push(...bullet(`直す前: ${codeRef(f.fix_before, st, extra)}`, extra));
  optionsOf(f).forEach((o, i) => lines.push(...bullet(`案 ${i + 1}: ${codeRef(o, st, extra)}`, extra)));
  lines.push(`- 勧める案と理由: 案 ${rank.recommended}。${recommendReason(rank)}`);
  return lines;
}

// 一覧の Markdown を作る。
export function renderMd(model) {
  const { input, recheck, list, pairs, design, dropped } = model;
  const project = input.プロジェクトのフォルダ;
  const st = { codeNo: 0 };
  const L = [];
  const chapter = (name, body) => L.push('', `## ${name}`, '', ...(body.length > 0 ? body : ['なし']));
  L.push(recheck ? `# 調べ直しの結果(${input.調べ直しの回} 回目)` : `# ${FIRST_NAME}`);

  // 照合の入力
  const designPath = relProject(project, input['DESIGN.md のパス']);
  const urls = input['画面の URL の一覧'] ?? [];
  const checkedFiles = pairs.map((p) => relProject(project, p.file));
  const prevVer = recheck && input['前の回の DESIGN.md の版'] && input['前の回の DESIGN.md の版'] !== input['DESIGN.md の版'] ? `(前の回の版: ${input['前の回の DESIGN.md の版']})` : '';
  const head1 = [
    `- プロジェクトのフォルダ: ${project}`,
    `- DESIGN.md: ${designPath}`,
    `- DESIGN.md の版: ${input['DESIGN.md の版']}${prevVer}`,
    `- 範囲: ${input.調べる範囲}`,
    `- 入口のファイルか: ${input.入口のファイルか}`,
    `- 画面: ${joinList(urls)}`,
    `- 照合した画面のファイル: ${joinList(checkedFiles)}`,
  ];
  if (recheck) head1.push(`- 直した画面のファイル: ${joinList((input.直した画面のファイルの一覧 ?? []).map((p) => relProject(project, p)))}`, `- 前の回の一覧: ${input['前の回の一覧の json']}`);
  chapter('照合の入力', head1);

  const pick = (name) => (model.compared?.[name] ?? []);
  const newOnes = list.filter((f) => f.status === '新しく出た');
  const newFixed = newOnes.filter((f) => f.fixed_line === true);
  const newOther = newOnes.filter((f) => f.fixed_line !== true);
  const rest = list.filter((f) => f.status === '残っている');
  const other = list.filter((f) => f.status === OTHER_RULE_STATUS);

  // 件数のまとめ
  if (recheck) {
    chapter('件数のまとめ', [
      `- 直った: ${pick('fixed').length} 件`, `- 範囲の外: ${pick('out_of_range').length} 件`, `- 直さないと決めた: ${pick('not_fix').length} 件`, `- ${OTHER_RULE_STATUS}: ${other.length} 件`, `- 規則が消えた: ${pick('rule_removed').length} 件`,
      `- ${NEW_FIXED}: ${newFixed.length} 件`, `- ${NEW_OTHER}: ${newOther.length} 件`, `- 残り: ${rest.length + newOnes.length} 件`,
    ]);
  } else {
    const order = [...new Set(design.rules.map((r) => r.section))];
    const sections = [...new Set(list.map((f) => head(f.rule_id)))].sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)));
    chapter('件数のまとめ', [
      ...WEIGHTS.map((w) => `- ${w}: ${list.filter((f) => f.weight === w).length} 件`),
      ...sections.map((s) => `- DESIGN.md の節 ${s}: ${list.filter((f) => head(f.rule_id) === s).length} 件`),
    ]);
  }

  const blocks = (xs) => xs.flatMap((f, i) => [...(i > 0 ? [''] : []), ...findingBlock(f, model, st)]);
  const item = (f) => `- ${f.number}. ${inline(placeKey(f))} ${safeProse(f.rule_viewpoint)}`;
  if (recheck) {
    chapter('直った', pick('fixed').map(item));
    chapter('範囲の外', pick('out_of_range').map((f) => `${item(f)}(今回照合していないファイルか URL)`));
    chapter('直さないと決めた', pick('not_fix').map(item));
    // 各行は、指摘の場所と引用、今回の規則、前に直さないと決めた規則と理由を持つ。
    chapter(OTHER_RULE_STATUS, other.map((f) => `- ${f.number}. ${inline(placeKey(f))} ${inline(oneLine(f.quote))} 今回: ${f.rule_id} / 前に直さないと決めた規則: ${f.not_fix_rule}(理由: ${safeProse(f.not_fix_reason)})`));
    chapter('規則が消えた', pick('rule_removed').map(item));
    chapter(NEW_FIXED, blocks(newFixed));
    chapter(NEW_OTHER, blocks(newOther));
    chapter('残っている', rest.map((f) => {
      let t = item(f);
      if (Array.isArray(f.related_rules) && f.related_rules.length > 0) t += `、同じ直しで合う規則: ${f.related_rules.map((r) => r.rule_id).join('、')}`;
      if (Array.isArray(f.previous_numbers) && f.previous_numbers.length > 0) t += `、前の回の番号 ${f.previous_numbers.join('、')} をまとめた`;
      if (f.split_from !== undefined) t += `、前の回の番号 ${f.split_from} から分かれた`;
      if (f.not_found_again === true) t += '、直していないが、今回の照合では見つからなかった';
      return t;
    }));
  } else {
    chapter('指摘', blocks(list));
    const hasFinding = new Set(list.map((f) => f.file));
    chapter('合格', checkedFiles.filter((f) => !hasFinding.has(f)).map((f) => `- ${f}`));
  }

  const need = list.filter((f) => f.decision_needed === true && (!recheck || f.status === '残っている' || f.status === '新しく出た'));
  chapter('決めてもらうこと', need.flatMap((f, i) => [...(i > 0 ? [''] : []), ...decisionBlock(f, model, st)]));
  chapter('画面で確かめていない規則', unverifiedRules(model).map((t) => `- ${safeProse(t)}`));
  chapter('直し方の案を出せなかった箇所', dropped.map((d) => `- ${d.rule_id} ${inline(`${d.file}:${d.line}`)} ${safeProse(d.problem)}${(d.undefined_vars ?? []).length > 0 ? `(案が書いた定義のない CSS の変数: ${d.undefined_vars.join('、')})` : ''}`));
  chapter('DESIGN.md の形に合わない点', (design.mismatches ?? []).map((m) => `- ${safeProse(m)}`));
  return `${L.join('\n')}\n`;
}

// ---- HTML ----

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
      pre.push(l.replace(/^ {1,2}/, ''));
      return;
    }
    if (l.trim() === '') return;
    if (l.startsWith('- ')) { html += `${open ? '</li>' : '<ul>'}<li>${inlineHtml(l.slice(2))}`; open = true; return; }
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
label{display:inline-block;min-height:44px;line-height:44px;margin-right:var(--so-space-lg)}
input[type=text]{width:100%;max-width:560px;min-height:44px;padding:0 var(--so-space-sm);font:inherit;border:1px solid var(--so-line);border-radius:var(--so-radius-sm);background:var(--so-th);color:var(--so-fg)}
select{max-width:100%;min-height:44px;padding:0 var(--so-space-sm);font:inherit;background:var(--so-th);color:var(--so-fg);border:1px solid var(--so-line);border-radius:var(--so-radius-sm)}
#msg{margin-top:var(--so-space-md);font-weight:var(--so-weight-h3)}#msg.err{color:var(--so-fix)}
@media (max-width:720px){.wrap{display:block}nav{width:auto;border-right:0;border-bottom:1px solid var(--so-line)}main{padding:var(--so-space-lg)}}
`;

// 画面「直す指摘を選ぶ」を動かすスクリプト。テンプレートの文字列の中で改行を書くときは '\\n' と書く(出力に \n の 2 文字が残るように)。
const APP = `
(function () {
${BROWSER_MARK}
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
  form.appendChild(card);
});
function msg(text, bad) { var m = document.getElementById('msg'); m.textContent = text; m.className = bad ? 'err' : ''; }
function collect() {
  var fix = [], skip = [], plans = {}, errs = [];
  data.findings.forEach(function (f) {
    var picked = document.querySelector('input[name="d' + f.number + '"]:checked');
    if (picked && picked.value === 'skip') {
      var reason = document.getElementById('r' + f.number).value.replace(/[(\\uFF08]/g, '\\u300C').replace(/[)\\uFF09]/g, '\\u300D').replace(/\\s+/g, ' ').trim();
      if (reason === '') errs.push(f.number); else skip.push({ number: f.number, reason: reason });
    } else {
      fix.push(f.number);
      if (f.decision_needed) plans[f.number] = Number(document.getElementById('p' + f.number).value);
    }
  });
  return { fix: fix, skip: skip, plans: plans, errs: errs };
}
function download(text) {
  var a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: '直す指摘の選択.json' });
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  msg('ダウンロードとして保存した。この HTML と同じフォルダに移してください(名前は変えない)。');
}
document.getElementById('save').addEventListener('click', function () {
  var c = collect();
  if (c.errs.length > 0) { msg('直さない指摘 ' + c.errs.join('、') + ' の理由が空です。理由を書いてください。', true); return; }
  c.fix.sort(function (a, b) { return a - b; });
  var nums = c.skip.map(function (s) { return s.number; });
  var out = { '一覧': data.listName, '一覧の版': data.listVersion, fix: c.fix, skip: c.skip, plans: c.plans, '確かめの印': fnv(selectionKey(c.fix, nums, c.plans)) };
  var text = JSON.stringify(out, null, 2) + '\\n';
  window.selectionText = text;
  if (window.showSaveFilePicker) {
    window.showSaveFilePicker({ suggestedName: '直す指摘の選択.json', types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }] }).then(function (h) {
      return h.createWritable().then(function (w) { return w.write(text).then(function () { return w.close(); }); });
    }).then(function () { msg('保存した。この HTML と同じフォルダにあることを確かめてください。'); }, function (e) {
      if (e && e.name === 'AbortError') msg('保存をやめた。'); else download(text);
    });
  } else download(text);
});
})();
`;

// 1 ファイルの HTML を作る。外のファイルを読まない(link 要素も、src を持つ script 要素もない)。
export function renderHtml(model, md = renderMd(model)) {
  const { recheck, list, ranks } = model;
  const name = recheck ? RECHECK_NAME : FIRST_NAME;
  // 章に分ける(フェンスの中の行は見出しにしない)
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
    const links = blocks.map((b) => `<li><a href="#${id}-${b.number}">${esc(b.number + '. ' + b.title.replace(/`/g, ''))}</a></li>`).join('');
    panes.push(`<section id="${id}"><h2>${esc(c.name)}</h2>${linesHtml(intro)}<ul>${links}</ul></section>`);
    blocks.forEach((b) => {
      menu.push({ id: `${id}-${b.number}`, title: `${b.number}. ${b.title.replace(/`/g, '')}`, sub: true });
      panes.push(`<section id="${id}-${b.number}"><h2>${esc(c.name)}</h2><h3>${inlineHtml(`${b.number}. ${b.title}`)}</h3>${linesHtml(b.lines)}</section>`);
    });
  });
  // 画面「直す指摘を選ぶ」には、直さないと決めた箇所への、別の決まりの指摘を出さない(残っている指摘と新しく出た指摘と、最初の照合の指摘だけ)。
  const findings = list.filter((f) => f.status !== OTHER_RULE_STATUS).map((f) => {
    const rank = ranks.find((r) => r.number === f.number);
    return { number: f.number, weight: f.weight, place: placeKey(f), viewpoint: oneLine(f.rule_viewpoint), problem: oneLine(f.problem), decision_needed: f.decision_needed === true, options: f.decision_needed === true ? optionsOf(f).map((o) => oneLine(o)) : [], recommended: rank ? rank.recommended : 1 };
  });
  const data = JSON.stringify({ listName: model.listName, listVersion: model.listVersion, findings }).replace(/</g, '\\u003c');
  const selectPane = `<section id="select"><h2>直す指摘を選ぶ</h2><p>指摘ごとに「直す」か「直さない」を選び、「選んだ結果を保存」を押してください。保存したファイル「直す指摘の選択.json」は、この HTML と同じフォルダに、名前を変えずに置きます。</p>${list.length === 0 ? '<p>指摘は 0 件です。</p>' : ''}<div id="form"></div><button class="so-btn-primary" id="save" type="button">選んだ結果を保存</button><div id="msg"></div></section>`;
  const nav = menu.map((m) => `<a href="#${m.id}"${m.sub ? ' data-sub="1"' : ''}>${esc(m.title)}</a>`).join('');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}</title>
<style>${CSS}</style>
</head>
<body>
<div class="top"><b>${esc(name)}</b> 直す指摘は、左のメニューの「直す指摘を選ぶ」で選び、保存したファイルを、この HTML と同じフォルダに、名前を変えずに置いてください。</div>
<div class="wrap"><nav class="so-nav">${nav}</nav><main>${selectPane}${panes.join('')}</main></div>
<script type="application/json" id="data">${data}</script>
<script>${APP}</script>
</body>
</html>
`;
}
