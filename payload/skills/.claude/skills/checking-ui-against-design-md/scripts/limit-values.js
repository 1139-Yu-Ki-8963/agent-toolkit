#!/usr/bin/env node
// 目的: 直しで新しく書く入力の上限(maxlength、minlength、max、min、pattern)の値を、値の定義の根拠で確かめ、確かめられない値を {値} にする部品。上限の指定を読み取る(limitsIn)、増えた指定を出す(addedLimits)、根拠にできない理由を出す(evidenceProblem)、直し方の案の並びを確かめる(gate)。PLACEHOLDER は値の決まらない箇所に書く文字。ほかのスクリプトが読み込んで使う
// 引数: なし(require で読む。直接実行したときは、何もせずに終わる)
// 読むもの: 根拠が指すファイル(evidenceProblem と gate が読む)
// 書くもの: なし
// 終了コード: 0(直接実行したときは、何もせずに終わる)
const fs = require("fs");
const path = require("path");

const PLACEHOLDER = "{値}";
// 値の形。{値}、引用符の中、引用符のない並びの順に読む。JSX の {80} の波括弧は値に含めない
const VALUE = String.raw`(?:"([^"]*)"|'([^']*)'|(\{値\})|([^\s>;,{}"')]*))`;
const AHEAD = String.raw`(?=\{値\}|["'\w\[^.\-/$])`;
// 値の前の並び。{ value: 80 } は value の値、[80, "文"] は先頭の値を読む。ほかの名前の「名前:」は値にしない
const BEFORE = String.raw`(?:(?:\{\s*)?\{[^{}]*?(?<![\w$])["']?value["']?\s*:\s*|\{\s*(?!["']?[\w$]+["']?\s*:)|)`;
const PLAIN = new RegExp(String.raw`(?<![\w.-])(?:(maxlength|minlength)(?:\s*:\s*\[\s*|\s*[=:]\s*${BEFORE})|(max|min|pattern)=${BEFORE})${AHEAD}${VALUE}`, "gid");
// [maxlength]="…"、[attr.maxlength]="…"、setAttribute("maxlength", …) の形
const BOUND = new RegExp(String.raw`\[(?:attr\.)?(maxlength|minlength)\]\s*=\s*\{?\s*${AHEAD}${VALUE}`, "gid");
const SET = new RegExp(String.raw`setAttribute\(\s*["'](maxlength|minlength)["']\s*,\s*${AHEAD}${VALUE}`, "gid");
const NOT_INPUT = /format|convert|^(progress|meter)$/i;

// 上限の指定を {name, value, at(値の位置)} の並びで返す
function limitsIn(text) {
  const src = String(text ?? "");
  const out = [];
  const take = (m, name, first) => {
    for (let g = first; g < first + 4; g++) {
      if (m[g] === undefined) continue;
      // 閉じの「/」(<input max=5/>)は値に含めない
      const value = g === first + 3 ? m[g].replace(/\/$/, "") : m[g];
      out.push({ name, value, at: m.indices[g][0] });
      return;
    }
  };
  for (const m of src.matchAll(PLAIN)) {
    if (m[2]) {
      const tag = [...src.slice(0, m.index).matchAll(/<([A-Za-z][\w.:-]*)/g)].at(-1)?.[1];
      if (tag && NOT_INPUT.test(tag)) continue;
    }
    take(m, (m[1] ?? m[2]).toLowerCase(), 3);
  }
  for (const re of [BOUND, SET]) for (const m of src.matchAll(re)) take(m, m[1].toLowerCase(), 2);
  return out.sort((a, b) => a.at - b.at);
}

// 名前と値の組を 1 対 1 で消し込み、後の文にだけ残る指定を返す
function addedLimits(before, after) {
  const had = limitsIn(before).map((x) => `${x.name} ${x.value}`);
  return limitsIn(after).filter((x) => {
    const i = had.indexOf(`${x.name} ${x.value}`);
    if (i < 0) return true;
    had.splice(i, 1);
    return false;
  });
}

