// データの計算の部品。scripts/build-skill-catalog.mjs の計算の行を写したもの。
// inputs: data, conf, videos, root, payload, goalScene, skillNames, downloadSets, setParts, catalogFacets, chatRowsWithoutSample
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

export function compute(inputs) {
const { root, payload, conf, chatRowsWithoutSample } = inputs;
const { checkScene, checkOutputs, sceneBody, FONT, WIDTH, HEIGHT } = inputs.goalScene;
const { checkSkillNames } = inputs.skillNames;
const { FOLDERS, KIT, PLUGINS, folderOpen } = inputs.downloadSets;
const { SETS, labelOf, pluginsOf, rulesOf } = inputs.setParts;
const { checkFacets } = inputs.catalogFacets;
// 各スキルの説明の図。スキルのフォルダに guide.html があればそれを指し、なければ、新しい形に移す前のスキルが references/ に持つ図を指す。
const GUIDE = "guide.html";
const MINDMAP = "references/スキルの構成.html";
const errors = [];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const read = (p) => fs.readFileSync(p, "utf8");
const splitFront = (text) => {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  return m ? { front: m[1], body: text.slice(m[0].length) } : { front: "", body: text };
};

function description(md) {
  const lines = splitFront(read(md)).front.split("\n");
  const i = lines.findIndex((l) => /^description:/.test(l));
  if (i < 0) return "";
  let d = lines[i].replace(/^description:\s*/, "");
  if (/^[|>]/.test(d)) d = "";
  for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); j++) d += " " + lines[j].trim();
  return d.replace(/^"|"$/g, "").replace(/\s+/g, " ").trim();
}
// 説明のうち、AI 向けの起動条件(「発動する場面」から後ろ)を除いた部分。
const shortDesc = (d) => { const i = d.indexOf("発動する場面"); return i > 0 ? d.slice(0, i).trim() : d; };

