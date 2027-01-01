// 目的: セットと外部ツールの分類(catalog/データ/分類.json の語彙、目的.json の facets、外部ツール.json)を確かめ、画面に渡す形にする。build-skill-catalog.mjs が読む。
// 分類の決まりは catalog/設計書/04-並び順と分け方.md、項目は 05-データの設計.md、止める条件は 06-作り方と確かめ方.md にある。
import { createRequire } from "node:module";
const { normalize } = createRequire(import.meta.url)("./facet-search.js");

const STATED = ["languages", "testLevels", "testViews", "methods"];
// 語の id の配列で書くタグのグループ。セットか外部ツールに付ける項目があるときだけ書く
const PLAIN = ["topics", "handling", "resourceTypes", "mechanisms", "knowledge"];
const TEXT = (v) => typeof v === "string" && v.trim() !== "";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HTTPS = /^https:\/\/[^\s"'<>]+$/;
// 手で書くと二重管理になる項目。スクリプトがデータから計算する
const DERIVED = ["origin", "acquisition", "parts", "skillCount", "ruleCount", "count", "counts", "phases"];
const FACET_KEYS = ["subcategory", "placement", "kind", "publication", "adoption", "maturity", ...STATED, "targets", "judgement", "tools", "runtimes", "agents", "prerequisites", "relations", "evidence", "aliases", ...PLAIN];
const TOOL_KEYS = ["id", "name", "line", "target", "origin", "acquisition", "parts", "source", "install", "pinnedVersion", ...FACET_KEYS];
const SOURCE_KEYS = ["url", "docs", "author", "checkedAt", "observedVersion", "license", "licenseUrl", "licenseChecked"];
const INSTALL_KEYS = ["checked", "needs", "cautions", "steps", "remove"];
// 導入の案内の確かめ方: documented は公式の説明から書いただけ、executed は実際に動かした
const CHECKED = ["documented", "executed"];
const GOAL_KEYS = ["id", "name", "line", "target", "stage", "folder", "flow", "after", "rules", "separate", "finals", "facets"];

const axisOf = (vocab, key) => vocab.axes.find((a) => a.key === key) || { terms: [] };
const termOf = (list, id) => (list || []).find((x) => x.id === id);

// 語彙そのものの確かめ
export function checkVocab(vocab) {
  const errors = [], at = (s) => errors.push(`分類.json: ${s}`);
  const lists = [["subcategories", vocab.subcategories], ...vocab.axes.map((a) => [a.key, a.terms]), ...["supports", "needs", "runtimes", "agents", "judgements", "targets", "relations"].map((k) => [k, vocab[k]])];
  const words = new Map();
  for (const [key, terms] of lists) {
    const seen = new Set();
    for (const x of terms || []) {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(x.id || "")) at(`${key} の id「${x.id}」が、英小文字、数字、ハイフンの形ではありません。`);
      if (seen.has(x.id)) at(`${key} の id「${x.id}」が重なっています。`);
      seen.add(x.id);
      if (!TEXT(x.name)) at(`${key} の ${x.id} が、表示名 name を持っていません。`);
      if (x.retired && !(termOf(terms, x.movedTo) && !termOf(terms, x.movedTo).retired)) at(`${key} の使わなくなった語 ${x.id} の、移す先 movedTo「${x.movedTo}」がありません。`);
      if (x.parent && !termOf(terms, x.parent)) at(`${key} の ${x.id} の上の語 parent「${x.parent}」がありません。`);
      if (!Array.isArray(x.aliases)) continue;
      if (!TEXT(x.line)) at(`${key} の ${x.id} が、定義 line を持っていません。`);
      // 「不明」のように、複数の軸にあってよい表示名があるので、検索に使う軸だけを比べる
      if (!["subcategories", ...STATED, "tools", "topics"].includes(key)) continue;
      const own = new Set([x.name, ...x.aliases].map(normalize));
      x.aliases.filter((w) => [...normalize(w)].length < 2).forEach((w) => at(`${key} の ${x.id} の別名「${w}」が 1 文字です。`));
      for (const w of own) {
        if (words.has(w)) at(`「${w}」が、${words.get(w)} と ${key} の ${x.id} の 2 つの語を指しています。`);
        words.set(w, `${key} の ${x.id}`);
      }
    }
  }
  const all = lists.flatMap(([, t]) => (t || []).map((x) => x.id));
  (vocab.related || []).forEach((r) => r.terms.filter((id) => !all.includes(id)).forEach((id) => at(`related の語 ${id} がありません。`)));
  axisOf(vocab, "methods").terms.filter((m) => m.view && !termOf(axisOf(vocab, "testViews").terms, m.view)).forEach((m) => at(`methods の ${m.id} の視点 view「${m.view}」がありません。`));
  return { errors, words };
}