const SKIP_DIRS = new Set(["ui-check-results", "design-inventory-results", "e2e", "test", "tests", "__tests__", "node_modules", ".git"]);
const SCREEN_EXTS = new Set("html htm xhtml jsp vue jsx tsx svelte cshtml erb astro ejs hbs handlebars mustache twig njk liquid pug haml css scss sass less styl".split(" "));
const INPUT_WRITING = [
  /<\/?\s*(?:input|textarea|select|imart)(?![\w-])/i,
  /<\/?\s*[\w.:-]*(?:input|textfield)(?![\w.:-])/i,
  /(?<![\w-])(?:maxlength|minlength)\]?\s*=\s*["'{]/i,
  /(?<![\w.-])(?:max|min|pattern)=["'{]/i,
  /setAttribute\(\s*["'](?:maxlength|minlength|max|min|pattern)["']/i,
  /(?<![\w-])(?:inputProps|slotProps)(?![\w-])/,
];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

// 根拠にできない理由を返す。根拠にできれば null
function evidenceProblem(evidence, value, project) {
  if (!evidence || typeof evidence.file !== "string" || !Number.isInteger(evidence.line) || typeof evidence.quote !== "string") return "根拠が {file, line, quote} の形でない";
  if (!project || !evidence.file) return "プロジェクトのフォルダかファイルがない";
  const rel = path.relative(real(project), real(path.resolve(project, evidence.file)));
  if (rel === "" || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return "プロジェクトの外のファイル";
  const parts = rel.split(path.sep);
  if (parts.slice(0, -1).some((d) => SKIP_DIRS.has(d))) return "結果か試験か外部の部品のフォルダのファイル";
  if (SCREEN_EXTS.has(path.extname(rel).slice(1).toLowerCase())) return "画面と見た目のファイル";
  let lines;
  try { lines = fs.readFileSync(path.resolve(project, evidence.file), "utf8").split(/\r?\n/); } catch { return "ファイルを読めない"; }
  const quote = evidence.quote.trim();
  if (quote === "") return "引用が空";
  if (!(lines[evidence.line - 1] ?? "").includes(quote)) return "その行に引用がない";
  if (INPUT_WRITING.some((re) => re.test(quote))) return "引用が画面の入力欄の書き方";
  const v = String(value ?? "");
  if (v === "" || v === PLACEHOLDER) return "値がない";
  const has = /^\d+(?:\.\d+)?$/.test(v) ? new RegExp(`(?<![\\d.])${escapeRe(v)}(?![\\d.])`).test(quote) : quote.includes(v);
  return has ? null : "引用に値がない";
}

const squash = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const countOf = (s) => String(s ?? "").split(PLACEHOLDER).length - 1;
// 案の中の「直す前の文、直した後の文」の組(案の 1 件目と others)
const pairsOf = (before, option) => [{ before, after: option.after }, ...(option.others ?? [])];
const addedOf = (before, option) => pairsOf(before, option).flatMap((p) => addedLimits(p.before, p.after));
const key = (option) => JSON.stringify([squash(option.after), (option.others ?? []).map((o) => [o.file, squash(o.before), squash(o.after)])]);

// 指定が choose に当たる増えた上限の値を {値} にする。位置がずれないように後ろから置き換える
function blank(before, after, choose) {
  let out = String(after ?? "");
  const values = [];
  for (const x of addedLimits(before, out).sort((a, b) => b.at - a.at)) {
    if (x.value === PLACEHOLDER || !choose(x)) continue;
    out = out.slice(0, x.at) + PLACEHOLDER + out.slice(x.at + x.value.length);
    values.push(x.value);
  }
  return { out, values };
}

function blankOption(before, option, choose) {
  const main = blank(before, option.after, choose);
  const replaced = [...(option.replaced ?? []), ...main.values];
  const others = (option.others ?? []).map((o) => {
    const r = blank(o.before, o.after, choose);
    replaced.push(...r.values);
    return { ...o, after: r.out };
  });
  return { ...option, after: main.out, others, replaced };
}

// 直す前の文にない日本語の名前の波括弧が残るか、上限でない位置に {値} が増える案
function unreadable(before, option) {
  return pairsOf(before, option).some((p) => {
    const names = String(p.after ?? "").match(/(?<!\$)\{[\p{L}\p{N}_]*[ぁ-んァ-ヶ一-龠々][\p{L}\p{N}_ー々]*\}/gu) ?? [];
    if (names.some((n) => n !== PLACEHOLDER && !String(p.before ?? "").includes(n))) return true;
    return countOf(p.after) - countOf(p.before) > addedLimits(p.before, p.after).filter((x) => x.value === PLACEHOLDER).length;
  });
}

// 直す前の文と案の並び({after, others, evidence})を確かめ、{items, needs, basis, conflicts} を返す
function gate(before, options, project, isLimitRule) {
  const proofs = (option, value) => (option.evidence ?? []).filter((e) => evidenceProblem(e, value, project) === null);
  const verified = (option, value) => proofs(option, value).length > 0;

  // 案どうしで根拠のある値が違う名前は、どの値も決めない
  const byName = new Map();
  for (const o of options) {
    const added = addedOf(before, o);
    for (const name of new Set(added.map((x) => x.name))) {
      const same = added.filter((x) => x.name === name);
      if (same.length !== 1 || !verified(o, same[0].value)) continue;
      if (!byName.has(name)) byName.set(name, new Map());
      byName.get(name).set(same[0].value, proofs(o, same[0].value));
    }
  }
  const conflicts = [...byName].filter(([, v]) => v.size > 1).map(([name, v]) => ({ name, evidence: [...v.values()].flat() }));
  const clash = new Set(conflicts.map((c) => c.name));

  let items = options.map((o) => blankOption(before, o, (x) => clash.has(x.name) || !verified(o, x.value)));

  const holes = (o) => addedOf(before, o).filter((x) => x.value === PLACEHOLDER);
  if (items.some((o) => holes(o).length > 0)) {
    const sure = items.filter((o) => addedOf(before, o).length > 0 && holes(o).length === 0);
    const open = items.filter((o) => holes(o).length === 0);
    if (sure.length > 0) items = sure;
    else if (isLimitRule) items = items.filter((o) => holes(o).length > 0);
    else if (open.length > 0) items = open;
  }

  const unique = new Map();
  for (const o of items) {
    const k = key(o);
    if (!unique.has(k)) unique.set(k, o);
    else unique.set(k, { ...unique.get(k), evidence: [...(unique.get(k).evidence ?? []), ...(o.evidence ?? [])] });
  }
  items = [...unique.values()];

  const readable = items.filter((o) => !unreadable(before, o));
  if (readable.some((o) => !isLimitRule || addedOf(before, o).length > 0)) items = readable;

  let needs = null;
  if (items.some((o) => unreadable(before, o))) needs = "手";
  else if (items.some((o) => holes(o).length > 0)) {
    needs = items.every((o) => holes(o).length === 1 && /^(max|min)length$/.test(holes(o)[0].name)) ? "値" : "手";
  }

  const basis = new Map();
  for (const o of items) {
    for (const x of addedOf(before, o)) {
      if (x.value === PLACEHOLDER) continue;
      for (const e of proofs(o, x.value)) basis.set(JSON.stringify([e.file, e.line, e.quote]), { file: e.file, line: e.line, quote: e.quote });
    }
  }
  return { items, needs, basis: [...basis.values()], conflicts };
}

module.exports = { PLACEHOLDER, limitsIn, addedLimits, evidenceProblem, gate };