// 規約の md から、規則を取り出す。型は次の 3 つ。
//   節あり: 「## 守ること」の下に「### 節」があり、その下に「規則 N: 題」が並ぶ
//   節なし: 「## 守ること」の下に「規則 N: 題」が直接並ぶ
//   見出し: 「## 守ること」がなく、「## 題」の 1 つずつが 1 つの決まり(この文書について、用語を除く)
function parseRules(text) {
  const lines = splitFront(text).body.split("\n");
  const items = [];
  let cur = null;
  const start = lines.findIndex((l) => l.trim() === "## 守ること");
  if (start >= 0) {
    let sec = "";
    for (const l of lines.slice(start + 1)) {
      if (/^## /.test(l)) break;
      const s = l.match(/^### (.+)/);
      if (s) { sec = s[1].trim(); cur = null; continue; }
      const r = l.match(/^規則 (\d+): (.+)/);
      if (r) { cur = { sec, no: "規則 " + r[1], title: r[2].trim(), body: [] }; items.push(cur); continue; }
      if (cur) cur.body.push(l);
    }
  } else {
    for (const l of lines) {
      const h = l.match(/^## (.+)/);
      if (h) { const t = h[1].trim(); cur = ["この文書について", "この規約について", "用語"].includes(t) ? null : { sec: "", no: "", title: t, body: [] }; if (cur) items.push(cur); continue; }
      if (cur) cur.body.push(l);
    }
  }
  return items;
}

function about(text) {
  const lines = splitFront(text).body.split("\n");
  const i = lines.findIndex((l) => /^## この(規約|文書)について/.test(l));
  if (i < 0) return "";
  const para = [];
  for (const l of lines.slice(i + 1)) { if (/^#/.test(l)) break; if (l.trim()) para.push(l.trim()); else if (para.length) break; }
  return para.join("");
}

// ---- 配布フォルダの中身を読み、skill-catalog.json と突き合わせる ----
const skillInfo = {};
const ruleInfo = {};
const folders = conf.folders.map((f) => {
  const base = path.join(payload, f.dir, ".claude");
  const skillsDir = path.join(base, "skills");
  const onDisk = fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir).filter((n) => fs.existsSync(path.join(skillsDir, n, "SKILL.md"))).sort() : [];
  const listed = f.skills.map((s) => s.name);
  onDisk.filter((n) => !listed.includes(n)).forEach((n) => errors.push(`payload/${f.dir} のスキル ${n} が、skill-catalog.json の folders にありません。`));
  listed.filter((n) => !onDisk.includes(n)).forEach((n) => errors.push(`skill-catalog.json の folders のスキル ${n} が、payload/${f.dir}/.claude/skills/ にありません。`));
  if (f.groups) f.skills.filter((s) => !f.groups.some((g) => g.name === s.cat)).forEach((s) => errors.push(`skill-catalog.json の folders のスキル ${s.name} の cat「${s.cat}」が、${f.dir} の groups にありません。`));
  const skills = f.skills.filter((s) => onDisk.includes(s.name)).map((s) => {
    const dir = path.join(skillsDir, s.name);
    const figFile = [GUIDE, MINDMAP].find((p) => fs.existsSync(path.join(dir, p)));
    const fig = figFile ? `${f.dir}/.claude/skills/${s.name}/${figFile}` : "";
    const info = { ...s, folder: f.dir, desc: description(path.join(dir, "SKILL.md")), loc: `payload/${f.dir}/.claude/skills/${s.name}/`, fig };
    skillInfo[s.name] = info;
    return info;
  });

  const rulesDir = path.join(base, "rules");
  const ruleDocs = [];
  const walk = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".md")) ruleDocs.push(path.relative(rulesDir, p)); } };
  walk(rulesDir);
  const docsOnDisk = ruleDocs.filter((p) => !/template/i.test(p) || p.endsWith("-rule.md")).sort();
  const docsListed = f.rules.flatMap((r) => r.docs);
  docsOnDisk.filter((p) => !docsListed.includes(p)).forEach((p) => errors.push(`payload/${f.dir} の規約 ${p} が、skill-catalog.json の folders にありません。`));
  docsListed.filter((p) => !docsOnDisk.includes(p)).forEach((p) => errors.push(`skill-catalog.json の folders の規約 ${p} が、payload/${f.dir}/.claude/rules/ にありません。`));
  const rules = f.rules.filter((r) => r.docs.every((p) => docsOnDisk.includes(p))).map((r) => {
    const texts = r.docs.map((p) => read(path.join(rulesDir, p)));
    const groups = [];
    texts.forEach((t, di) => {
      const items = parseRules(t);
      if (!items.length) errors.push(`規約 ${f.dir}/.claude/rules/${r.docs[di]} から、規則を 1 つも取り出せません。`);
      items.forEach((it) => {
        const label = [r.labels ? r.labels[di] : "", it.sec].filter(Boolean).join(" ・ ");
        let g = groups[groups.length - 1];
        if (!g || g.label !== label) { g = { label, items: [] }; groups.push(g); }
        g.items.push(it);
      });
    });
    const always = texts.every((t) => !/^paths:/m.test(splitFront(t).front));
    const typed = groups.some((g) => g.items.some((it) => it.no));
    const info = { ...r, folder: f.dir, groups, load: always ? "常に" : "条件付き", unit: typed ? "規則" : "見出し", count: groups.reduce((a, g) => a + g.items.length, 0), about: about(texts[0]), loc: `payload/${f.dir}/.claude/rules/${path.dirname(r.docs[0])}/` };
    ruleInfo[r.name] = info;
    return info;
  });
  return { ...f, skills, rules };
});

// 呼び出し側の inputs を書き換えないように、複製を返す(下の計算は、出力の表の 4 つ目の値を書き換える)
const readData = (n) => structuredClone(inputs.data[n]);
const T = { kinds: readData("種類.json").kinds, srcs: readData("出どころ.json").srcs, phases: readData("工程.json").phases, cats: readData("カテゴリー.json").cats, views: readData("観点.json").views, items: readData("物.json").items };
// 公式のプラグインと本体のコマンドは、skill-catalog.json の folders になく、物.json にだけある
const officialItem = (id) => T.items.find((x) => x.id === id && x.src !== "自作");
{
  const db = new DatabaseSync(":memory:");
  db.exec(read(path.join(root, "catalog/schema.sql")));
  const why = (e) => /UNIQUE|PRIMARY KEY/.test(e.message) ? "名前か id が重なっています" : /FOREIGN KEY/.test(e.message) ? "値を決める表にない値を持っています" : /NOT NULL/.test(e.message) ? "書かなければならない項目がありません" : /CHECK/.test(e.message) ? "項目の組み合わせが決まりに合いません" : e.message;
  const put = (sql, args, at) => { try { db.prepare(sql).run(...args); } catch (e) { errors.push(`${at}: ${why(e)}。`); } };
  T.kinds.forEach((k) => put("INSERT INTO kind (name, look) VALUES (?, ?)", [k.name, k.look ?? null], `種類.json の ${k.name}`));
  T.srcs.forEach((s, i) => put("INSERT INTO src (name, seq, mark, look, line) VALUES (?, ?, ?, ?, ?)", [s.name, i + 1, s.mark ?? null, s.look ?? null, s.line ?? null], `出どころ.json の ${s.name}`));
  T.phases.forEach((s, i) => put("INSERT INTO phase (name, seq) VALUES (?, ?)", [s.name, i + 1], `工程.json の ${s.name}`));
  T.phases.forEach((s) => put("UPDATE phase SET pair = ? WHERE name = ?", [s.pair ?? null, s.name], `工程.json の ${s.name} の pair「${s.pair}」`));
  T.cats.forEach((s, i) => put("INSERT INTO cat (name, seq) VALUES (?, ?)", [s.name, i + 1], `カテゴリー.json の ${s.name}`));
  T.views.forEach((s, i) => put("INSERT INTO view (name, seq, line) VALUES (?, ?, ?)", [s.name, i + 1, s.line ?? null], `観点.json の ${s.name}`));
  T.items.forEach((it, i) => {
    put("INSERT INTO item (id, seq, kind, src, ja, desc, note, all_phases, cat, url, ver, license, license_checked, author, license_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [it.id ?? null, i + 1, it.kind ?? null, it.src ?? null, it.ja ?? null, it.desc ?? null, it.note ?? null, it.allPhases === true ? 1 : it.allPhases === false ? 0 : null, it.cat ?? null, it.url ?? null, it.ver ?? null, it.license ?? null, it.licenseChecked ?? null, it.author ?? null, it.licenseUrl ?? null],
      `物.json の ${it.id}(kind「${it.kind}」、src「${it.src}」、cat「${it.cat}」)`);
    (it.phases || []).forEach((ph) => put("INSERT INTO item_phase (item, phase) VALUES (?, ?)", [it.id, ph], `物.json の ${it.id} の phases の「${ph}」`));
    (it.views || []).forEach((v, j) => put("INSERT INTO item_view (item, view, seq) VALUES (?, ?, ?)", [it.id, v, j + 1], `物.json の ${it.id} の views の「${v}」`));
  });
  db.close();
}
T.items.forEach((it) => {
  if (!it.allPhases && !(it.phases || []).length) errors.push(`物.json の ${it.id} が、全工程(allPhases)にも、どの工程(phases)にも置かれていません。`);
  if (!(it.views || []).length) errors.push(`物.json の ${it.id} の views が空です。観点を 1 つ以上書いてください。`);
  if ((it.phases || []).length && !it.cat) errors.push(`物.json の ${it.id} は工程に置かれていますが、cat がありません。`);
  if (it.src === "自作" && !(it.kind === "規約" ? ruleInfo[it.id] : skillInfo[it.id]))
    errors.push(`物.json の ${it.id} は「自作」ですが、payload の${it.kind}にありません。`);
  if (it.src === "外部製")
    ["url", "author", "ver", "license", "licenseUrl", "licenseChecked"].filter((k) => !it[k]).forEach((k) => errors.push(`物.json の ${it.id} は「外部製」ですが、${{ url: "取得元(url)", ver: "版(ver)", license: "ライセンス(license)", author: "作者(author)", licenseUrl: "ライセンスの原文の URL(licenseUrl)", licenseChecked: "ライセンスを確認した日(licenseChecked)" }[k]}がありません。`));
  if (it.src === "外部製")
    ["url", "licenseUrl"].filter((k) => it[k] && !/^https:\/\/[^\s"'<>]+$/.test(it[k])).forEach((k) => errors.push(`物.json の ${it.id} の ${k} が、https:// で始まる URL ではありません(リンクに使うので、https の URL だけを書けます)。`));
});
errors.push(...checkSkillNames(T.items, folders.flatMap((f) => f.skills)));

// ページに埋める物。並びは、種類(規約が先)、出どころ、物の表の順。
const rank = (list, name) => list.findIndex((x) => x.name === name);
// 画面に出す説明は、1 文目だけにする。説明を持たない自作の規約は、規約の説明.json の 1 行の説明を使う
const firstSentence = (d) => { const i = d.indexOf("。"); return i < 0 ? d : d.slice(0, i + 1); };
const ruleLines = readData("規約の説明.json").rules || {};
const pageItems = [...T.items]
  .sort((a, b) => rank(T.kinds, a.kind) - rank(T.kinds, b.kind) || rank(T.srcs, a.src) - rank(T.srcs, b.src))
  .map((it) => {
    const mine = it.src === "自作" ? (it.kind === "規約" ? ruleInfo[it.id] : skillInfo[it.id]) : null;
    const src = T.srcs[rank(T.srcs, it.src)] || {};
    return {
      id: it.id, kind: it.kind, look: (T.kinds[rank(T.kinds, it.kind)] || {}).look, mark: src.mark || "", markLook: src.look || "",
      ja: it.ja, desc: firstSentence(shortDesc(it.desc || (mine ? (it.kind === "規約" ? (ruleLines[it.id] || {}).line || mine.about : mine.desc) : ""))), note: it.note || "",
      allPhases: it.allPhases === true, phases: it.phases || [], cat: it.cat || "", views: it.views || [],
      url: it.src === "外部製" ? it.url : "", licUrl: it.src === "外部製" ? it.licenseUrl : "", author: it.src === "外部製" ? it.author : "", licOk: it.src === "外部製" ? `${it.license}。${it.licenseChecked} に確認` : "",
      locLabel: it.src === "自作" || it.src === "未作成" || it.src === "配布前" ? "場所" : it.src === "外部製" ? "取得元" : "入れ方",
      loc: it.src === "自作" ? (mine ? mine.loc : "") : it.src === "未作成" ? "まだ作っていない" : it.src === "配布前" ? "まだ配布フォルダに置いていない" : it.src === "本体" ? "最初から入っている" : it.src === "外部製" ? `${it.url}(版 ${it.ver}、ライセンス ${it.license}、${it.licenseChecked} に確認済み)` : `/plugin install ${it.id}@claude-plugins-official`,
    };
  });
const work = { items: pageItems, phases: T.phases, cats: T.cats.map((c) => c.name), views: T.views };

// V 字の図。工程のボタンの左上の位置(px)。ボタンは 128×56、枠は 1184×464。
const POS = { 要件定義: [8, 8], 基本設計: [120, 132], 詳細設計: [232, 256], 製造: [344, 380], 単体テスト: [536, 380], 結合テスト: [648, 256], 総合テスト: [760, 132], 受け入れテスト: [872, 8], "運用・保守": [1048, 8] };
T.phases.filter((p) => !POS[p.name]).forEach((p) => errors.push(`工程.json の ${p.name} の、V 字の図の位置がありません。scripts/build-skill-catalog.mjs の POS に追加してください。`));
// 図は、この元の大きさで組み、CSS の transform: scale で縮める。倍率は 0.88 倍(CSS の .vfit の --s)。工程を選んだあとは、図をたたんで細い帯を出す。
// 画面に出る範囲は、枠の外のすき間 8px を除いた 1168×448。V の本体(要件定義から受け入れテストまで)の横の中心は、その範囲の 496px。
const BODY_CX = (POS.要件定義[0] + POS.受け入れテスト[0] + 128) / 2 - 8;
const phaseCount = (name) => pageItems.filter((it) => (name === "*" ? it.allPhases : it.phases.includes(name))).length;
const phaseButton = (name, attrs, badge) => {
  const n = phaseCount(name);
  return `<button type="button" class="pb${n || !badge ? "" : " zero"}" data-ph="${esc(name)}" aria-pressed="false"${attrs}>${esc(name === "*" ? "全工程で使う物" : name)}${badge ? `<span class="c">${n}</span>` : ""}</button>`;
};
const FLOW_PATHS = ["M72 64 V160 H120", "M184 188 V284 H232", "M296 312 V408 H344", "M472 408 H536", "M664 408 H712 V312", "M776 284 H824 V188", "M888 160 H936 V64", "M1000 36 H1048"];
const vmap = `<div class="vscroll"><div class="vfit"><div class="vmap">
<svg width="1184" height="464" viewBox="0 0 1184 464" aria-hidden="true">
<defs><marker id="ah" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="#7A8599"></path></marker><marker id="ah2" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="#1D4ED8"></path></marker></defs>
${FLOW_PATHS.map((d, i) => `<path d="${d}" fill="none" stroke="#7A8599" marker-end="url(#ah)"${i === 3 ? ` class="arrow" data-link="製造"` : ""}></path>`).join("\n")}
${[[136, 872, 36, "要件定義"], [248, 760, 160, "基本設計"], [360, 648, 284, "詳細設計"]].map(([x1, x2, y, link]) => `<path d="M${x1} ${y} H${x2}" fill="none" stroke="#7A8599" stroke-dasharray="4 4" data-link="${link}"></path><text x="504" y="${y - 8}" text-anchor="middle" data-link="${link}">確かめる</text>`).join("\n")}
<text x="504" y="428" text-anchor="middle" data-link="製造">確かめる</text>
</svg>
${T.phases.filter((p) => POS[p.name]).map((p) => phaseButton(p.name, ` style="left:${POS[p.name][0]}px;top:${POS[p.name][1]}px"`, true)).join("\n")}
</div></div></div>`;

// ---- ② スキルと規約の一覧(目的から探すページ) ----
// 設計は catalog/設計書/、データは catalog/データ/ が持つ。目的の流れの矢印と「ほかに受け取る」は、
// catalog/データ/スキルの関連.json から作る(catalog/設計書/06-作り方と確かめ方.md)。
const goalsConf = readData("目的.json"), relConf = readData("スキルの関連.json"), outConf = readData("スキルの出力.json"), ruleConf = readData("規約の説明.json"), placeConf = readData("置き場所.json");
const warnings = [];
const KINDS = ["受け渡し", "戻る", "次に使う", "部品として使う"];

// SKILL.md の「### <見出し>」の下の表の 1 列目(表がなければ null)
const firstColumn = (md, head) => {
  const lines = md.split("\n");
  const i = lines.findIndex((l) => l.trim() === "### " + head);
  if (i < 0) return null;
  const rows = [];
  for (const l of lines.slice(i + 1)) { if (/^#{1,3} /.test(l)) break; if (/^\|/.test(l)) rows.push(l); }
  return rows.length > 2 ? rows.slice(2).map((l) => l.split("|")[1].trim()) : null;
};
const skillTables = {};
Object.values(skillInfo).forEach((si) => {
  const md = read(path.join(root, si.loc, "SKILL.md"));
  skillTables[si.name] = { outs: firstColumn(md, "最終出力"), ins: firstColumn(md, "開始時の入力") };
});

// 関連の確かめ
const rels = relConf.relations || [];
rels.forEach((r, i) => {
  const at = `スキルの関連.json の ${i + 1} 件目(${r.from} → ${r.to})`;
  if (!skillInfo[r.from]) errors.push(`${at}: from のスキル ${r.from} が、skill-catalog.json の folders にありません。`);
  if (!skillInfo[r.to]) errors.push(`${at}: to のスキル ${r.to} が、skill-catalog.json の folders にありません。`);
  if (!KINDS.includes(r.kind)) errors.push(`${at}: kind「${r.kind}」が、${KINDS.join("、")} のどれでもありません。`);
  const t = skillTables[r.from];
  if (t && t.outs && r.output !== null && r.kind !== "部品として使う" && !t.outs.includes(r.output)) errors.push(`${at}: output「${r.output}」が、${r.from} の SKILL.md の表「最終出力」の名前にありません。`);
  const u = skillTables[r.to];
  if (u && r.kind === "受け渡し" && (r.input === null || (u.ins && !u.ins.includes(r.input)) || !u.ins)) warnings.push(`表にない入力: ${r.to} が ${r.from} の「${r.output}」を読むが、表「開始時の入力」に項目がない。`);
});
// 種類「戻る」のほかの関連が輪にならないか
{
  const next = {};
  rels.filter((r) => r.kind !== "戻る" && r.from !== r.to).forEach((r) => { (next[r.from] = next[r.from] || new Set()).add(r.to); });
  const state = {};
  const visit = (n, trail) => {
    if (state[n] === 2) return;
    if (state[n] === 1) { errors.push(`スキルの関連.json の、種類「戻る」のほかの関連が輪になっています: ${[...trail.slice(trail.indexOf(n)), n].join(" → ")}`); return; }
    state[n] = 1; (next[n] || []).forEach((m) => visit(m, [...trail, n])); state[n] = 2;
  };
  Object.keys(next).forEach((n) => visit(n, []));
}

// 置き場所: 名前に / を持たない出力は、置き場所.json に、置き場所の型を持つ(聞く、既存を直す、決まった場所、聞かない)
const PLACE_TYPES = ["聞く", "既存を直す", "決まった場所", "聞かない"];
const isLooseOut = (x) => (x[0] === "ファイル" || x[0] === "フォルダ") && !x[1].includes("/");
const placeOf = (skill, name) => {
  const e = ((placeConf.placements || {})[skill] || []).find((p) => p.names.includes(name));
  return e ? { t: e.type, i: e.item || "", d: e.default || "", p: e.path || "" } : null;
};
Object.entries(outConf.outputs).forEach(([skill, outs]) => {
  outs.filter(isLooseOut).forEach((x) => { if (!placeOf(skill, x[1])) errors.push(`置き場所.json に、スキル ${skill} の出力「${x[1]}」の置き場所がありません。`); });
});
Object.entries(placeConf.placements || {}).forEach(([skill, list]) => list.forEach((e) => {
  if (!PLACE_TYPES.includes(e.type)) errors.push(`置き場所.json のスキル ${skill} の型「${e.type}」が、${PLACE_TYPES.join("、")} のどれでもありません。`);
  if ((e.type === "聞く" || e.type === "既存を直す") && !e.item) errors.push(`置き場所.json のスキル ${skill} の型「${e.type}」が、入力の項目 item を持っていません。`);
  if (e.type === "決まった場所" && !e.path) errors.push(`置き場所.json のスキル ${skill} の型「決まった場所」が、path を持っていません。`);
  e.names.forEach((n) => { if (!(outConf.outputs[skill] || []).some((x) => x[1] === n)) errors.push(`置き場所.json のスキル ${skill} の出力「${n}」が、スキルの出力.json にありません。`); });
}));

// 出力と規約の説明のキーが、folders のスキルと規約にあるか
Object.keys(outConf.outputs).filter((n) => !skillInfo[n] && !officialItem(n)).forEach((n) => errors.push(`スキルの出力.json のスキル ${n} が、skill-catalog.json の folders にも、物.json の自作でない物にもありません。`));
{ const ruleNames = new Set(folders.flatMap((f) => f.rules.map((r) => r.name))); Object.keys(ruleConf.rules || {}).filter((n) => !ruleNames.has(n)).forEach((n) => errors.push(`規約の説明.json の規約 ${n} が、skill-catalog.json の folders にありません。`)); }

// 規約の情報
const rulePaths = (file) => {
  const m = splitFront(read(file)).front.match(/^paths:\n((?:[ \t]+-.*(?:\n|$))+)/m);
  return m ? m[1].split("\n").map((l) => l.replace(/^\s*-\s*/, "").replace(/^"|"$/g, "").trim()).filter(Boolean) : [];
};
const goalRuleInfo = {};
folders.forEach((f) => f.rules.forEach((r) => {
  goalRuleInfo[r.name] = { ...r, paths: r.docs.flatMap((p) => rulePaths(path.join(payload, f.dir, ".claude/rules", p))) };
}));

// 出力は、見本のファイル名(4 つ目の値)か、noSample の理由のどちらか 1 つを持つ
const noSample = outConf.noSample || {};
const outName = (skill, name) => `スキルの出力.json の ${skill} の出力「${name}」`;
for (const [skill, outs] of Object.entries(outConf.outputs)) for (const x of outs) {
  const why = noSample[skill]?.[x[1]];
  if (!x[3] && !why) errors.push(`${outName(skill, x[1])}が、見本のファイル名も、見本を置かない理由(noSample)も持っていません。`);
  if (x[3] && why) errors.push(`${outName(skill, x[1])}が、見本のファイル名と、見本を置かない理由(noSample)の両方を持っています。`);
}
for (const [skill, m] of Object.entries(noSample)) for (const name of Object.keys(m)) if (!(outConf.outputs[skill] || []).some((x) => x[1] === name)) errors.push(`スキルの出力.json の noSample の ${skill} の「${name}」が、outputs にありません。`);
// 必ず出すチャットの表示には、同じ名前の見本が要る。数え方は、スキルを直した人に知らせる検査と同じ関数を使う
for (const [skill, info] of Object.entries(skillInfo)) {
  const dir = path.join(root, info.loc);
  const rows = chatRowsWithoutSample(dir);
  if (rows === null) warnings.push(`${skill} は SKILL.md に表「最終出力」がないので、チャットの見本があるかを判定できない`);
  else rows.forEach((n) => errors.push(`${skill} の SKILL.md の表「最終出力」の行「${n}」に、同じ名前の見本がありません。`));
  const used = new Set((outConf.outputs[skill] || []).map((x) => x[3]).filter(Boolean).map((n) => n.normalize("NFC")));
  const rest = fs.existsSync(path.join(dir, "samples")) ? fs.readdirSync(path.join(dir, "samples")).filter((f) => /\.(html|txt)$/.test(f) && !used.has(f.normalize("NFC"))) : [];
  if (rest.length) warnings.push(`${skill} の samples/ の ${rest.join("、")} は、スキルの出力.json のどの出力も指していない`);
}

// 出力の見本。スキルの出力.json の 4 つ目の値があれば、そのスキルの scripts/make-sample.mjs か、scripts/tests/見本/手順.json を読む 共通/scripts/見本を作る.mjs を一時フォルダに流し、
// 同じ名前のファイルを読んで HTML に埋め込む。4 つ目の値は、画面で引くためのキー「<スキル>/<ファイル名>」に替える。
const samples = {};
const findFile = (dir, name) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = path.join(dir, e.name);
    const hit = e.isDirectory() ? findFile(p, name) : e.name === name ? p : null;
    if (hit) return hit;
  }
  return null;
};
Object.entries(outConf.outputs).forEach(([skill, outs]) => {
  const wanted = outs.filter((x) => x[3]);
  if (!wanted.length || !(skillInfo[skill] || officialItem(skill))) return;
  // 公式のプラグインと本体のコマンドはスキルのフォルダがないので、見本は catalog/見本/<先頭の / を除いた名前>/ に置く
  const dir = skillInfo[skill] ? path.join(root, skillInfo[skill].loc) : path.join(root, "catalog/見本", skill.replace(/^\//, ""));
  const own = (x) => path.join(dir, skillInfo[skill] ? "samples" : "", x[3]);
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "catalog-sample-")));
  // samples/ にない見本があるときだけ、見本を作るコマンドを流す
  const r = !skillInfo[skill] || wanted.every((x) => fs.existsSync(own(x))) ? null : spawnSync(process.execPath, [fs.existsSync(path.join(dir, "scripts/tests/見本/手順.json")) ? path.join(dir, "../共通/scripts/見本を作る.mjs") : path.join(dir, "scripts/make-sample.mjs"), tmp], { cwd: dir, encoding: "utf8" });
  if (r && r.status !== 0) errors.push(`${skill} の見本を作るコマンドが失敗しました。\n${r.stderr}`);
  else wanted.forEach((x) => {
    const file = fs.existsSync(own(x)) ? own(x) : findFile(tmp, x[3]);
    if (!file) { errors.push(`スキルの出力.json の ${skill} の見本「${x[3]}」が、samples/ にも見本を作るコマンドの出力にも catalog/見本/ にもありません。`); return; }
    const key = `${skill}/${x[3]}`;
    samples[key] = { html: x[3].endsWith(".html"), text: read(file).split(tmp).join("<見本のフォルダ>") };
    x[3] = key;
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

// 目的ごとの流れ
const uniq = (a) => [...new Set(a)];
// 「準備のファイル(e2e.config.ts)」のように括弧の前が同じ名前が 2 つ以上あるときは、「準備のファイル 2 件」にまとめる
const compact = (names) => {
  const list = uniq(names), head = (s) => { const m = s.match(/^(.+?)\((.+)\)$/); return m ? m[1] : null; };
  const count = {}; list.forEach((s) => { const h = head(s); if (h) count[h] = (count[h] || 0) + 1; });
  const out = []; list.forEach((s) => { const h = head(s); const v = h && count[h] > 1 ? `${h} ${count[h]} 件` : s; if (!out.includes(v)) out.push(v); });
  return out;
};
const shownSkills = new Set(), shownRules = new Set();
// 目的は、カテゴリー target を 1 つ持つ。カテゴリー targets の並びが、目的から探すの紺の列と目的の行の並びの順になる
const targetNames = new Set((goalsConf.targets || []).map((t) => t.name));
(goalsConf.targets || []).forEach((t) => {
  if (t.group !== "開発" && t.group !== "開発の外") errors.push(`目的.json のカテゴリー「${t.name}」の group「${t.group}」が、「開発」と「開発の外」のどちらでもありません。`);
  if (t.group === "開発" && !T.cats.some((c) => c.name === t.name)) errors.push(`目的.json の開発のカテゴリー「${t.name}」が、カテゴリー.json にありません。`);
});
goalsConf.goals.forEach((g) => {
  if (!g.target) errors.push(`目的.json の目的「${g.name}」が、カテゴリー target を持っていません。`);
  else if (!targetNames.has(g.target)) errors.push(`目的.json の目的「${g.name}」のカテゴリー「${g.target}」が、targets にありません。`);
});
// サブカテゴリー(stages): カテゴリーの中の目的を、サブカテゴリーの順(AI 開発の土台を整える、作業のたびに使う、仕組みを育てる)に並べて、小見出しを出す
const stageList = goalsConf.stages || [];
if (!stageList.length) errors.push("目的.json が、サブカテゴリーの一覧 stages を持っていません。");
goalsConf.goals.forEach((g) => {
  if (!g.stage) errors.push(`目的.json の目的「${g.name}」が、サブカテゴリー stage を持っていません。`);
  else if (!stageList.some((s) => s.name === g.stage)) errors.push(`目的.json の目的「${g.name}」のサブカテゴリー「${g.stage}」が、stages にありません。`);
});
const stageRank = (g) => Math.max(0, stageList.findIndex((s) => s.name === g.stage));
const stageLine = (g) => (stageList.find((s) => s.name === g.stage) || {}).line || "";
const allGoals = goalsConf.goals;
// 分類: 目的の facets と、外部ツール.json を、分類.json の語彙で確かめる。出自と入手方法は、流れと配り方から計算する
const vocab = readData("分類.json"), toolConf = readData("外部ツール.json");
const facets = checkFacets({
  vocab, goals: allGoals, targets: goalsConf.targets || [], tools: toolConf.items,
  zipId: (name) => { const p = [...PLUGINS, ...FOLDERS].find((x) => x.goal === name); return p ? p.name : rulesOf(allGoals.find((g) => g.name === name), folders, payload)?.id ?? null; },
  derive: (g) => {
    const srcs = (g.flow || []).map((x) => (typeof x === "string" ? x : x.s)).filter(Boolean).map((n) => officialItem(n)?.src ?? "自作"), rules = rulesOf(g, folders, payload);
    const anthropic = srcs.some((n) => n === "公式" || n === "本体"), zip = [...PLUGINS, ...FOLDERS].some((x) => x.goal === g.name) || rules;
    return {
      origin: [...(srcs.some((n) => n === "自作" || n === "未作成" || n === "配布前") || (g.rules || []).length ? ["self"] : []), ...(anthropic ? ["official"] : []), ...(srcs.includes("外部製") ? ["third-party"] : [])],
      acquisition: [...(zip ? ["zip"] : []), ...(srcs.includes("公式") ? ["plugin"] : []), ...(srcs.includes("本体") ? ["builtin"] : [])],
    };
  },
  previous: publishedGoals(),
});
errors.push(...facets.errors); warnings.push(...facets.warnings);
// 前に公開した一覧の、目的の名前と id。公開した id が変わるのを止めるために読む
function publishedGoals() {
  const f = path.join(payload, "スキルと規約の一覧.html"), m = fs.existsSync(f) && read(f).match(/<script type="application\/json" id="data">(.*?)<\/script>/s);
  return m ? JSON.parse(m[1]).flatMap((d) => d.goals) : [];
}
const subRank = (c) => { const i = vocab.subcategories.findIndex((x) => x.id === c?.subcategory); return i < 0 ? vocab.subcategories.length : i; };
// 外部ツールは、流れも zip もない 1 件として、カテゴリーの中に並べる
const toolGoal = (x) => {
  const { id, name, line, target, ...c } = x;
  return { id, name, line, label: name, ext: true, c, stage: "", stageLine: "", after: [], steps: [], finals: [], rules: [], set: null, plugins: [], ruleGet: null, left: 0, rulesNote: "" };
};
// 部品の表。部品ごとの大きさと版と、セットごとの部品と置く場所を持つ
const zipFile = path.join(payload, "downloads/parts.json");
if (!fs.existsSync(zipFile)) errors.push("payload/downloads/parts.json がありません。");
const zips = fs.existsSync(zipFile) ? JSON.parse(read(zipFile)) : { parts: {}, sets: {} };
Object.keys(zips.parts).filter((n) => !fs.existsSync(path.join(payload, "downloads/parts", n + ".zip"))).forEach((n) => errors.push(`payload/downloads/parts/${n}.zip がありません。`));
const usedSets = new Set();
// download-sets.mjs が zip を決めた目的に、そのセットを付ける
function setOf(goal, flowSkills) {
  const p = [...PLUGINS, ...FOLDERS].find((x) => x.goal === goal);
  if (!p) return null;
  usedSets.add(p.name);
  if (!zips.sets[goal]) { errors.push(`payload/downloads/parts.json に、「${goal}」の部品がありません。`); return null; }
  if (p.dir) {
    const own = folders.find((f) => f.dir === p.dir);
    return { name: p.name, folder: true, n: own.skills.length, rules: own.rules.length, needs: p.needs, open: folderOpen(p.name), ask: p.ask };
  }
  return { name: p.name, n: new Set(flowSkills.filter((s) => skillInfo[s])).size, needs: p.needs, ask: p.ask };
}
// セットに入る規約の名前と、いつも読み込まれるか
function ruleGetOf(g, rules) {
  const x = rulesOf(g, folders, payload);
  return x && { ja: x.ja, always: rules.every((r) => r.when === "常に") };
}
allGoals.filter((g) => !SETS[g.name]).forEach((g) => warnings.push(`セットの名前がない目的: 「${g.name}」が、set-parts.mjs の SETS にありません。目的の名前をそのまま出します。`));
// 自作でない物(本体、公式、外部製)は、payload にスキルのフォルダがないので、物.json の項目を、目的の流れの 1 歩として置ける
const pageDomains = (goalsConf.targets || []).map((t) => ({ name: t.name, line: t.line, group: t.group, goals: [...allGoals.filter((g) => g.target === t.name).sort((a, b) => stageRank(a) - stageRank(b)).map((g) => {
  const items = g.flow.map((x) => typeof x === "string" ? { s: x, only: "", prep: false } : x.human ? { human: x.human, changes: x.changes || [], only: x.only || "", prep: x.prep === true } : { s: x.s, only: x.only || "", prep: x.prep === true, part: x.part === true });
  let n = 0;
  items.forEach((it) => { if (it.s) { it.num = String(++n); if (!skillInfo[it.s] && !officialItem(it.s)) errors.push(`目的.json の目的「${g.name}」のスキル ${it.s} が、skill-catalog.json の folders にも、物.json の自作でない物にもありません。`); } });
  const numOf = (s) => { const it = items.find((x) => x.s === s); return it ? it.num : null; };
  const prevSkill = (i) => { for (let j = i - 1; j >= 0; j--) if (items[j].s) return items[j]; return null; };
  const steps = items.map((it, i) => {
    let get = "", dn = "", getFull = "";
    if (i > 0) {
      const prev = items[i - 1];
      let between = [];
      if (it.human) get = getFull = it.changes.map((c) => c[1]).join("、");
      else {
        const from = prev.s ? prev : prevSkill(i);
        between = from ? rels.filter((r) => r.from === from.s && r.to === it.s) : [];
        const outs = between.filter((r) => r.kind === "受け渡し").map((r) => r.output);
        get = compact(outs).join("、"); getFull = uniq(outs).join("、");
        if (prev.s && !between.length && !it.part && !g.separate && !officialItem(prev.s) && !officialItem(it.s)) warnings.push(`関連のない隣り合い: 目的「${g.name}」の ${prev.s} → ${it.s}`);
      }
      if (!get) dn = it.part ? "前の手順が中で呼ぶ部品" : between.some((r) => r.kind === "次に使う") ? "受け渡しなし(次に使う)" : g.separate ? "受け渡しなし(別々に使う)" : "受け渡しなし";
    }
    if (it.human) return { human: it.human, only: it.only, prep: it.prep, get, getFull, dn, outs: it.changes };
    shownSkills.add(it.s);
    const si = skillInfo[it.s] || (officialItem(it.s) ? { ja: officialItem(it.s).ja, fig: "" } : { ja: it.s, fig: "" });
    if (!outConf.outputs[it.s] && !officialItem(it.s)) errors.push(`スキルの出力.json に、スキル ${it.s} の出力がありません。`);
    const adj = i > 0 ? (items[i - 1].s ? items[i - 1].s : (prevSkill(i) || {}).s) : null;
    const others = rels.filter((r) => r.to === it.s && r.kind === "受け渡し" && r.from !== adj);
    const groups = [];
    others.forEach((r) => {
      const key = r.oneOf ? "oneOf:" + r.oneOf : "from:" + r.from;
      let gr = groups.find((x) => x.key === key);
      if (!gr) { gr = { key, outs: [], froms: [] }; groups.push(gr); }
      gr.outs.push(r.output); gr.froms.push(numOf(r.from) || r.from);
    });
    const other = groups.map((gr) => `${compact(gr.outs).join("/")}(${uniq(gr.froms).join(" か ")} から)`).join("、");
    const otherFull = groups.map((gr) => `${uniq(gr.outs).join("/")}(${uniq(gr.froms).join(" か ")} から)`).join("、");
    return { s: it.s, ja: si.ja, fig: si.fig, only: it.only, prep: it.prep, get, getFull, dn, other, otherFull, outs: (outConf.outputs[it.s] || []).map((o) => { const pl = isLooseOut(o) ? placeOf(it.s, o[1]) : null; return pl ? [o[0], o[1], o[2], o[3] || "", pl] : o; }) };
  });
  const rules = (g.rules || []).map((nm) => {
    const r = goalRuleInfo[nm], extra = (ruleConf.rules || {})[nm];
    if (!r || !extra) { errors.push(`目的.json の目的「${g.name}」の規約 ${nm} が、skill-catalog.json の folders か 規約の説明.json にありません。`); return null; }
    shownRules.add(nm);
    return { name: nm, ja: r.ja, line: extra.line, src: (ruleConf.srcLabels || {})[extra.src] || `${r.folder} の規約`, when: r.paths.length ? (extra.when || "触るファイルが次に当たるとき: " + r.paths.join("、")) : "常に", docs: r.docs.map((p) => `${r.folder}/.claude/rules/${p}`), guides: [...new Set(r.docs.map((p) => `${r.folder}/.claude/rules/${path.dirname(p)}/guide.html`))].filter((p) => fs.existsSync(path.join(payload, p))) };
  }).filter(Boolean);
  // 流れの外のスキルから受け取る関連(受け渡しと部品として使う)は、そのスキルを流れに持つ目的(つながる目的)を after に挙げる
  const flowSkills = items.filter((x) => x.s).map((x) => x.s);
  const after = g.after || [];
  after.forEach((n) => { if (!allGoals.some((x) => x.name === n)) errors.push(`目的.json の目的「${g.name}」の after の目的「${n}」がありません。`); });
  const covered = new Set(allGoals.filter((x) => after.includes(x.name)).flatMap((x) => x.flow.map((y) => typeof y === "string" ? y : y.s).filter(Boolean)));
  rels.filter((r) => flowSkills.includes(r.to) && !flowSkills.includes(r.from) && (r.kind === "受け渡し" || r.kind === "部品として使う") && !covered.has(r.from))
    .forEach((r) => errors.push(`目的「${g.name}」の ${r.to} は、流れの外の ${r.from} から「${r.output}」を受け取るが、${r.from} を流れに入れるか、${r.from} を持つ目的を after に挙げていません。`));
  // 最終的なアウトプット: finals があれば、その名前を書いた順に出し、なければ、流れの最後のスキルの出力を出す
  const skillOuts = steps.flatMap((s) => s.s ? s.outs : []);
  (g.finals || []).filter((n) => !skillOuts.some((o) => o[1] === n)).forEach((n) => errors.push(`目的.json の ${g.name} の finals の「${n}」は、流れのスキルの出力にありません。`));
  const lastStep = [...steps].reverse().find((s) => s.s);
  const finals = g.finals ? g.finals.map((n) => skillOuts.find((o) => o[1] === n)).filter(Boolean) : lastStep ? lastStep.outs : [];
  return { id: g.id, c: facets.sets.get(g.name) || {}, name: g.name, line: g.line, stage: g.stage || "", stageLine: stageLine(g), after, steps, finals, rules, label: labelOf(g.name), set: setOf(g.name, flowSkills), plugins: pluginsOf(g, T.items), ruleGet: ruleGetOf(g, rules), left: [...PLUGINS, ...FOLDERS].some((p) => p.goal === g.name) ? 0 : flowSkills.filter((s) => skillInfo[s]).length, rulesNote: "このセットを使うときに守る規約です。" };
}), ...facets.tools.filter((x) => x.target === t.name).map(toolGoal)].sort((a, b) => subRank(a.c) - subRank(b.c)) })).filter((d) => d.goals.length);
folders.filter((f) => !goalsConf.excludeFolders.includes(f.dir)).forEach((f) => {
  f.skills.filter((s) => !shownSkills.has(s.name)).forEach((s) => errors.push(`スキル ${s.name}(${f.dir})が、目的.json のどの目的にもありません。`));
  f.rules.filter((r) => !shownRules.has(r.name)).forEach((r) => errors.push(`規約 ${r.name}(${f.dir})が、目的.json のどの目的の規約にもありません。`));
});
// 目的の絵: catalog/データ/目的の絵.json の場面の定義を、goal-scene.mjs で SVG にする。定義がない目的は、絵を持たない。
// 絵は <symbol> に 1 回だけ置き、行、詳細、大きく開いた絵の 3 か所が <use> で指す
const sceneConf = inputs.data["目的の絵.json"] ? readData("目的の絵.json").scenes || {} : {};
Object.keys(sceneConf).filter((n) => !allGoals.some((g) => g.name === n)).forEach((n) => errors.push(`目的の絵.json の「${n}」という目的が、目的.json にありません。`));
// 目的の動画: scripts/goal-videos.json にある目的は、モーダルの絵の枠に、絵の代わりに動画の静止画を出す
const videoConf = inputs.videos;
Object.entries(videoConf).forEach(([n, v]) => {
  if (!allGoals.some((g) => g.name === n) && !facets.tools.some((x) => x.name === n)) errors.push(`goal-videos.json の「${n}」という目的が、目的.json にも外部ツール.json にもありません。`);
  [v.video, v.poster].filter((f) => !fs.existsSync(path.join(payload, f))).forEach((f) => errors.push(`goal-videos.json の「${n}」のファイル ${f} が、payload にありません。`));
});
const symbols = [];
pageDomains.flatMap((d) => d.goals).forEach((g) => {
  g.pic = "";
  if (videoConf[g.name]) g.video = videoConf[g.name];
  const def = sceneConf[g.name];
  if (!def) return;
  const bad = checkScene(g.name, def);
  if (!bad.length) bad.push(...checkOutputs(g.name, def, g.steps.flatMap((s) => s.outs.map((o) => o[1])), g.finals.map((x) => x[1])));
  if (bad.length) { errors.push(...bad); return; }
  g.pic = "sc-" + (symbols.length + 1);
  symbols.push(`<symbol id="${g.pic}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><g font-family="${FONT}">${sceneBody(g.name, def, g.steps.filter((s) => !s.human).length)}</g></symbol>`);
});
PLUGINS.filter((p) => !usedSets.has(p.name)).forEach((p) => warnings.push(`目的のないセット: ${p.name} の「${p.goal}」という目的がない。一覧に、入れる欄が出ない`));
// 画面が使わない、語彙の書き方の説明は埋めない
const vocabPage = JSON.parse(JSON.stringify(vocab, (k, v) => (["note", "near", "states"].includes(k) ? undefined : v)));
return {
  SCENE_SYMBOLS: symbols.join("\n"),
  VMAP: vmap,
  ALL_PHASE_BUTTON: phaseButton("*", "", true),
  BAND_PHASE_BUTTONS: T.phases.map((p) => phaseButton(p.name, "", true)).join(`<span class="bsep" aria-hidden="true">›</span>`),
  pageDomains, work, vocab: vocabPage, zips, samples, errors, warnings,
};
}