// 採用済みの外部ツールの、固定する版と導入の案内の確かめ。版を書かない導入、確かめずに外から落として動かす形、使わないと決めた入手先を止める
function checkInstall(x, at, today) {
  const g = x.install || {}, pin = x.pinnedVersion, steps = g.steps || [];
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(pin || "")) { at(`採用済みですが、固定する版 pinnedVersion「${pin}」が、1 つの版ではありません。`); return; }
  if (pin !== x.source?.observedVersion) at(`固定する版 ${pin} が、確かめた版 ${x.source?.observedVersion} と違います。版を上げるときは、出典を確かめ直してください。`);
  Object.keys(g).filter((k) => !INSTALL_KEYS.includes(k)).forEach((k) => at(`導入の案内 install に、知らない項目「${k}」があります。`));
  for (const k of ["needs", "remove"]) if (!TEXT(g[k])) at(`導入の案内の ${k} がありません。`);
  if (!steps.length || steps.some((s) => !TEXT(s.title) || !(TEXT(s.text) || s.commands?.length))) at("導入の案内の手順 steps がないか、題名か中身がない手順があります。");
  const c = g.checked || {};
  if (!CHECKED.includes(c.state) || !TEXT(c.text) || !DATE.test(c.at || "") || c.at > today) at("導入の案内を確かめた記録 checked(state、at、text)がないか、形が違います。");
  if (x.maturity !== "stable" && !(g.cautions || []).length) at("安定版と確かめていないのに、導入の案内に注意 cautions がありません。");
  const lines = steps.flatMap((s) => s.commands || []), pkgs = (x.parts || []).filter((p) => p.kind === "package").map((p) => p.id);
  for (const l of lines) {
    if (/skills\.sh|npx skills\b|\b(curl|wget)\b|@latest\b/.test(l)) at(`導入の案内に、使えないコマンド「${l}」があります。`);
    const add = l.match(/^(?:npm (?:install|i)|pnpm add|yarn add) (.+)$/);
    if (add) add[1].split(" ").filter((w) => w && !w.startsWith("-") && !/.@\d+\.\d+\.\d+[^ ]*$/.test(w)).forEach((w) => at(`導入のコマンドの「${w}」に、固定する版がありません。`));
    if (/^npx /.test(l) && !/^npx --no -- /.test(l)) at(`「${l}」は、入れた版がないときに別の版を落とします。npx --no -- と書いてください。`);
  }
  pkgs.filter((p) => !lines.some((l) => l.split(" ").includes(`${p}@${pin}`))).forEach((p) => at(`導入のコマンドに ${p}@${pin} がありません。`));
}

// 1 件の分類の確かめ。x は目的の facets か、外部ツール.json の 1 件
function checkOne(x, { at, vocab, words, target, external, ids, id, today }) {
  const isTest = vocab.subcategories.some((s) => s.target === target);
  const listed = x.publication !== "draft";
  const allowed = external ? TOOL_KEYS : FACET_KEYS;
  Object.keys(x).filter((k) => !allowed.includes(k)).forEach((k) => at(DERIVED.includes(k) ? `「${k}」は、スクリプトがデータから計算するので、手で書けません。` : `知らない項目「${k}」があります。`));
  const inVocab = (terms, v, what) => {
    const t = termOf(terms, v);
    if (!t) {
      const other = [...vocab.axes.map((a) => [a.name, a.terms]), ["実行環境", vocab.runtimes], ["AI エージェント", vocab.agents]].find(([, l]) => l !== terms && termOf(l, v));
      at(`${what}の「${v}」が、分類.json にありません${other ? `(「${other[0]}」の語です)` : ""}。`);
    } else if (t.retired) at(`${what}の「${v}」は、使わなくなった語です。「${t.movedTo}」に直してください。`);
    return t;
  };
  if (!["draft", "listed", "retired"].includes(x.publication)) at(`掲載 publication「${x.publication}」が、draft、listed、retired のどれでもありません。`);
  for (const k of ["kind", "adoption"]) inVocab(axisOf(vocab, k).terms, x[k], axisOf(vocab, k).name);
  if (external ? x.kind === "set" : x.kind !== "set") at(`種別 kind「${x.kind}」が、置くファイルと合いません。セットは目的.json に、ツールは外部ツール.json に書きます。`);
  if (x.maturity !== undefined || listed) inVocab(axisOf(vocab, "maturity").terms, x.maturity, "成熟度");

  // サブカテゴリーと、決めた番号
  const sub = x.subcategory === undefined ? null : inVocab(vocab.subcategories, x.subcategory, "サブカテゴリー");
  if (Array.isArray(x.subcategory)) at("サブカテゴリーは 1 つだけです。");
  if (sub && sub.target !== target) at(`サブカテゴリー「${sub.name}」は、カテゴリー「${sub.target}」の物です。カテゴリー「${target}」には付けられません。`);
  if (isTest && listed && !x.subcategory) at("サブカテゴリー subcategory がありません。");
  if (isTest && listed && !(x.placement && TEXT(x.placement.reason))) at("置き場所を決めた番号と理由 placement がありません。");
  if (sub && x.placement && x.placement.rule !== sub.rule) at(`置き場所を決めた番号 ${x.placement.rule} が、サブカテゴリー「${sub.name}」の番号 ${sub.rule} と違います。`);

  // 状態付きの値
  const evidence = x.evidence || {};
  for (const k of [...STATED, "targets", "agents"]) {
    const v = x[k], name = { targets: "対象の物", agents: "AI エージェント" }[k] || axisOf(vocab, k).name;
    if (v === undefined) { if (listed && STATED.includes(k)) at(`${name} ${k} がありません。分からないときは unknown と書いてください。`); continue; }
    if (!vocab.states.some((s) => s.id === v.state)) { at(`${name}の状態「${v.state}」が、分類.json の states にありません。`); continue; }
    Object.keys(v).filter((n) => !["state", "values"].includes(n)).forEach((n) => at(`${name}に、知らない項目「${n}」があります。`));
    const values = v.values || [];
    if (v.state === "known" && !values.length) at(`${name}が known ですが、値がありません。`);
    if (v.state !== "known" && v.values !== undefined) at(`${name}が ${v.state} ですが、値を持っています。`);
    if ((v.state === "known" || v.state === "agnostic") && !TEXT(evidence[k])) at(`${name}が ${v.state} ですが、根拠 evidence.${k} がありません。`);
    if (isTest && v.state === "not-applicable" && ["testLevels", "testViews", "methods"].includes(k)) at(`${name}は、カテゴリー「${target}」では not-applicable にできません。`);
    const idOf = (e) => (k === "languages" ? e.id : e);
    values.forEach((e) => {
      inVocab(k === "targets" ? vocab.targets : k === "agents" ? vocab.agents : axisOf(vocab, k).terms, idOf(e), name);
      if (k === "languages" && !termOf(vocab.supports, e.support)) at(`言語「${e.id}」の対応度 support「${e.support}」が、分類.json にありません。`);
    });
    if (new Set(values.map(idOf)).size !== values.length) at(`${name}に、同じ値が 2 つあります。`);
  }
  // 手法によっては、視点が決まる。視点が不明のときは止めない
  if (x.methods?.state === "known" && x.testViews?.state === "known") x.methods.values.forEach((m) => {
    const need = termOf(axisOf(vocab, "methods").terms, m)?.view;
    if (need && !x.testViews.values?.includes(need)) at(`手法「${termOf(axisOf(vocab, "methods").terms, m).name}」は、テストの視点「${termOf(axisOf(vocab, "testViews").terms, need).name}」を必ず含みますが、ありません。`);
  });
  (x.judgement || []).forEach((v) => inVocab(vocab.judgements, v, "判定の仕方"));
  (x.runtimes || []).forEach((v) => inVocab(vocab.runtimes, v.id, "実行環境"));
  (x.tools || []).forEach((v) => { inVocab(axisOf(vocab, "tools").terms, v.id, "ツール"); if (!termOf(vocab.needs, v.need)) at(`ツール「${v.id}」の need「${v.need}」が、分類.json の needs にありません。`); });
  PLAIN.filter((k) => x[k] !== undefined).forEach((k) => {
    const name = axisOf(vocab, k).name, v = x[k];
    if (!Array.isArray(v) || !v.length) { at(`${name} ${k} が、語の id の配列ではありません。`); return; }
    v.forEach((id) => inVocab(axisOf(vocab, k).terms, id, name));
    if (new Set(v).size !== v.length) at(`${name}に、同じ値が 2 つあります。`);
    if (!TEXT(evidence[k])) at(`${name}の根拠 evidence.${k} がありません。`);
  });
  Object.keys(evidence).filter((k) => !allowed.includes(k)).forEach((k) => at(`根拠 evidence の「${k}」という項目がありません。`));
  (x.aliases || []).forEach((w) => {
    if ([...normalize(w)].length < 2) at(`別名「${w}」が 1 文字です。`);
    if (words.has(normalize(w))) at(`別名「${w}」が、分類.json の ${words.get(normalize(w))} と重なっています。`);
  });
  (x.relations || []).forEach((r) => {
    inVocab(vocab.relations, r.type, "関係の種類");
    if (r.id === id) at("関係が、自分を指しています。");
    else if (!ids.has(r.id)) at(`関係の相手「${r.id}」がありません。`);
  });
  if (!external) return;

  // 外部ツールだけの項目
  for (const k of ["name", "line"]) if (!TEXT(x[k])) at(`${k} がありません。`);
  inVocab(axisOf(vocab, "origin").terms, x.origin, "出自");
  if (!(x.acquisition || []).length) at("入手方法 acquisition がありません。");
  (x.acquisition || []).forEach((v) => inVocab(axisOf(vocab, "acquisition").terms, v, "入手方法"));
  if (!(x.parts || []).length) at("部品 parts がありません。");
  (x.parts || []).forEach((p) => { if (!["package", "cli", "skill", "action"].includes(p.kind) || !TEXT(p.id)) at(`部品 ${JSON.stringify(p)} の形が違います。`); });
  if (x.adoption !== "adopted") ["install", "pinnedVersion"].filter((k) => x[k] !== undefined).forEach((k) => at(`採用済みでないので、${k === "install" ? "導入の案内 install" : "固定する版 pinnedVersion"} を書けません。`));
  else if (listed) checkInstall(x, at, today);
  const s = x.source || {};
  Object.keys(s).filter((k) => !SOURCE_KEYS.includes(k)).forEach((k) => at(`出典 source に、知らない項目「${k}」があります。`));
  SOURCE_KEYS.filter((k) => k !== "docs" && !TEXT(s[k])).forEach((k) => at(`出典の ${k} がありません。`));
  ["url", "docs", "licenseUrl"].filter((k) => s[k] && !HTTPS.test(s[k])).forEach((k) => at(`出典の ${k} が、https:// で始まる URL ではありません。`));
  ["checkedAt", "licenseChecked"].filter((k) => s[k]).forEach((k) => {
    if (!DATE.test(s[k]) || new Date(s[k] + "T00:00:00Z").toISOString().slice(0, 10) !== s[k]) at(`出典の ${k}「${s[k]}」が、YYYY-MM-DD の日付ではありません。`);
    else if (s[k] > today) at(`出典の ${k}「${s[k]}」が、未来の日付です。`);
  });
  if (s.observedVersion === "unknown" && !TEXT(evidence.source)) at("確かめた版が unknown ですが、理由 evidence.source がありません。");
}

// 戻り値: errors、warnings と、目的の名前ごとの facets(sets)、画面に出す外部ツール(tools)
// zipId(目的の名前) は、zip か規約の zip の名前を返す。ないときは null
export function checkFacets({ vocab, goals, targets, tools, zipId, derive, previous = [], now = new Date() }) {
  const { errors, words } = checkVocab(vocab), warnings = [];
  // 日本の日付は、世界標準時より先に変わる
  const today = new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const ids = new Set(), names = new Set();
  const take = (id, name, at) => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id || "")) at(`id「${id}」が、英小文字、数字、ハイフンの形ではありません。`);
    if (ids.has(id)) at(`id「${id}」が重なっています。`);
    if (names.has(name)) at("名前が、ほかの物と重なっています。");
    ids.add(id); names.add(name);
  };
  const atGoal = (g) => (s) => errors.push(`目的.json の目的「${g.name}」: ${s}`), atTool = (x) => (s) => errors.push(`外部ツール.json の「${x.id}」: ${s}`);
  goals.forEach((g) => take(g.id, g.name, atGoal(g)));
  tools.forEach((x) => take(x.id, x.name, atTool(x)));
  goals.forEach((g) => {
    const at = atGoal(g), zip = zipId(g.name);
    Object.keys(g).filter((k) => !GOAL_KEYS.includes(k)).forEach((k) => at(`知らない項目「${k}」があります。`));
    if (zip && zip !== g.id) at(`id「${g.id}」が、zip の名前「${zip}」と違います。`);
    const old = previous.find((p) => p.name === g.name);
    if (old && old.id && old.id !== g.id) at(`公開した id「${old.id}」が「${g.id}」に変わっています。id は変えられません。`);
    if (!g.facets) { at("分類 facets がありません。"); return; }
    checkOne(g.facets, { at, vocab, words, target: g.target, external: false, ids, id: g.id, today });
  });
  tools.forEach((x) => {
    const at = atTool(x);
    if (!targets.some((t) => t.name === x.target)) at(`カテゴリー target「${x.target}」が、目的.json の targets にありません。`);
    checkOne(x, { at, vocab, words, target: x.target, external: true, ids, id: x.id, today });
    const limit = termOf(axisOf(vocab, "maturity").terms, x.maturity)?.recheckDays;
    if (limit && x.source && (Date.parse(today) - Date.parse(x.source.checkedAt)) / 864e5 > limit) warnings.push(`確かめ直しの期限切れ: 外部ツール ${x.id} は、${x.source.checkedAt} に確かめてから ${limit} 日を過ぎています。`);
  });
  const sets = new Map(goals.filter((g) => g.facets).map((g) => [g.name, { ...g.facets, ...derive(g) }]));
  // 不明の件数は、少しずつ埋めるために、作るたびに出す
  const rows = [...sets.values(), ...tools];
  warnings.push(`分類が不明の件数: ${STATED.map((k) => `${axisOf(vocab, k).name} ${rows.filter((r) => r[k]?.state === "unknown").length}`).join("、")}(${rows.length} 件のうち)`);
  return { errors, warnings, sets, tools: tools.filter((x) => x.publication === "listed") };
}
