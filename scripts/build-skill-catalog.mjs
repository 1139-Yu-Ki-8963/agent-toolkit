#!/usr/bin/env node
// payload/ の SKILL.md と規約の md と scripts/skill-catalog.json と catalog/データ/ から、次の 1 つの HTML を作る。
//   payload/スキルと規約の一覧.html: 「目的から探す」は、目的ごとに、使うスキルの流れと出力と守る規約を並べる。
//     「工程から探す」は、Web 開発の工程ごとに、使う規約とスキルを観点ごとの行に並べる(設計とデータは catalog/)
// 使い方: node scripts/build-skill-catalog.mjs [--check]
//   --check: 書かずに、次のどれかに当たれば終了コード 1 で止まる
//     1. HTML が、今の payload と skill-catalog.json と catalog/ から作ったものと違う
//     2. 配布フォルダの SKILL.md を持つスキルと、skill-catalog.json の folders の skills が 1 対 1 で合わない
//     3. 配布フォルダの規約の md(雛形と完成例を除く)と、folders の rules の docs が 1 対 1 で合わない。または、規則を 1 つも取り出せない規約がある
//     4. 物の表を catalog/schema.sql の表に読み込めない(id の重なり、値を決める表にない値)。または、出どころが「自作」の物が payload にない
//     5. 物が全工程にもどの工程にもない。観点が空。工程に置いた物が cat を持たない
//     6. catalog/設計書/06-作り方と確かめ方.md の「--check が止める条件」に当たる(目的と関連と出力と規約の説明の食い違い、関連の輪、目的の絵の定義の誤り)
//     7. 同じスキルの名前が、物の表(catalog/データ/物.json の ja)と目的の流れ(skill-catalog.json の folders の ja)で違う
//   folders にない配布フォルダが payload に増えても、検知しない。
// 環境変数 SAMPLE_VIEWER_DIR: 見本の表示の部品 sample-viewer.js と sample-viewer.css を読むフォルダ。
//   ないときは、payload/skill-factory/.claude/skills/generating-skill-guide/assets/(公開の写し)から読む。
//   公開の写しが届く前に、正本の assets/ で確かめるときに使う。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { checkScene, checkOutputs, sceneBody, FONT, WIDTH, HEIGHT } from "./goal-scene.mjs";
import { checkSkillNames } from "./check-skill-names.mjs";
import { FOLDERS, KIT, PLUGINS, folderOpen } from "./download-sets.mjs";
import { SETS, labelOf, pluginsOf, rulesOf } from "./set-parts.mjs";
import { checkFacets } from "./catalog-facets.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const payload = path.join(root, "payload");
const conf = JSON.parse(fs.readFileSync(path.join(root, "scripts/skill-catalog.json"), "utf8"));
const OUT_LIST = "スキルと規約の一覧.html";
// 各スキルの説明の図。スキルのフォルダに guide.html があればそれを指し、なければ、新しい形に移す前のスキルが references/ に持つ図を指す。
const GUIDE = "guide.html";
const MINDMAP = "references/スキルの構成.html";
const errors = [];
// 見本の表示の部品。一覧の <style> と <script> に、別の要素として文字列をつないで置く
const VIEWER_DIR = process.env.SAMPLE_VIEWER_DIR || path.join(payload, "skill-factory/.claude/skills/generating-skill-guide/assets");
const viewerPart = (n) => {
  const f = path.join(VIEWER_DIR, n);
  if (!fs.existsSync(f)) { errors.push(`見本の表示の部品 ${f} がありません。環境変数 SAMPLE_VIEWER_DIR に、部品のフォルダを渡してください。`); return ""; }
  return fs.readFileSync(f, "utf8");
};
const VIEWER_JS = viewerPart("sample-viewer.js");
const VIEWER_CSS = viewerPart("sample-viewer.css");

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

// ---- ① 工程から探す、のデータ ----
// データは catalog/データ/ の物の表と、値を決める表(種類、出どころ、工程、カテゴリー、観点)が持つ。
// 表の形は catalog/schema.sql。作るたびにメモリの上の SQLite へ読み込み、id の重なりと、値を決める表にない値を止める。
// 環境変数 CATALOG_DATA_DIR を渡すと、データのフォルダをそこに替える(テストで使う)。
const DATA = process.env.CATALOG_DATA_DIR || path.join(root, "catalog/データ");
const readData = (n) => JSON.parse(read(path.join(DATA, n)));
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
const { chatRowsWithoutSample } = await import(new URL("../payload/skill-factory/.claude/skills/generating-skill-guide/scripts/generate-guide.mjs", import.meta.url));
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
  const f = path.join(payload, OUT_LIST), m = fs.existsSync(f) && read(f).match(/<script type="application\/json" id="data">(.*?)<\/script>/s);
  return m ? JSON.parse(m[1]).flatMap((d) => d.goals) : [];
}
const subRank = (c) => { const i = vocab.subcategories.findIndex((x) => x.id === c?.subcategory); return i < 0 ? vocab.subcategories.length : i; };
// 外部ツールは、流れも zip もない 1 件として、カテゴリーの中に並べる
const toolGoal = (x) => {
  const { id, name, line, target, ...c } = x;
  return { id, name, line, label: name, ext: true, c, stage: "", stageLine: "", after: [], steps: [], finals: [], rules: [], set: null, plugins: [], ruleGet: null, left: 0, rulesNote: "" };
};
// スキルのセットの zip。書くときは、一覧と一緒に作り直して、スキルを直したあとの公開で zip が古いまま残らないようにする
if (!process.argv.includes("--check")) {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL("./build-downloads.mjs", import.meta.url))], { encoding: "utf8" });
  if (r.status !== 0) errors.push(`スキルのセットの zip を作り直せません。\n${r.stderr || r.error}`);
}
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
const sceneConf = fs.existsSync(path.join(DATA, "目的の絵.json")) ? readData("目的の絵.json").scenes || {} : {};
Object.keys(sceneConf).filter((n) => !allGoals.some((g) => g.name === n)).forEach((n) => errors.push(`目的の絵.json の「${n}」という目的が、目的.json にありません。`));
// 目的の動画: scripts/goal-videos.json にある目的は、モーダルの絵の枠に、絵の代わりに動画の静止画を出す
const videoConf = JSON.parse(fs.readFileSync(process.env.GOAL_VIDEOS_FILE || new URL("./goal-videos.json", import.meta.url), "utf8")).videos;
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
const nGoals = pageDomains.reduce((a, d) => a + d.goals.filter((g) => !g.ext).length, 0);
// 画面が使わない、語彙の書き方の説明は埋めない
const vocabPage = JSON.parse(JSON.stringify(vocab, (k, v) => (["note", "near", "states"].includes(k) ? undefined : v)));
const embed = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

const htmlList = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>スキルと規約の一覧</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&family=JetBrains+Mono&display=swap" rel="stylesheet">
<style>
:root{--bg:#F3F4F6;--sf:#FFFFFF;--ink:#1F2937;--sub:#4B5563;--mid:#374151;--line:#D1D5DB;--edge:#6B7280;--tag:#E5E7EB;--ac:#1D4ED8}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:"Noto Sans JP",sans-serif}
.mono{font-family:"JetBrains Mono",monospace}
a{color:var(--ac)}
[hidden]{display:none!important}
:root{--builtin-bg:#FCE7D2;--builtin-fg:#7A3410;--official-bg:#DCE6F4;--official-fg:#163A69;--external-bg:#DDF0E6;--external-fg:#1B5A3C;--planned-bg:#F1E4F7;--planned-fg:#5B2A72}
.kt,.mk{display:inline-block;font-size:11px;font-weight:700;line-height:18px;padding:0 6px;border:1px solid transparent;border-radius:4px;white-space:nowrap}
.kind-rule{background:#1B2A41;color:#FFFFFF}
.kind-skill{border-color:#1B2A41;color:#1B2A41}
.mark-builtin{background:var(--builtin-bg);color:var(--builtin-fg)}
.mark-official{background:var(--official-bg);color:var(--official-fg)}
.mark-external{background:var(--external-bg);color:var(--external-fg)}
.mark-adopted{background:#1B2A41;color:#FFFFFF}
.mark-planned{background:var(--planned-bg);color:var(--planned-fg)}
.entry{display:flex;flex-wrap:wrap;gap:8px}
.sw{min-height:44px;padding:0 20px;font:inherit;font-size:15px;font-weight:700;color:var(--ink);background:#FFFFFF;border:1px solid var(--edge);border-radius:10px;cursor:pointer}
.sw[aria-pressed="true"]{background:#1F2937;border-color:#1F2937;color:#FFFFFF}
.pmsg{margin:0;font-size:14px;line-height:1.7;color:var(--mid)}
#phase-view{display:block}
.pmain{display:flex;flex-direction:column;align-items:center;gap:16px;padding:24px 0}
.pmain.folded{padding:4px 0}
#phase-body{width:100%;max-width:1216px}
.mapbox{position:relative;min-width:0;width:100%;max-width:1216px;background:var(--sf);border:1px solid var(--line);border-radius:10px;padding:20px 16px}
.maphd{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 16px;margin-bottom:10px}
.maphd b{font-size:17px}
.maphd span{font-size:13px;color:var(--sub)}
#fold{position:absolute;top:10px;right:16px;z-index:1;min-height:32px;font-size:13px;font-weight:700}
#fold:not([hidden])~.maphd{padding-right:120px}
.vscroll{overflow-x:auto;padding:12px;margin:-12px}
.vfit{--s:0.88;--fs:14;--bd:22;--bo:10;--bf:13;position:relative;width:calc(1168px*var(--s));height:calc(448px*var(--s));margin-left:max(0px,calc(50% - 496px*var(--s)))}
.vmap{position:absolute;left:calc(-8px*var(--s));top:calc(-8px*var(--s));width:1184px;height:464px;transform:scale(var(--s));transform-origin:0 0}
.vmap svg{position:absolute;left:0;top:0}
.vmap svg>path{stroke-width:calc(1.5px/var(--s))}
.vmap svg text{font-size:calc((var(--fs) - 1)*1px/var(--s));fill:var(--sub)}
.pb{width:128px;height:56px;padding:0;font:inherit;font-size:15px;font-weight:700;white-space:nowrap;color:var(--ink);background:#FFFFFF;border:1.5px solid #4A5466;border-radius:10px;cursor:pointer}
.pb[aria-pressed="true"]{background:#1B2A41;border-color:#1B2A41;color:#FFFFFF}
.vmap .pb{position:absolute;display:flex;align-items:center;justify-content:center;font-size:calc(var(--fs)*1px/var(--s));border-width:calc(1.5px/var(--s));border-radius:calc(8px/var(--s))}
.vmap .pb.pair{border-color:var(--ac);border-width:calc(2px/var(--s))}
.pb .c{position:absolute;top:calc(var(--bo,8)*-1px/var(--s,1));right:calc(var(--bo,8)*-1px/var(--s,1));display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:calc(var(--bd,18)*1px/var(--s,1));height:calc(var(--bd,18)*1px/var(--s,1));padding:0 calc(5px/var(--s,1));font-size:calc(var(--bf,11)*1px/var(--s,1));font-weight:700;line-height:1;color:var(--ink);background:#E8EDF5;border:calc(1px/var(--s,1)) solid #BCC6D6;border-radius:calc(var(--bd,18)*.5px/var(--s,1))}
.pb.zero:where(:not([aria-pressed="true"])){color:var(--sub);background:var(--bg);border:1.5px dashed #9BA6BB}
.vmap .pb.zero{border-width:calc(1.5px/var(--s))}
.pb.zero .c{background:transparent}
.pb[aria-pressed="true"] .c{color:#FFFFFF;background:var(--ac);border-color:var(--ac)}
.allrow{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid #E5E7EB;font-size:13px;color:var(--sub)}
.pmain.start .allrow{justify-content:center}
.allrow .pb{display:inline-flex;align-items:center;gap:6px;width:auto;height:44px;padding:0 16px;font-size:14px;border-radius:8px}
.allrow .pb .c{position:static}
.peek{margin:12px auto 0;width:660px;max-width:100%;height:112px;overflow:hidden;padding:8px 16px;font-size:13px;line-height:1.6;color:var(--ink);background:#F3F4F6;border-radius:8px}
.peek p{margin:0}
.peek .pk-t{font-size:14px;font-weight:700}
.peek .pk-n{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.peek .pk-p{color:var(--sub)}
@media (hover:none){.peek{display:none}}
.vmap .pb,.allrow .pb{transition:background-color .12s,border-color .12s,box-shadow .12s}
@media (prefers-reduced-motion:reduce){.vmap .pb,.allrow .pb{transition:none}}
.vmap .pb.hov,.allrow .pb.hov{box-shadow:0 6px 16px rgba(29,78,216,.28)}
.vmap .pb.hov:not([aria-pressed="true"]),.allrow .pb.hov:not([aria-pressed="true"]){background:#DCE6FA;border-color:#1D4ED8}
.vmap .pb.hpair{box-shadow:0 0 0 calc(1.5px/var(--s)) #1D4ED8}
.vmap .pb.hpair:not([aria-pressed="true"]){background:#EEF3FD;border-color:#1D4ED8}
.vmap svg>path.on{stroke:#1D4ED8;stroke-width:calc(3px/var(--s))}
.vmap svg>path.arrow.on{marker-end:url(#ah2)}
.vmap svg text.on{fill:#1D4ED8;font-weight:700}
.pb.hit-some .c,.pb[aria-pressed="true"].hit-some .c{color:#FFFFFF;background:#1D4ED8;border-color:#1D4ED8}
.pb.miss{opacity:.42}
.hitline{width:100%;max-width:1216px;margin:12px auto -12px;padding:10px 20px;font-size:14px;line-height:1.7;background:#E9EDF4;border-radius:8px}
.band{width:100%;max-width:1216px;display:flex;flex-direction:column;gap:8px;padding:10px 16px;background:var(--sf);border:1px solid var(--line);border-radius:10px}
.bsteps{display:flex;flex-wrap:wrap;align-items:center;gap:6px 5px}
.bsep{color:var(--sub)}
.band .pb{display:inline-flex;align-items:center;gap:6px;width:auto;height:44px;padding:0 9px;font-size:13px;border-radius:8px}
.band .pb .c{position:static}
.band .pb.pair{border-color:#1D4ED8;border-width:2px}
.brow{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px}
.rp{width:100%;max-width:1216px;padding:20px 24px;background:var(--sf);border:1px solid var(--line);border-radius:10px;display:flex;flex-direction:column;gap:12px}
.rp-h h2{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;font-size:22px;font-weight:700}
.rp-h h2 span{font-size:14px;font-weight:400;color:var(--sub)}
.rp-h p{margin:6px 0 0;font-size:15px;color:var(--mid)}
.rp-h p button{padding:0;font:inherit;font-weight:700;color:var(--ac);background:none;border:0;text-decoration:underline;cursor:pointer}
.rp-h .rp-key{display:flex;flex-wrap:wrap;align-items:center;gap:6px 20px;margin-top:10px;font-size:13px;color:var(--sub)}
.rp-key>span{display:inline-flex;align-items:center;gap:6px}
.rp-g{display:flex;flex-direction:column;gap:10px}
.rp-n{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;margin:6px 0 0;padding-left:12px;border-left:4px solid #1B2A41}
.rp-n b{font-size:15px}
.rp-n span{font-size:13px;color:var(--sub)}
.rp-i{display:flex;align-items:center;gap:20px;width:100%;padding:16px 20px;font:inherit;text-align:left;color:var(--ink);background:#E9EDF4;border:0;border-radius:16px;cursor:pointer}
.rp-i:hover{background:#DFE5EF}
.rp-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.rp-l1{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}
.rp-nm{font-size:17px;font-weight:700;line-height:1.6;overflow-wrap:anywhere}
.rp-cat{flex:none;padding:0 6px;font-size:11px;line-height:18px;color:var(--sub);white-space:nowrap;border:1px solid #9BA6BB;border-radius:4px}
.rp-d{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;line-height:1.7;color:var(--mid);overflow-wrap:anywhere}
.rp-u{display:flex;flex-wrap:wrap;gap:2px 14px;font-size:13px;line-height:1.6;color:var(--sub)}
.rp-u b{color:#1D4ED8}
.rp-pic{flex:none;width:140px;height:80px;overflow:hidden;background:#FFFFFF;border-radius:8px}
.rp-pic svg{display:block;width:100%;height:100%}
.rp-e{margin:0;padding:12px 0;font-size:14px;line-height:1.7;color:var(--sub)}
.rp-f{margin:4px 0 0;padding-top:12px;font-size:14px;line-height:1.7;color:var(--sub);border-top:1px solid #E5E7EB}
.ph-sel{display:none}
.from-band{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px;margin:8px 32px 0;padding:14px 20px;font-size:14px;line-height:1.7;background:#DCE6FA;border-radius:12px}
.from-band p{margin:0}
.from-band button{min-height:44px;padding:0 20px;font:inherit;font-weight:700;color:#FFFFFF;background:#1D4ED8;border:0;border-radius:10px;cursor:pointer}
.gp-rel li.from{font-weight:700;background:#DCE6FA;border-radius:6px}
.solo .alone{margin:0;padding:16px 20px;font-size:14px;line-height:1.7;border:2px dashed #9CA3AF;border-radius:12px}
.solo .tags{display:flex;gap:6px}
@media (min-width:1264px){.pmain,.hitline{margin-left:-24px;margin-right:-24px}.hitline{width:auto;max-width:none}.vscroll{overflow:visible}}
.wrap{display:block}
header{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px 20px}
@media (max-width:860px){header{grid-template-columns:minmax(0,1fr)}}
h1{margin:0;font-size:22px;line-height:1.3}
.lead{grid-column:1/-1;grid-row:2;margin:0;font-size:13px;line-height:1.6;color:var(--sub)}
.search{display:flex;align-items:center;gap:8px;max-width:520px}
.search label{font-size:13px;font-weight:700}
#q{flex:1;min-width:0;height:44px;padding:0 16px;font:inherit;font-size:15px;color:var(--ink);background:var(--sf);border:1px solid #9CA3AF;border-radius:10px}
#q::placeholder{color:var(--edge);opacity:1}
#status{grid-column:1/-1;margin:0;font-size:14px;font-weight:700}
h2{margin:0;font-size:20px;line-height:1.4}
.side{background:#1B2A41;color:#FFFFFF;padding:8px 24px}
.side h1{font-size:20px;line-height:1.5;white-space:nowrap;color:#FFFFFF}
.main{max-width:1200px;margin:0 auto;padding:12px 16px 40px;display:flex;flex-direction:column;gap:12px}
.lg-rail{display:none}
.wrap.gm{display:grid;grid-template-columns:264px minmax(0,1fr);min-height:100vh;background:#FFFFFF}
.wrap.gm .side{position:sticky;top:0;height:100vh;overflow:auto;padding:32px 20px}
.wrap.gm .side h1{margin:0 0 28px;padding:0 14px}
.wrap.gm .main{width:100%;max-width:1016px;margin:0;padding:40px 56px 64px;gap:28px}
.wrap.gm header{grid-template-columns:auto minmax(0,1fr);gap:20px}
.wrap.gm .entry{flex-wrap:nowrap;gap:4px;padding:4px;background:#E9EDF4;border-radius:14px}
.wrap.gm .sw{min-height:46px;padding:0 22px;background:none;border:0;border-radius:10px;color:var(--mid)}
.wrap.gm .sw[aria-pressed="true"]{background:#1B2A41;color:#FFFFFF}
.wrap.gm .search{max-width:none;gap:12px;padding:0 0 0 20px;background:#E9EDF4;border-radius:14px}
.wrap.gm .search label{font-size:14px}
.search svg{display:none;flex:none;color:var(--sub)}
.wrap.gm .search svg{display:block}
.wrap.gm #q{height:54px;padding:0 20px 0 0;background:transparent;border:0;border-radius:14px}
.wrap.gm #q::placeholder{color:var(--sub)}
.wrap.gm .lead{font-size:15px;line-height:2}
.wrap.gm .lg-rail{display:flex;flex-direction:column;gap:6px}
.lg-rg{margin:24px 0 4px;padding:0 14px;font-size:13px;font-weight:700;color:#B8C4D8}
.lg-ri{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:48px;padding:0 14px;font:inherit;font-size:15px;font-weight:500;text-align:left;color:#FFFFFF;background:none;border:0;border-radius:12px;cursor:pointer}
.lg-ri span{font-size:13px;color:#C9D3E3}
.lg-ri:hover{background:#2A3B57}
.lg-ri:focus-visible,.lg-sel select:focus-visible{outline:2px solid #FFFFFF;outline-offset:2px}
.lg-ri.zero{opacity:.6}
.lg-ri.on{background:#FFFFFF;color:#1B2A41;font-weight:700;opacity:1}
.lg-ri.on span{color:#1B2A41}
.lg-ri.zero span{color:#FFFFFF}
.lg-sel{display:none}
.lg-ri.lg-sub{min-height:44px;padding-left:30px;font-size:14px}
.lg-meta{font-size:13px;line-height:1.7;color:var(--mid);overflow-wrap:anywhere}
.lg-why{font-size:13px;font-weight:700;line-height:1.6;color:var(--ac)}
.lg-uh{padding-top:20px;border-top:1px solid var(--line)}
.mark-wait{background:#FFFFFF;color:#9A3412;border-color:currentColor}
.fl{display:flex;flex-direction:column;gap:12px}
.fl-row,.fl-chips{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.fl-b,.fl-chip,.fl-clear{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 14px;font:inherit;font-size:14px;color:var(--ink);background:#E9EDF4;border:1px solid transparent;border-radius:10px;cursor:pointer}
.fl-b:hover,.fl-chip:hover{background:#DFE5EF}
.fl-b.on{font-weight:700;color:var(--ac);border-color:var(--ac)}
.fl-b[aria-expanded="true"]{background:#1B2A41;color:#FFFFFF;border-color:#1B2A41}
.fl-chip{font-size:13px;background:#DCE6FA}
.fl-clear{color:var(--ac);background:none;text-decoration:underline}
.fl-panel{padding:16px 20px;background:#F3F4F6;border-radius:14px}
.fl-body{display:flex;flex-direction:column;gap:16px;max-height:60vh;overflow:auto}
.fl-set{min-width:0;margin:0;padding:0;border:0}
.fl-set legend{padding:0;font-size:14px;font-weight:700}
.fl-g{margin:8px 0 0;font-size:13px;color:var(--sub)}
.fl-opts{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:0 16px}
.fl-o{display:flex;align-items:center;gap:8px;min-height:44px;font-size:14px;line-height:1.4;cursor:pointer}
.fl-o.zero{color:var(--sub)}
.fl-o input{flex:none;width:20px;height:20px;margin:0;accent-color:var(--ac);cursor:pointer}
.fl-c{font-size:13px;color:var(--sub);white-space:nowrap}
.fl-bad,.fl-rel,.fl-none p{margin:0;font-size:14px;line-height:1.7;color:var(--mid)}
.fl-rel{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.fl-none ul{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0;padding:0;list-style:none}
.fl-scrim{position:fixed;inset:0;z-index:44;background:rgba(17,24,39,.6)}
.fl-panel.sheet{position:fixed;left:0;right:0;bottom:0;z-index:45;display:flex;flex-direction:column;gap:12px;max-height:85dvh;padding:16px;background:#FFFFFF;border-radius:16px 16px 0 0}
.sheet .fl-body{flex:1;min-height:0;max-height:none}
.cls{margin:0 32px 28px}
.cls h3{margin:0 0 8px;font-size:18px;line-height:1.6}
.cls dl{display:grid;grid-template-columns:148px minmax(0,1fr);gap:8px 16px;margin:0;font-size:14px;line-height:1.7}
.cls dt{font-weight:700;color:var(--sub)}
.cls dd{margin:0;overflow-wrap:anywhere}
.cls small{display:block;font-size:13px;color:var(--sub)}
.tool-note{display:flex;flex-direction:column;gap:8px;margin:16px 32px 24px;padding:16px 20px;font-size:15px;line-height:1.7;background:#E9EDF4;border-radius:14px}
.tool-note p{margin:0}
@media (max-width:560px){.cls{margin:0 16px 24px}.cls dl{grid-template-columns:minmax(0,1fr);gap:0}.cls dd{margin-bottom:10px}.tool-note{margin:12px 16px 20px}}
.lg-main{display:flex;flex-direction:column;gap:36px}
.lg-st{margin:0 0 -12px;font-size:14px;line-height:1.8;color:var(--sub)}
.lg-grp{display:flex;flex-direction:column;gap:12px}
.lg-ch{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;margin:0 0 6px;font-size:22px;line-height:1.5}
.lg-ch span{font-size:14px;font-weight:400;color:var(--sub)}
.lg-st{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;margin:18px 0 8px;padding-left:12px;border-left:4px solid #1B2A41;font-size:15px;line-height:1.6;color:var(--ink)}
.lg-st span{font-size:13px;font-weight:400;color:var(--sub)}
.prep-t{display:inline-block;margin-left:6px;padding:1px 8px;font-size:12px;font-weight:700;line-height:1.6;color:#7A3410;background:#FCE7D2;border-radius:999px;vertical-align:middle}
.lg-step.prep{background:#F4F6FA;border-style:dashed}
.step.prep{border-style:dashed}
.lg-grp>.lg-st:first-of-type{margin-top:8px}
.lg-item{background:#E9EDF4;border-radius:18px}
.lg-row{display:flex;align-items:center;justify-content:space-between;gap:20px;width:100%;box-sizing:border-box;padding:24px 28px;font:inherit;text-align:left;color:var(--ink);background:none;border:0;border-radius:18px;cursor:pointer;user-select:text;-webkit-user-select:text}
.rp-i,.rp-i *,button[data-out],button[data-out] *,.pvi,.pvi *{user-select:text;-webkit-user-select:text}
.lg-row:hover{background:#DFE5EF}
.lg-tx{display:flex;flex:1;flex-direction:column;align-items:flex-start;gap:8px;min-width:0;padding:0;font:inherit;text-align:left;color:inherit;background:none;border:0;cursor:pointer;user-select:text;-webkit-user-select:text}
.lg-nm{font-size:18px;font-weight:700;line-height:1.6;overflow-wrap:anywhere}
.lg-ln{font-size:15px;line-height:1.95;color:var(--sub)}
.lg-tags{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.lg-tags .mk{font-size:12px;border-color:currentColor}
.lg-set{font-size:13px;font-weight:700;line-height:1.5;color:var(--mid)}
.lg-n{padding:4px 12px;font-size:13px;line-height:1.5;color:var(--mid);white-space:nowrap;background:#D3DAE6;border-radius:999px}
.lg-th,.gp-big{display:flex;flex:none;flex-direction:column;align-items:center;gap:6px;width:280px;padding:0;font:inherit;background:none;border:0;cursor:zoom-in}
.pf{display:block;width:100%;height:160px;overflow:hidden;background:#FFFFFF;border:1px solid var(--line);border-radius:10px}
.pf svg{display:block;width:100%;height:100%}
.pf.vd{position:relative}.pf.vd img{display:block;width:100%;height:100%;object-fit:cover}.pf.vd .play{position:absolute;left:50%;bottom:6px;width:40px;height:40px;margin-left:-20px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#1B2A41}.pf.vd .play svg{width:18px;height:18px}
#big-body{width:100%}.gp-box:has(video){width:min(960px,100%,calc((100dvh - 120px)*16/9))}.gp-box video{display:block;width:100%;aspect-ratio:16/9;background:#111827}
.zl{display:flex;align-items:center;gap:4px;font-size:12px;font-weight:700;line-height:1.6;color:#1D4ED8}
.lg-row mark{background:#FDE68A;color:inherit;border-radius:2px}
.gp-head{display:flex;flex-direction:column;gap:16px;padding:16px 32px 0}
.gp-top{display:grid;grid-template-columns:280px minmax(0,1fr);gap:24px;align-items:start}
.gp-top.nopic{grid-template-columns:minmax(0,1fr)}
.gp-rel{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,3fr);gap:24px;align-items:start;min-width:0}
.gp-rel h3{margin:0 0 6px;font-size:14px;color:var(--ac)}
.gp-rel h3 small{margin-left:8px;font-size:12px;font-weight:400;color:var(--sub)}
.gp-rel ul{margin:0;padding:0;list-style:none;font-size:15px;line-height:1.6;overflow-wrap:anywhere}
.gp-rel li{display:flex;align-items:center;gap:10px;min-width:0;min-height:40px}
.gp-rel ul.sk li+li{border-top:1px solid #E5E7EB}
.gp-rel .rno{flex:none;width:24px;height:24px;display:flex;align-items:center;justify-content:center;border-radius:12px;background:#1F2937;color:#FFFFFF;font-size:12px;font-weight:700}
.gp-rel .rnm{flex:1;min-width:0;display:flex;flex-direction:column;padding:6px 0;line-height:1.5}
.gp-rel .rid{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:var(--sub);overflow-wrap:anywhere}
.gp-ov{position:fixed;inset:0;z-index:70;display:flex;overflow:auto;padding:16px}
.gp-ov[hidden]{display:none}
.gp-ov .scrim{position:fixed;background:rgba(17,24,39,.85)}
.gp-box{position:relative;display:flex;flex-direction:column;align-items:flex-end;gap:8px;width:min(1120px,100%);margin:auto}
#big-body{width:100%;overflow-x:auto}
.gp-box svg{display:block;width:100%;min-width:980px;height:auto;aspect-ratio:1120/640;background:#FFFFFF}
.gp-hint{align-self:flex-start;margin:0;font-size:13px;color:#FFFFFF}
.gp-hint[hidden]{display:none}
@media (max-width:860px){.gp-rel{grid-template-columns:minmax(0,1fr);gap:16px}}
@media (max-width:640px){.gp-top{grid-template-columns:minmax(0,1fr)}.gp-big{max-width:100%}.pf{height:auto;aspect-ratio:7/4}}
@media (max-width:1100px){.wrap.gm{grid-template-columns:220px minmax(0,1fr)}.wrap.gm .main{padding:32px 28px 56px}}
@media (max-width:860px){.wrap.gm{display:block}.wrap.gm .side{position:static;height:auto;padding:14px 16px}.wrap.gm .side h1{margin:0 0 12px;padding:0}.wrap.gm .main{padding:20px 16px 40px;gap:20px}.wrap.gm header{grid-template-columns:minmax(0,1fr)}.wrap.gm .sw{flex:1}.lg-ri,.lg-rg{display:none}.lg-sel{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:700}.lg-sel select{flex:1;min-width:0;height:44px;padding:0 10px;font:inherit;font-size:15px;font-weight:700;color:var(--ink);background:#FFFFFF;border:0;border-radius:10px}.lg-main{gap:28px}.lg-row{flex-direction:column;align-items:flex-start;padding:18px 16px;gap:12px}.lg-nm{font-size:16px}.lg-ln{font-size:14px}.lg-th{width:100%;max-width:280px}.lg-th .pf{height:auto;aspect-ratio:7/4}}
:focus-visible{outline:3px solid var(--ac);outline-offset:2px}
html:not(.kb) :focus-visible{outline:none !important}
.ov{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:24px}
.ov[hidden]{display:none}
.scrim{position:absolute;inset:0;border:0;padding:0;margin:0;background:rgba(17,24,39,.6);cursor:pointer}
.dlg{position:relative;width:100%;max-width:1200px;max-height:100%;display:flex;flex-direction:column;background:var(--bg);border-radius:16px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.3)}
.dh{display:flex;gap:16px;align-items:flex-start;padding:24px 28px 20px;background:var(--sf);border-bottom:1px solid var(--line)}
.dh .t{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.dh h2{font-size:22px}
.dh p{margin:0}
#d-line{font-size:14px;line-height:1.7;color:var(--sub)}
#d-count{font-size:13px;color:var(--mid)}
.x{flex:none;width:44px;height:44px;display:flex;align-items:center;justify-content:center;padding:0;background:var(--sf);border:1px solid var(--line);border-radius:10px;cursor:pointer}
.x:hover{background:var(--tag)}
.db{flex:1;min-height:0;overflow-y:auto}
.made{padding:24px 28px 0;display:flex;flex-direction:column;gap:12px}
.shead{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 16px}
.shead h3,.pcol h3{margin:0;font-size:18px}
.shead span{font-size:13px;color:var(--sub)}
.made{container-type:inline-size}
.mtw{overflow-x:auto;border:1px solid var(--line);border-radius:12px}
.mt{width:100%;min-width:820px;border-collapse:collapse;table-layout:fixed;text-align:left;font-size:13px}
.mt thead th{padding:10px 14px;text-align:left;font-size:12px;background:#E9EDF4;color:var(--sub)}
.mt thead th:nth-child(1){width:30%}.mt thead th:nth-child(2){width:32%}.mt thead th:nth-child(4){width:132px}
.mt td,.mt tbody th{padding:10px 14px;vertical-align:middle;border-top:1px solid var(--line);overflow-wrap:anywhere;font-weight:400}
.mt tr.sel td,.mt tr.sel th{background:#DCE6FA}
.mt .fname{padding:0;border:0;background:none;text-align:left;color:var(--ink);cursor:pointer}
.mt button.fname:not(.mono){font-family:inherit}
.see{white-space:nowrap;min-height:32px;padding:6px 12px;font:inherit;font-size:12px;color:#1D4ED8;background:var(--sf);border:1px solid #1D4ED8;border-radius:8px;cursor:pointer}
.see:hover{background:#DCE6FA}
@container (max-width:821px){
.mt,.mt tbody,.mt tr,.mt tbody th,.mt td{display:block;width:100%;min-width:0}
.mt thead{display:none}
.mt tr{padding:8px 0}
.mt tbody tr+tr{border-top:1px solid var(--line)}
.mt tr.sel{background:#DCE6FA}
.mt td,.mt tbody th{padding:4px 14px;border-top:0;text-align:left}
.mt td:empty{display:none}
}
.ic{display:inline-flex;flex:none}
.kline{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.kline .tag{align-self:center}
.how,.fdesc{font-size:12px;line-height:1.5;color:var(--sub)}
.fname{font-size:13px;overflow-wrap:anywhere}
.accs{display:flex;flex-direction:column;gap:12px;padding:20px 32px 28px}
.acc{border:1px solid #D1D5DB;border-radius:16px;background:#FFFFFF}
.acc h3{margin:0}
.acc-h{display:flex;align-items:center;gap:20px;width:100%;padding:11px 16px;font:inherit;text-align:left;color:var(--ink);background:none;border:0;border-radius:16px;cursor:pointer}
.acc-h::after{content:"";flex:none;width:8px;height:8px;margin-right:6px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)}
.acc-h[aria-expanded=true]::after{transform:translateY(2px) rotate(225deg)}
.acc-pic{flex:none;width:168px;height:104px;background:#FFFFFF;border:1px solid #D1D5DB;border-radius:8px}
.acc-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.acc-nm{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;font-size:17px;font-weight:700}
.acc-n{font-size:13px;font-weight:400;color:var(--sub)}
.acc-d{font-size:13px;font-weight:400;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.acc-b{padding:4px 16px 16px}
.acc-b .tree,.acc-b .pcol h4,.acc-b .pcol .foot{max-width:820px}
.fcol,.pcol{display:flex;flex-direction:column;min-width:0}
.pcol{gap:10px}
.fcol .shead{margin-bottom:12px}
.legend{display:flex;flex-wrap:wrap;gap:4px 12px}
.legend>span{display:inline-flex;align-items:center;gap:4px;font-size:12px}
.after{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:12px;font-size:13px;color:var(--sub)}
.step{display:flex;flex-direction:column;gap:10px;padding:14px 16px;background:var(--sf);border:1.5px solid #6B7280;border-radius:12px}
.step.human{border:2px dashed #6B7280}
.stop{display:flex;gap:12px;align-items:flex-start}
.no{flex:none;width:32px;height:32px;display:flex;align-items:center;justify-content:center;border-radius:16px;background:#1F2937;color:#FFFFFF;font-size:14px;font-weight:700}
.human .no{background:#FFFFFF;color:#1F2937;border:1px solid #6B7280}
.snm{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:4px}
.snm .ja{font-size:15px;font-weight:700;line-height:1.4}
.snm .sid{font-size:12px;color:var(--sub);overflow-wrap:anywhere}
.snm .wk{display:flex;gap:6px;font-size:12px;line-height:1.4;color:var(--sub)}
.snm .on{font-size:12px;font-weight:700;color:var(--mid)}
.guide{flex:none;display:inline-flex;align-items:center;min-height:24px;font-size:12px}
.ok{display:inline-block;flex:none;font-size:11px;font-weight:700;line-height:18px;padding:0 6px;border:1px solid var(--external-fg);border-radius:4px;color:var(--external-fg);background:#FFFFFF;white-space:nowrap}
.lg-sl{margin-left:auto;align-self:center}
.ocs{display:flex;flex-wrap:wrap;gap:8px;padding-left:44px}
.oc{display:inline-flex;align-items:center;gap:6px;max-width:100%;min-height:36px;padding:4px 10px;font:inherit;font-size:12px;text-align:left;overflow-wrap:anywhere;color:var(--ink);background:var(--sf);border:2px solid var(--line);border-radius:8px;cursor:pointer}
.done{flex:none;font-size:11px;font-weight:700;line-height:18px;padding:0 6px;border-radius:4px;background:#1D4ED8;color:#FFFFFF}
.link{margin-left:24px;padding:8px 0 8px 14px;border-left:2px solid #9CA3AF;font-size:12px;line-height:1.7;color:var(--sub)}
.tree{display:flex;flex-direction:column;gap:2px;padding:8px;background:var(--sf);border:1px solid var(--line);border-radius:12px}
.prow{display:flex;align-items:center;gap:8px;width:100%;min-height:36px;padding:4px 8px;font:inherit;font-size:13px;text-align:left;color:var(--ink);background:none;border:2px solid transparent;border-radius:8px}
button.prow{cursor:pointer}
.pn{flex:1;min-width:0;overflow-wrap:anywhere}
.prow.final .pn{font-weight:700}
.pnote{padding:0 8px 4px 36px;font-size:12px;line-height:1.6;color:var(--sub)}
.prow.warn .pn{color:#9A3412;font-weight:700}
.sno{flex:none;font-size:11px;line-height:18px;padding:0 8px;border-radius:9px;background:#E5E7EB;color:#374151}
.pcol h4{margin:6px 0 0;font-size:13px}
.pcol .foot{margin:0;font-size:12px;color:var(--sub)}
.oc.sel,.prow.sel{background:#EEF3FA;border-color:#1D4ED8}
.prow.sel .sno{background:#1D4ED8;color:#FFFFFF}
.multi{display:flex;flex-direction:column;gap:8px;font-size:13px;font-weight:700}
.ag[aria-pressed="true"]{border:2px solid var(--ac);font-weight:700}
.step.hit,.rule.hit{background:#EEF3FA;border:3px solid #1D4ED8}
.solo{padding:28px;display:flex;flex-direction:column;gap:16px}
.solo dl{margin:0;display:grid;grid-template-columns:72px minmax(0,1fr);gap:8px 12px;font-size:13px;line-height:1.7}
.solo dt{font-weight:700;color:var(--sub)}
.solo dd{margin:0;overflow-wrap:anywhere}
.abtn{display:flex;flex-wrap:wrap;gap:8px}
.ag{min-height:44px;padding:0 14px;font:inherit;font-size:14px;color:var(--ac);background:var(--sf);border:1px solid var(--line);border-radius:10px;cursor:pointer}.ag:hover{border-color:var(--ac)}
.tag{flex:none;align-self:flex-start;font-size:11px;line-height:1;padding:4px 6px;border-radius:4px;background:var(--tag);color:var(--ink)}
.nosteps{margin:0;padding:28px 28px 8px;font-size:14px;line-height:1.7;color:var(--mid)}
.rules{display:flex;flex-direction:column;gap:12px}
.rules .note{margin:0;font-size:13px;line-height:1.6;color:var(--sub)}
.rgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:12px}
.rule{padding:14px 16px;background:var(--sf);border:1px solid var(--line);border-radius:10px;display:flex;flex-direction:column;gap:6px}
.rule .ja{font-size:14px;font-weight:700;line-height:1.5}
.rule .en{font-size:12px;color:var(--sub);word-break:break-all}
.rule .ln{font-size:13px;line-height:1.6}
.rule .wh{font-size:12px;line-height:1.5;color:var(--mid);word-break:break-all}
.rule a{font-size:12px}
@media (max-width:860px){
.mapbox,.band,.rp-pic,.rp-key .k-pic{display:none}
.pmain,.pmain.folded{padding:0}
.hitline{margin-bottom:0}
.rp{padding:14px 12px}
.rp-i{padding:14px 16px}
.from-band{margin:8px 16px 0}
.ph-sel:not([hidden]){display:flex;align-items:center;gap:10px;margin-top:8px;font-size:13px;font-weight:700}
.ph-sel select{flex:1;min-width:0;height:44px;padding:0 10px;font:inherit;font-size:15px;font-weight:700;color:var(--ink);background:#FFFFFF;border:0;border-radius:10px}
}
.pv{position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;background:var(--bg)}
.pv[hidden]{display:none}
.pvh{flex:none;display:flex;gap:12px;align-items:center;padding:10px 16px;background:var(--sf);border-bottom:1px solid var(--line)}
.pvh .ag{min-height:36px;font-size:13px}
.pvt{display:flex;flex-direction:column;min-width:0}
.pvt b{font-size:14px;line-height:1.4}
.pvt span{font-size:12px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pvm{flex:1;min-height:0;display:grid;grid-template-columns:264px minmax(0,1fr)}
.pvs{min-height:0;overflow:auto;padding:12px 10px 20px;background:var(--sf);border-right:1px solid var(--line);display:flex;flex-direction:column;gap:14px}
.pvg{display:flex;flex-direction:column;gap:2px}
.pvgt{padding:0 10px 4px;font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--sub)}
.pvi{display:flex;align-items:center;gap:8px;width:100%;min-height:36px;padding:6px 10px;font:inherit;font-size:13px;line-height:1.4;text-align:left;color:var(--ink);background:transparent;border:0;border-left:3px solid transparent;border-radius:0 6px 6px 0;cursor:pointer}
.pvi:hover{background:#F3F4F6}
.pvi[aria-pressed="true"]{background:#EEF3FA;border-left-color:var(--ac);color:var(--ac);font-weight:700}
.pvi:focus-visible{outline:2px solid var(--ac);outline-offset:-2px}
.pvi svg{flex:none}
.pvn{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pv iframe{flex:1;width:100%;min-height:0;border:0;background:#FFFFFF}
.pvb{min-height:0;overflow:auto;display:flex;flex-direction:column}
.pvb>*{flex:1;min-height:0}
.pvb>.sv-root{flex:1;min-height:0;display:flex;flex-direction:column;border:0;border-radius:0}
.pvb>.sv-root>.sv-frame{flex:1;min-height:0;height:auto}
.pvb>.sv-root>.sv-body,.pvb>.sv-root>.sv-chat{flex:1;min-height:0;overflow:auto}
@media (max-width:860px){.pvm{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}.pvs{max-height:34vh;border-right:0;border-bottom:1px solid var(--line)}}
.dlg.previewing{height:100%}
.has{flex:none;font-size:11px;line-height:1;padding:3px 6px;border-radius:4px;border:1px solid var(--ac);color:var(--ac)}
html[data-export] .wrap,html[data-export] #close,html[data-export] #save{display:none}
html[data-export] .ov{position:static;display:block;padding:0}html[data-export] .scrim{display:none}html[data-export] .dlg{max-width:none;max-height:none;border-radius:0;box-shadow:none;overflow:visible}html[data-export] .db{overflow:visible}html[data-export] .pv{position:fixed;z-index:60}html[data-export] .dlg.previewing{height:auto}
/* 画面 2(モーダル)と見本の配色。画面 1 と同じく、線でなく、地の色の差と余白で分ける */
.dlg,.db,.dh{background:#FFFFFF}
.dh{border-bottom:0;padding:28px 32px 8px}
.x,.dlg .ag{background:#E9EDF4;border:0}
.x:hover,.dlg .ag:hover{background:#D3DAE6}
.dlg .ag[aria-pressed="true"]{background:#1B2A41;color:#FFFFFF;border:0}
.made{padding:20px 32px 0}
.step{padding:15px 17px;background:#E9EDF4;border:3px solid transparent;border-radius:18px}
.step.human{background:#FFFFFF;border:2px dashed #6B7280}
.step.hit,.rule.hit{background:#DCE6FA;border:3px solid #1D4ED8}
.oc{background:#FFFFFF;border:2px solid transparent;border-radius:10px}
.oc.sel,.prow.sel{background:#DCE6FA;border-color:#1D4ED8}
.link{border-left-color:#B8C4D8}
.tree{padding:12px;background:#E9EDF4;border:0;border-radius:18px}
.sno,.tag{background:#D3DAE6;color:#374151}
.rule{padding:13px 15px;background:#E9EDF4;border:3px solid transparent;border-radius:14px}
.res{background:#D3DAE6}
.res.ok{background:#DCFCE7}
.res.ng{background:#FEE2E2}
.dlg .mk.mark-official{border-color:currentColor}
.pv{background:#FFFFFF}
.pvh{background:#FFFFFF;border-bottom:0}
.pvs{background:#E9EDF4;border-right:0}
.pvi:hover{background:#D3DAE6}
.pvi[aria-pressed="true"]{background:#DCE6FA}
@media (max-width:860px){.pvs{border-bottom:0}}
@media (max-width:640px){.acc-h{gap:12px;padding:10px}.acc-pic{width:120px;height:74px}}
/* セットを自分の PC に入れる欄と、欄へ進む帯 */
.can{display:inline-flex;align-items:center;gap:6px;padding:3px 12px;font-size:13px;line-height:1.5;color:#1B5A3C;background:#FFFFFF;border:1px solid #1B5A3C;border-radius:999px}
.can .ic,.gb-i .ic,.gbtn .ic,.dlg .ag .ic{display:flex;flex:none}
.dlg .save{display:inline-flex;flex:none;align-items:center;gap:8px;color:var(--mid);background:none}
.save-end{display:none;justify-content:center;padding:0 16px 24px}
.getbar{display:flex;flex:none;align-items:center;gap:16px;padding:14px 32px;background:#FFFFFF;border-top:1px solid var(--line)}
.getbar[hidden]{display:none}
.gb-i{display:flex;color:#1B5A3C}
.getbar p{flex:1;min-width:0;margin:0;font-size:14px;line-height:1.6}
.getbar p span{display:block;font-size:13px;color:var(--sub)}
.gbtn{display:inline-flex;flex:none;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;box-sizing:border-box;font:inherit;font-size:15px;font-weight:700;line-height:1.5;white-space:nowrap;text-decoration:none;color:var(--ac);background:#FFFFFF;border:1px solid var(--ac);border-radius:10px;cursor:pointer}
.gbtn:hover{background:#DCE6FA}
.gbtn.go{color:#FFFFFF;background:var(--ac)}
.gbtn.go:hover{background:#1B2A41;border-color:#1B2A41}
.get{display:flex;flex-direction:column;gap:16px;margin:0 32px 32px}
.g-kinds{display:flex;flex-wrap:wrap;gap:0 20px;margin:0;padding:0;border:0}.g-kinds legend{padding:0;font-size:14px;color:var(--sub)}
.g-kinds label,.lg-ck{display:inline-flex;align-items:center;gap:8px;min-height:44px;font-size:14px;cursor:pointer}
.g-kinds input,.lg-ck input{flex:none;width:20px;height:20px;margin:0;accent-color:var(--ac);cursor:pointer}
.lg-ck{flex:none;flex-direction:column;justify-content:center;min-width:44px;font-size:13px;color:var(--mid);white-space:nowrap}
.g-kinds input:focus-visible,.lg-ck input:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
/* 選んだセットをまとめて入れる帯と、選んだセットの一覧 */
.pickbar{position:fixed;left:0;right:0;bottom:0;z-index:40;display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:12px 32px;background:#FFFFFF;border-top:1px solid var(--line)}
.pickbar[hidden]{display:none}.pickbar p{flex:1;min-width:0;margin:0;font-size:15px;line-height:1.6}.pickbar p span{display:block;font-size:13px;color:var(--sub)}
body.picking .main{padding-bottom:140px!important}
.picks{display:flex;flex-direction:column;margin:0 32px 24px;padding:0;list-style:none}
.picks li{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:1px solid var(--line)}
.picks b,.picks span{display:block;overflow-wrap:anywhere}.picks b{font-size:15px;line-height:1.6}.picks span{font-size:13px;line-height:1.7;color:var(--sub)}
.g-asks{display:flex;flex-direction:column;gap:10px}
@media (max-width:560px){.pickbar{padding:12px 16px}.pickbar p{flex-basis:100%}.pickbar .gbtn{flex:1}.picks{margin:0 16px 20px}.lg-row{flex-wrap:wrap}.lg-ck{flex-direction:row;order:3}}
.get-h{display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.get h3{margin:0;font-size:18px;line-height:1.6}
.get p{margin:0;font-size:14px;line-height:1.8;color:var(--sub);overflow-wrap:anywhere}
.g-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr));gap:16px}
.g-card{display:flex;flex-direction:column;align-items:flex-start;gap:8px;min-width:0;padding:24px;background:#E9EDF4;border-radius:18px}
.g-card h4{margin:0;font-size:18px;line-height:1.6;overflow-wrap:anywhere}
.g-card ol{display:flex;flex-direction:column;align-self:stretch;gap:20px;margin:8px 0 0;padding:20px 0 0;list-style:none;border-top:1px solid #C3CCDB}
.g-card li{display:flex;gap:14px}
.g-no{display:flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;font-size:14px;font-weight:700;color:#FFFFFF;background:#1F2937;border-radius:14px}
.g-in{display:flex;flex:1;flex-direction:column;gap:10px;min-width:0}
.g-in h5{margin:0;font-size:16px;line-height:28px}
.get-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px}
.g-os{display:flex;align-self:flex-start;gap:4px;padding:4px;background:#D3DAE6;border-radius:12px}
.g-os button{min-height:44px;padding:0 20px;font:inherit;font-size:14px;color:var(--ink);background:none;border:0;border-radius:8px;cursor:pointer}
.g-os button[aria-pressed="true"]{font-weight:700;color:#FFFFFF;background:#1B2A41}
.g-cmd{display:flex;align-items:center;gap:12px;padding:8px 8px 8px 16px;background:#FFFFFF;border-radius:10px}
.g-cmd code{flex:1;min-width:0;font-size:13px;line-height:1.7;overflow-wrap:anywhere;white-space:pre-wrap}
.g-card .g-wh{margin-top:4px;font-size:15px}.g-warn{margin:0;padding-left:20px;list-style:disc;font-size:14px;line-height:1.8;overflow-wrap:anywhere}.gp-rel.one{grid-template-columns:minmax(0,1fr)}.gp-rel .v-note{margin:10px 0 0;font-size:13px;line-height:1.7;color:var(--sub)}
@media (max-width:560px){.dh #save{display:none}.save-end{display:flex}.getbar{gap:12px;padding:12px 16px}.gb-i,.getbar p span{display:none}.get{margin:0 16px 24px}.g-card{padding:20px 16px}.g-cmd{flex-direction:column;align-items:stretch;padding:12px}.gbtn{padding:0 14px}}
html[data-export] .save-end{display:none}
@media (max-width:560px){.dh{padding:20px 16px 16px}.made{padding:16px 16px 0}.gp-head{padding:12px 16px 0}.accs{padding:16px}.acc-b{padding:4px 10px 12px}.ocs{padding-left:0}.ov{padding:12px}}
</style>
<style>
${VIEWER_CSS}
</style>
</head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" id="scenes" width="0" height="0" style="position:absolute" aria-hidden="true">${symbols.join("\n")}</svg>
<div class="wrap">
<aside class="side">
<h1>スキルと規約の一覧</h1>
<nav id="rail" class="lg-rail" aria-label="カテゴリー"></nav>
<label class="ph-sel" id="ph-wrap" hidden>工程<select id="ph-sel"></select></label>
</aside>
<div class="main">
<header>
<p class="lead">やりたいことか、Web 開発の工程から、使うスキルと守る規約のセットを探せます。セットの行の「選ぶ」にチェックを付けると、2 つ以上のセットをまとめて自分の PC に入れられます。セットの行か、工程の物を押すと、絵と、関連するスキルと規約と、流れと、出力と置き場所が開きます。セットの行の絵を押すと、絵だけが大きく開きます。</p>
<div class="entry"><button type="button" class="sw" id="sw-goal" aria-pressed="true">セットから探す</button><button type="button" class="sw" id="sw-phase" aria-pressed="false">工程から探す</button></div>
<div class="search"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg><label for="q">探す</label><input id="q" type="search" autocomplete="off" placeholder="名前、言語、手法(例: E2E、TypeScript、境界値)"></div>
<p id="status" role="status" hidden></p>
</header>
<section id="filters" class="fl" aria-label="タグ"></section>
<div id="domains" class="lg-main"></div>
<div id="phase-view" hidden>
<p class="hitline" id="hitline" role="status" hidden></p>
<div class="pmain" id="pmain">
<div class="mapbox" id="mapbox">
<button type="button" class="ag" id="fold" hidden>図をたたむ</button>
<div class="maphd"><b id="maphd-b"></b><span>数字は、その工程で使う規約とスキルの数。点線は、左の設計を右のテストで確かめる組。</span></div>
${vmap}
<div class="allrow">${phaseButton("*", "", true)}<span>どの工程でも守る規約と、どの工程でも使うスキル</span></div>
<div class="peek" id="peek"></div>
</div>
<nav class="band" id="band" aria-label="工程" hidden>
<div class="bsteps">${T.phases.map((p) => phaseButton(p.name, "", true)).join(`<span class="bsep" aria-hidden="true">›</span>`)}</div>
<div class="brow">${phaseButton("*", "", true)}<button type="button" class="ag" id="mapopen">図を開く</button></div>
</nav>
<div id="phase-body"></div>
</div>
</div>
</div>
</div>
<div class="pickbar" id="pickbar" role="region" aria-label="選んだセット" hidden></div>
<div class="ov" id="ov" hidden>
<button type="button" class="scrim" id="scrim" aria-label="閉じる" tabindex="-1"></button>
<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="d-name">
<div class="dh"><div class="t"><div class="multi" id="d-multi" hidden></div><h2 id="d-name"></h2><p id="d-line"></p><p id="d-count"></p></div>
<button type="button" class="ag save" id="save"><span class="ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6"/></svg></span>この説明を保存</button>
<button type="button" class="x" id="close" aria-label="閉じる"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3 L15 15 M15 3 L3 15" stroke="#1F2937" stroke-width="2" stroke-linecap="round" fill="none"></path></svg></button></div>
<div class="db" id="d-body"></div>
<div class="getbar" id="getbar" hidden></div>
</div>
</div>
<div class="gp-ov" id="big" hidden>
<button type="button" class="scrim" id="big-scrim" aria-label="閉じる" tabindex="-1"></button>
<div class="gp-box" role="dialog" aria-modal="true" aria-label="セットの絵"><button type="button" class="ag" id="big-close">閉じる</button><div id="big-body"></div><p class="gp-hint" id="big-hint" hidden>横に送って読む</p></div>
</div>
<script type="application/json" id="data">${embed(pageDomains)}</script>
<script type="application/json" id="work">${embed(work)}</script>
<script type="application/json" id="vocab">${embed(vocabPage)}</script>
<script type="application/json" id="samples">${embed(samples)}</script>
<script type="application/json" id="zips">${embed(zips)}</script>
<script>
${read(path.join(root, "scripts/zip-assemble.js"))}
</script>
<script>
${read(path.join(root, "scripts/facet-search.js"))}
</script>
<script>
${VIEWER_JS}
</script>
<script>
var D = JSON.parse(document.getElementById("data").textContent);
var W = JSON.parse(document.getElementById("work").textContent);
var Z = JSON.parse(document.getElementById("zips").textContent);
var V = JSON.parse(document.getElementById("vocab").textContent);
var ITEM = {}; W.items.forEach(function (it) { ITEM[it.id] = it; });
var mode = location.hash === "#工程" || location.hash === "#" + encodeURIComponent("工程") ? "phase" : "goal", phase = null, mapOpen = false;
function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function setName(g) { return "「" + g.label + "」のセット"; }
// 自分の PC に入れられる物(スキルの zip、公式のプラグイン、規約)があるか
// 自作のスキルを配っていないセットでは、入れられる物は規約だけになる(left は、そのスキルの本数)
function getName(g) { return setName(g) + (g.left ? "の規約" : ""); }
function canGet(g) { return !!(g.set || g.plugins.length || g.ruleGet); }
function counts(g, withHuman) {
  var s = 0, h = 0, out = [];
  g.steps.forEach(function (st) { if (st.human) h++; else s++; });
  if (s) out.push("スキル " + s + " 本");
  if (withHuman && h) out.push("使う人の作業 " + h + " つ");
  if (g.rules.length) out.push("規約 " + g.rules.length + " 本");
  return out.join("・");
}
function names(g) {
  var a = [];
  g.steps.forEach(function (st) { if (!st.human) a.push([st.ja, st.s]); });
  g.rules.forEach(function (r) { a.push([r.ja, r.name]); });
  return a;
}
var lastCard = null;
function render() {
  var goal = mode === "goal";
  document.getElementById("sw-goal").setAttribute("aria-pressed", String(goal));
  document.getElementById("sw-phase").setAttribute("aria-pressed", String(!goal));
  document.getElementById("domains").hidden = !goal;
  document.getElementById("filters").hidden = !goal;
  document.querySelector(".wrap").classList.toggle("gm", goal);
  document.getElementById("phase-view").hidden = goal;
  document.getElementById("ph-wrap").hidden = goal;
  if (goal) renderGoals(); else renderPhase();
}
function phaseText(it) { return (it.allPhases ? ["全工程"] : []).concat(it.phases).join("・"); }
function markOf(it) { return it.mark ? el("span", "mk " + it.markLook, it.mark) : null; }
// 外部製の物に付く「ライセンス確認済み」の札と、配布元の GitHub のページへのリンク
function okOf(it) { if (!it.licOk) return null; var s = el("span", "ok", "ライセンス確認済み"); s.title = it.licOk; return s; }
function srcLinkOf(it) { if (!it.url) return null; var a = el("a", "guide", "配布元を開く"); a.href = it.url; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; }
// その物が流れの手順か守る規約に挙がっている目的。カードの「使う目的」と絵と、押して開く目的は、同じ並びを使う
function goalsOf(id) {
  var found = [];
  D.forEach(function (d, di) { d.goals.forEach(function (g, gi) {
    if (g.steps.some(function (s) { return s.s === id; }) || g.rules.some(function (r) { return r.name === id; })) found.push([di, gi]);
  }); });
  return found;
}
// 工程の物を、一覧に出る順(観点の順、観点の中は規約が先)で返す。予告の 3 件も、この順の上から取る
function itemsOf(ph) {
  var mine = W.items.filter(function (it) { return ph === "*" ? it.allPhases : it.phases.indexOf(ph) >= 0; }), out = [];
  W.views.forEach(function (v) {
    var here = mine.filter(function (it) { return it.views[0] === v.name; });
    out = out.concat(here.filter(function (it) { return it.kind === "規約"; }), here.filter(function (it) { return it.kind !== "規約"; }));
  });
  return out;
}
function itemHit(it, q) { return !q || it.ja.toLowerCase().indexOf(q) >= 0 || it.id.toLowerCase().indexOf(q) >= 0; }
function countOf(ph, q) { return itemsOf(ph).filter(function (it) { return itemHit(it, q); }).length; }
function phaseLabel(ph) { return ph === "*" ? "全工程で使う物" : ph; }
function itemRow(it) {
  var b = el("button", "rp-i"); b.type = "button"; b.dataset.id = it.id;
  var tx = el("span", "rp-tx"), l1 = el("span", "rp-l1"), use = el("span", "rp-u");
  l1.appendChild(el("span", "rp-nm", it.ja));
  if (it.kind === "規約") l1.appendChild(el("span", "kt " + it.look, it.kind));
  if (it.mark) l1.appendChild(markOf(it));
  if (it.licOk) l1.appendChild(okOf(it));
  if (it.cat) l1.appendChild(el("span", "rp-cat", it.cat));
  tx.appendChild(l1);
  if (it.desc) tx.appendChild(el("span", "rp-d", it.desc));
  var goals = goalsOf(it.id).map(function (p) { return D[p[0]].goals[p[1]]; });
  if (goals.length) { use.appendChild(el("span", null, "使うセット")); use.appendChild(el("b", null, goals.map(function (g) { return g.name; }).join("、"))); }
  else use.appendChild(el("span", null, "どのセットにも含まれていません。単独で使います"));
  if (it.views.length > 1) use.appendChild(el("span", null, "ほかに: " + it.views.slice(1).join("・")));
  tx.appendChild(use); b.appendChild(tx);
  if (goals.length && goals[0].pic) { var pic = el("span", "rp-pic"); pic.setAttribute("aria-hidden", "true"); pic.appendChild(picEl(goals[0])); b.appendChild(pic); }
  b.addEventListener("click", function () { lastCard = b; openItem(it.id); });
  return b;
}
function pairOf(name) {
  var i = W.phases.findIndex(function (p) { return p.name === name; });
  return i < 0 ? null : { name: W.phases[i].pair || null, after: W.phases.findIndex(function (p) { return p.name === W.phases[i].pair; }) > i };
}
// 図の箱に乗せたとき(ph が null のときは元に戻す)の、箱と組の線の色と、予告の欄
function setHover(ph) {
  var pr = ph && ph !== "*" ? pairOf(ph) : null, pair = pr && pr.name;
  document.querySelectorAll(".vmap .pb, .allrow .pb").forEach(function (b) {
    b.classList.toggle("hov", b.dataset.ph === ph);
    b.classList.toggle("hpair", !!pair && b.dataset.ph === pair);
  });
  document.querySelectorAll(".vmap [data-link]").forEach(function (e) { e.classList.toggle("on", !!pair && (e.dataset.link === ph || e.dataset.link === pair)); });
  var peek = document.getElementById("peek"); peek.textContent = "";
  if (!ph) { peek.appendChild(el("p", null, "工程の箱にマウスを乗せると、ここに、その工程で使うものが出ます。")); return; }
  var list = itemsOf(ph), rules = list.filter(function (it) { return it.kind === "規約"; }).length;
  peek.appendChild(el("p", "pk-t", phaseLabel(ph) + ": スキル " + (list.length - rules) + " 本・規約 " + rules + " 本"));
  peek.appendChild(el("p", "pk-n", list.length ? list.slice(0, 3).map(function (it) { return it.ja; }).join("、") + (list.length > 3 ? " ほか " + (list.length - 3) + " 件" : "") : "この工程だけで使う規約とスキルは、まだありません。"));
  if (pair) peek.appendChild(el("p", "pk-p", "確かめる組: " + pair));
}
// 箱と帯と選ぶ欄の数字。検索の語があるあいだは、当たった件数にする
function paintCounts(q) {
  document.querySelectorAll("[data-ph]").forEach(function (b) {
    var c = b.querySelector(".c"), n = countOf(b.dataset.ph, q);
    if (c) c.textContent = String(n);
    b.classList.toggle("hit-some", !!q && n > 0);
    b.classList.toggle("miss", !!q && n === 0);
  });
  var sl = document.getElementById("ph-sel"); sl.textContent = "";
  [""].concat(W.phases.map(function (p) { return p.name; }), ["*"]).forEach(function (ph) {
    var o = el("option", null, ph ? phaseLabel(ph) + "(" + countOf(ph, q) + ")" : "工程を選ぶ"); o.value = ph; sl.appendChild(o);
  });
  sl.value = phase || "";
}
function legend() {
  var key = el("p", "rp-key");
  [[el("span", "kt kind-rule", "規約"), "守る決まり"], [null, "印なしは、スキル"], [el("span", "mk mark-official", "公式"), "Claude Code の公式のもの"], [el("span", "rp-cat", "UI"), "カテゴリー"], [null, "右の絵は、それを使うセットの絵", "k-pic"]].forEach(function (r) {
    var s = el("span", r[2]); if (r[0]) s.appendChild(r[0]); s.appendChild(document.createTextNode(r[1])); key.appendChild(s);
  });
  return key;
}
function renderPhase() {
  var raw = document.getElementById("q").value.trim(), q = raw.toLowerCase(), st = document.getElementById("status");
  var body = document.getElementById("phase-body"); body.textContent = "";
  var pr = phase === null || phase === "*" ? null : pairOf(phase), pair = pr && pr.name;
  var map = phase === null || mapOpen;
  document.getElementById("pmain").classList.toggle("start", phase === null);
  document.getElementById("pmain").classList.toggle("folded", !map);
  document.getElementById("mapbox").hidden = !map;
  document.getElementById("band").hidden = map;
  document.getElementById("fold").hidden = phase === null;
  document.getElementById("maphd-b").textContent = phase === null ? "工程を選ぶと、その工程で使う規約とスキルが出ます" : "工程を選ぶ";
  document.querySelectorAll("[data-ph]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.ph === phase)); });
  document.querySelectorAll(".vmap .pb, .band .pb").forEach(function (b) { b.classList.toggle("pair", b.dataset.ph === pair); });
  setHover(null); paintCounts(q);
  var hl = document.getElementById("hitline");
  var narrow = window.matchMedia("(max-width:860px)").matches;
  hl.hidden = !q || !map || narrow;
  var hitN = W.phases.filter(function (p) { return countOf(p.name, q) > 0; }).length;
  hl.textContent = hitN ? "「" + raw + "」は、" + hitN + " つの工程に当たりました。箱の数字は、当たった件数です。" : "「" + raw + "」に当たる物は、どの工程にもありません。";
  st.hidden = !q || !narrow;
  // 狭い画面には箱がないので、図の上の行の代わりに当たった工程の数を出す
  if (phase === null) { if (q && narrow) st.textContent = hitN ? "「" + raw + "」は、" + hitN + " つの工程に当たりました。" : hl.textContent; return; }
  var mine = itemsOf(phase), shown = mine.filter(function (it) { return itemHit(it, q); });
  st.hidden = !q || (map && !narrow && shown.length > 0);
  st.textContent = shown.length ? "この工程の " + shown.length + " 件が当たりました。" : "この工程に「" + raw + "」に当たる物はありません。";
  var all = itemsOf("*"), allRules = all.filter(function (it) { return it.kind === "規約"; }).length;
  var allLine = phase === "*" ? "" : "この工程でも、「全工程で使う物」の " + all.length + " 件(規約 " + allRules + " 本を含む)を使います。";
  var rules = mine.filter(function (it) { return it.kind === "規約"; }).length;
  var panel = el("div", "rp"), head = el("div", "rp-h"), h2 = el("h2", null, phaseLabel(phase));
  h2.appendChild(el("span", null, "スキル " + (mine.length - rules) + " 本・規約 " + rules + " 本"));
  head.appendChild(h2);
  if (pair) {
    var pl = el("p", null, "組: "), pb = el("button", null, pair); pb.type = "button";
    pb.addEventListener("click", function () { pickPhase(pair); });
    pl.appendChild(pb); pl.appendChild(document.createTextNode(pr.after ? " で確かめる" : " を確かめる")); head.appendChild(pl);
  }
  head.appendChild(legend());
  panel.appendChild(head); body.appendChild(panel);
  if (!mine.length) { panel.appendChild(el("p", "rp-e", "この工程だけで使う規約とスキルは、まだありません。")); panel.appendChild(el("p", "rp-f", allLine)); return; }
  if (!shown.length) return;
  W.views.forEach(function (v) {
    var here = shown.filter(function (it) { return it.views[0] === v.name; });
    if (!here.length) return;
    var g = el("div", "rp-g"), n = el("div", "rp-n");
    n.appendChild(el("b", null, v.name)); n.appendChild(el("span", null, v.line)); g.appendChild(n);
    here.forEach(function (it) { g.appendChild(itemRow(it)); });
    panel.appendChild(g);
  });
  var f = el("p", "rp-f", allLine);
  if (allLine) f.appendChild(el("br"));
  f.appendChild(document.createTextNode("行を押すと、その物を使うセットが開きます。")); panel.appendChild(f);
}
window.matchMedia("(max-width:860px)").addEventListener("change", function () { render(); });
// 工程を選ぶ。図はたたむ
function pickPhase(ph) { phase = ph; mapOpen = false; render(); }
function openItem(id) {
  var found = goalsOf(id);
  if (found.length) open(found[0][0], found[0][1], { id: id, goals: found, phase: phase }); else openSolo(id);
}
function setMulti(di, gi, item) {
  var m = document.getElementById("d-multi"); m.textContent = "";
  m.hidden = !item || item.goals.length < 2;
  if (m.hidden) return;
  m.appendChild(el("span", null, "「" + ITEM[item.id].ja + "」は " + item.goals.length + " 個のセットで使われています:"));
  var row = el("div", "abtn");
  item.goals.forEach(function (p) {
    var b = el("button", "ag", D[p[0]].goals[p[1]].name); b.type = "button";
    b.setAttribute("aria-pressed", String(p[0] === di && p[1] === gi));
    b.addEventListener("click", function () { open(p[0], p[1], item); var on = m.querySelector('[aria-pressed="true"]'); if (on) on.focus(); });
    row.appendChild(b);
  });
  m.appendChild(row);
}
function openSolo(id) {
  curGoal = null; document.getElementById("save").hidden = true; setBar(null);
  var it = ITEM[id], body = document.getElementById("d-body");
  setMulti(0, 0, null);
  document.getElementById("d-name").textContent = it.ja;
  document.getElementById("d-line").textContent = it.desc;
  document.getElementById("d-count").textContent = it.kind + " 1 本(どのセットにも含まれていません)";
  body.textContent = "";
  var solo = el("div", "solo"), dl = el("dl");
  solo.appendChild(el("p", "alone", (it.kind === "規約" ? "この規約は" : "このスキルは") + "、どのセットにも含まれていません。単独で使います。そのため、絵と流れはありません。"));
  if (it.mark || it.licOk) { var tags = el("div", "tags"); if (it.mark) tags.appendChild(markOf(it)); if (it.licOk) tags.appendChild(okOf(it)); solo.appendChild(tags); }
  [["使う工程", phaseText(it)], ["観点", it.views.join("、")], ["作者", it.author], [it.locLabel, it.loc, "mono"], ["注意", it.note]].forEach(function (r) {
    if (!r[1]) return;
    dl.appendChild(el("dt", null, r[0])); var dd = el("dd", r[2], r[1]);
    if (r[0] === "取得元") { dd.textContent = ""; var ua = el("a", null, it.url); ua.href = it.url; ua.target = "_blank"; ua.rel = "noopener noreferrer"; dd.appendChild(ua); dd.appendChild(document.createTextNode(r[1].slice(it.url.length))); }
    dl.appendChild(dd);
  });
  if (it.licUrl) { var ld = el("dd", "mono"), la = el("a", null, it.licUrl); la.href = it.licUrl; la.target = "_blank"; la.rel = "noopener noreferrer"; ld.appendChild(la); dl.appendChild(el("dt", null, "ライセンスの原文")); dl.appendChild(ld); }
  solo.appendChild(dl);
  body.appendChild(solo);
  document.getElementById("ov").hidden = false;
  body.scrollTop = 0;
  document.getElementById("close").focus();
}
var selT = null, picked = [];
// フォーカスの枠は、キーボードで操作しているときだけ出す。マウスで押したあとは、描き直しやモーダルの開閉でフォーカスが移っても、枠を出さない
document.addEventListener("keydown", function (e) { if (e.key === "Tab" || e.key === "Enter" || e.key === " " || e.key.indexOf("Arrow") === 0) document.documentElement.classList.add("kb"); }, true);
document.addEventListener("pointerdown", function () { document.documentElement.classList.remove("kb"); }, true);
// 工程の欄の物の行、出力のカードと札、見本の一覧の行は、中の文字を選んでコピーできる。文字を選び終えたときの押下では、そのボタンの動きを止める
document.addEventListener("click", function (e) {
  var sl = window.getSelection(), b = e.target.closest ? e.target.closest(".rp-i, button[data-out], .pvi") : null;
  if (b && sl && !sl.isCollapsed && b.contains(sl.anchorNode)) { e.stopPropagation(); e.preventDefault(); }
}, true);
function markText(parent, text, q) {
  var low = text.toLowerCase(), at = 0, i;
  while (q && (i = low.indexOf(q, at)) >= 0) {
    parent.appendChild(document.createTextNode(text.slice(at, i)));
    parent.appendChild(el("mark", null, text.slice(i, i + q.length)));
    at = i + q.length;
  }
  parent.appendChild(document.createTextNode(text.slice(at)));
}
// 目的の絵。定義は <symbol> に 1 つだけあり、ここでは指すだけ
function picEl(g) {
  var ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), use = document.createElementNS(ns, "use");
  svg.setAttribute("viewBox", "0 0 1120 640"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", g.name + "の絵");
  use.setAttribute("href", "#" + g.pic); svg.appendChild(use); return svg;
}
// 絵と、その下の「押すと大きくなる」を 1 つのボタンの中身にする
function zoomBody(btn, g) {
  var pf = el("span", "pf"), zl = el("span", "zl");
  pf.appendChild(picEl(g));
  zl.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 1.5h4v4M12.5 1.5L8 6M5.5 12.5h-4v-4M1.5 12.5L6 8"/></svg>';
  zl.appendChild(document.createTextNode("押すと大きくなる"));
  btn.appendChild(pf); btn.appendChild(zl);
}
// 動画の静止画と再生の記号と、その下の「動画で見る」を 1 つのボタンの中身にする
function videoBody(btn, g) {
  var pf = el("span", "pf vd"), im = el("img"), play = el("span", "play"), label = "動画で見る(" + g.video.seconds + " 秒)";
  im.src = g.video.poster; im.alt = "";
  play.innerHTML = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M5 2.5v13l11-6.5z" fill="#FFFFFF"/></svg>';
  pf.appendChild(im); pf.appendChild(play); btn.appendChild(pf); btn.appendChild(el("span", "zl", label));
}
function videoEl(g) {
  var v = el("video"); v.controls = true; v.playsInline = true; v.poster = g.video.poster; v.src = g.video.video;
  v.setAttribute("aria-label", g.name + "の動画"); return v;
}
var bigBack = null, bigUnder = null;
// 大きい絵が枠に収まらないときだけ「横に送って読む」を出す
function bigHint() { var b = document.getElementById("big-body"); document.getElementById("big-hint").hidden = b.scrollWidth <= b.clientWidth; }
function openBig(g, from, movie) {
  bigBack = from;
  var body = document.getElementById("big-body"); body.textContent = ""; body.appendChild(movie || picEl(g));
  document.querySelector(".gp-box").setAttribute("aria-label", movie ? g.name + "の動画" : "セットの絵");
  // 後ろに隠れる側(一覧か詳細)を操作できなくする
  bigUnder = document.querySelector(document.getElementById("ov").hidden ? ".wrap" : ".dlg");
  bigUnder.inert = true;
  document.getElementById("big").hidden = false;
  body.scrollLeft = 0; bigHint();
  document.getElementById("big-close").focus();
}
function closeBig() {
  var big = document.getElementById("big");
  if (big.hidden) return false;
  var movie = big.querySelector("video"); if (movie) movie.pause();
  big.hidden = true; document.getElementById("big-body").textContent = ""; bigUnder.inert = false;
  if (bigBack) bigBack.focus();
  return true;
}
// 物の 1 行。hit は検索の結果 { g, rank, why }、q は目立たせる語
function goalRow(hit, q) {
  var di = hit.g.at[0], gi = hit.g.at[1], g = hit.g.g, item = el("div", "lg-item");
  var b = el("div", "lg-row"), tx = el("button", "lg-tx"), nm = el("span", "lg-nm"), tags = el("span", "lg-tags"), s = g.steps.filter(function (x) { return !x.human; }).length;
  var cnt = [s ? "スキル " + s : "", g.rules.length ? "規約 " + g.rules.length : ""].filter(Boolean).join("・");
  // 流れに、出どころが公式の物(公式のプラグイン)を持つ目的には、公式の印を付ける
  var mks = []; g.steps.forEach(function (x) { var it = !x.human && ITEM[x.s]; if (it && it.mark && !mks.some(function (m) { return m.mark === it.mark; })) mks.push(it); });
  tx.type = "button"; tx.setAttribute("aria-haspopup", "dialog");
  markText(nm, g.name, q); tx.appendChild(nm);
  var sn = el("span", "lg-set"); markText(sn, g.ext ? kindText(g) : setName(g), q); tags.appendChild(sn); tx.appendChild(el("span", "lg-ln", g.line));
  var meta = metaText(g); if (meta) tx.appendChild(el("span", "lg-meta", meta));
  if (hit.why) tx.appendChild(el("span", "lg-why", hit.why));
  (g.ext ? toolMarks(g) : mks.slice(0, 3).map(markOf)).forEach(function (m) { tags.appendChild(m); });
  if (cnt) tags.appendChild(el("span", "lg-n", cnt));
  if (canGet(g)) { var can = el("span", "can"); can.appendChild(icon("box", 16)); can.appendChild(document.createTextNode((g.left ? "規約を" : "") + "自分の PC に入れられる")); tags.appendChild(can); }
  tx.appendChild(tags); b.appendChild(tx);
  if (canGet(g)) {
    var ck = el("label", "lg-ck"), box = document.createElement("input"); box.type = "checkbox"; box.checked = picked.indexOf(g.name) >= 0; box.setAttribute("aria-label", setName(g) + "を選ぶ");
    ck.appendChild(box); ck.appendChild(el("span", null, "選ぶ")); ck.addEventListener("click", function (e) { e.stopPropagation(); });
    box.addEventListener("change", function () { pick(g.name, this.checked); });
    b.insertBefore(ck, tx);
  }
  // 絵は別のボタンにして、詳細を開かずに大きく開く
  if (g.pic) {
    var th = el("button", "lg-th"); th.type = "button"; th.setAttribute("aria-haspopup", "dialog"); th.setAttribute("aria-label", g.name + "の絵を大きく開く");
    zoomBody(th, g);
    (function (btn) { btn.addEventListener("click", function (e) { e.stopPropagation(); openBig(g, btn); }); })(th);
    b.appendChild(th);
  }
  // 外部ツールは絵を持たないので、動画の静止画を同じ枠に出す
  else if (g.ext && g.video) {
    var vb = el("button", "lg-th"); vb.type = "button"; vb.setAttribute("aria-haspopup", "dialog"); vb.setAttribute("aria-label", g.name + "の動画を開く(" + g.video.seconds + " 秒)");
    videoBody(vb, g); vb.addEventListener("click", function (e) { e.stopPropagation(); playTool(g, vb); });
    b.appendChild(vb);
  }
  // 名前と一言は、選んでコピーできる文字にする。文字を選び終えたときの押下では、開かない
  (function (row, btn) { row.addEventListener("click", function (e) { var sl = window.getSelection(); if (e.detail && sl && !sl.isCollapsed && row.contains(sl.anchorNode)) return; lastCard = btn; if (g.ext) openTool(di, gi); else open(di, gi); }); })(b, tx);
  item.appendChild(b); return item;
}
// カテゴリーごとの見出しと、サブカテゴリー(ないカテゴリーでは小区分)の小見出しと、行
function goalGroups(root, hits, q, head) {
  D.forEach(function (d, di) {
    var rows = hits.filter(function (h) { return h.g.at[0] === di; });
    if (!rows.length) return;
    var grp = el("section", "lg-grp"), ch = el(head, "lg-ch"); ch.appendChild(document.createTextNode(d.name)); ch.appendChild(el("span", null, d.line)); grp.appendChild(ch);
    var parts = [];
    rows.forEach(function (h) {
      var sub = FS.term(V.subcategories, h.g.c.subcategory || ""), name = sub ? sub.name : h.g.g.stage, p = parts.filter(function (x) { return x.name === name; })[0];
      if (!p) { p = { name: name, line: sub ? sub.line : h.g.g.stageLine, rows: [] }; parts.push(p); }
      p.rows.push(h);
    });
    parts.forEach(function (p) {
      if (p.name) { var sh = el(head === "h2" ? "h3" : "h4", "lg-st", p.name); if (p.line) sh.appendChild(el("span", null, p.line)); grp.appendChild(sh); }
      // 検索の語があるときは、見出しの中で、名前、分類の語、説明の順に並べる
      p.rows.map(function (h, i) { return [h, i]; }).sort(function (a, b) { return a[0].rank - b[0].rank || a[1] - b[1]; }).forEach(function (x) { grp.appendChild(goalRow(x[0], q)); });
    });
    root.appendChild(grp);
  });
}
// 左の紺の列(カテゴリー)と、右の 1 列(カテゴリーごとの物の行)。D の 1 件は 1 つのカテゴリーで、物を 1 件も持たないカテゴリーは D に入らない。件数は、すべてデータから数える
function renderGoals(focusT) {
  var s = fltState(), raw = s.q, q = raw.toLowerCase(), chosen = fltChosen(), narrowed = !!raw || chosen.length > 0;
  var root = document.getElementById("domains"), rail = document.getElementById("rail");
  root.textContent = ""; rail.textContent = "";
  document.getElementById("status").hidden = true;
  if (selT !== null && !D[selT]) selT = null;
  renderFilters(); fltUrl();
  // 左の列の件数は、検索と絞り込みを当てたあとの件数
  var every = FS.run(ALL, { q: raw, f: s.f }, V).hits, countIn = function (di, sub) { return every.filter(function (h) { return h.g.at[0] === di && (!sub || h.g.c.subcategory === sub); }).length; };
  function railItem(label, n, di, sub) {
    var on = di === selT && (sub || "") === flt.sub, b = el("button", "lg-ri" + (sub ? " lg-sub" : "") + (on ? " on" : "") + (narrowed && !n ? " zero" : ""));
    b.type = "button"; b.appendChild(document.createTextNode(label)); b.appendChild(el("span", null, String(n)));
    b.setAttribute("aria-pressed", String(on));
    b.addEventListener("click", function () { selT = di; flt.sub = sub || ""; renderGoals(di); });
    return b;
  }
  // 物を 1 件も持たないサブカテゴリーは出さない
  function subsOf(di) { return V.subcategories.filter(function (x) { return x.target === D[di].name && ALL.some(function (g) { return g.at[0] === di && g.c.subcategory === x.id; }); }); }
  function option(value, text) { var o = document.createElement("option"); o.value = value; o.textContent = text; return o; }
  rail.appendChild(railItem("すべて", every.length, null));
  var groups = []; D.forEach(function (d) { if (groups.indexOf(d.group) < 0) groups.push(d.group); });
  // 狭い画面では、ボタンの縦の並びの代わりに、選ぶ欄でカテゴリーを選ぶ(ボタンを横に並べて折り返さない)
  var selBox = el("label", "lg-sel"), sel2 = document.createElement("select");
  selBox.appendChild(el("span", null, "カテゴリー")); sel2.appendChild(option("", "すべて(" + every.length + ")"));
  groups.forEach(function (gr) {
    rail.appendChild(el("div", "lg-rg", gr));
    var og = document.createElement("optgroup"); og.label = gr;
    D.forEach(function (d, di) {
      if (d.group !== gr) return;
      rail.appendChild(railItem(d.name, countIn(di), di));
      if (di === selT) subsOf(di).forEach(function (x) { rail.appendChild(railItem(x.name, countIn(di, x.id), di, x.id)); });
      og.appendChild(option(String(di), d.name + "(" + countIn(di) + ")"));
    });
    sel2.appendChild(og);
  });
  sel2.value = selT === null ? "" : String(selT);
  sel2.addEventListener("change", function () { selT = sel2.value === "" ? null : Number(sel2.value); flt.sub = ""; renderGoals(); var ns = document.querySelector(".lg-sel select"); if (ns) ns.focus(); });
  selBox.appendChild(sel2); rail.appendChild(selBox);
  if (selT !== null && subsOf(selT).length) {
    var subBox = el("label", "lg-sel"), sel3 = document.createElement("select");
    subBox.appendChild(el("span", null, "その中の分類")); sel3.appendChild(option("", "すべて(" + countIn(selT) + ")"));
    subsOf(selT).forEach(function (x) { sel3.appendChild(option(x.id, x.name + "(" + countIn(selT, x.id) + ")")); });
    sel3.value = flt.sub;
    sel3.addEventListener("change", function () { flt.sub = sel3.value; renderGoals(); var ns = document.querySelectorAll(".lg-sel select")[1]; if (ns) ns.focus(); });
    subBox.appendChild(sel3); rail.appendChild(subBox);
  }
  var found = FS.run(ALL, s, V), sets = found.hits.filter(function (h) { return !h.g.g.ext; }).length, tools = found.hits.length - sets;
  var st = el("p", "lg-st"); st.setAttribute("role", "status"); root.appendChild(st);
  var rel = relatedRow(raw); if (rel) root.appendChild(rel);
  goalGroups(root, found.hits, q, "h2");
  var scope = flt.sub ? "「" + FS.term(V.subcategories, flt.sub).name + "」" : selT === null ? "" : "「" + D[selT].name + "」", num = [sets || !tools ? "セット " + sets + " 件" : "", tools ? "外部ツール " + tools + " 件" : ""].filter(Boolean).join("、");
  var what = [raw ? "「" + raw + "」" : "", chosen.length ? "絞り込みの条件" : ""].filter(Boolean).join("と");
  st.textContent = !narrowed ? (scope ? scope + ": " + num : num + "。カテゴリーを選ぶと、そのカテゴリーだけになります。")
    : found.hits.length ? (scope ? scope + "で" : "") + what + "に当たる物: " + num : (scope ? scope + "で" : "") + what + "に当たる物はありません。";
  if (!found.hits.length) root.appendChild(emptyBox(s));
  if (found.unknown.length) {
    var box = el("div", "fl-unk"), ub = el("button", "ag", "不明のため外した項目 " + found.unknown.length + " 件を" + (flt.showUnknown ? "隠す" : "見る")); ub.type = "button"; ub.id = "fl-unk"; ub.setAttribute("aria-expanded", String(flt.showUnknown));
    ub.addEventListener("click", function () { flt.showUnknown = !flt.showUnknown; renderGoals(); document.getElementById("fl-unk").focus({ preventScroll: true }); });
    box.appendChild(ub); root.appendChild(box);
    if (flt.showUnknown) { root.appendChild(el("h2", "lg-uh", "条件に合うかが不明の項目")); goalGroups(root, found.unknown, q, "h3"); }
  }
  if (focusT !== undefined) { var fb = rail.querySelector('[aria-pressed="true"]'); if (fb) fb.focus(); }
}
// ---- 目的のモーダルの部品。出力 x は [種類, 名前かパス, 説明] ----
var ICON = {
  html: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M6 6.5h.01M8.5 6.5h.01"/><path d="M8 13l-2 2 2 2M16 13l2 2-2 2"/>',
  md: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 11h6M9 14h6M9 17h4"/>',
  json: '<path d="M9 4c-2 0-3 1-3 3v2c0 1.5-1 2.5-2 3 1 .5 2 1.5 2 3v2c0 2 1 3 3 3"/><path d="M15 4c2 0 3 1 3 3v2c0 1.5 1 2.5 2 3-1 .5-2 1.5-2 3v2c0 2-1 3-3 3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14.5 8.5l2 2"/>',
  txt: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
  box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  get: '<path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  out: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v6H4V6h6"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'
};
// 種類の札の字と、開き方の文
var OKIND = { html: ["ファイル HTML", "ブラウザで開く"], md: ["ファイル md", "エディターで読む"], json: ["ファイル JSON", ""], key: ["ファイル env", "秘密の値"], txt: ["ファイル", ""], folder: ["フォルダ", ""], chat: ["チャット", "ファイルに残らない"] };
var LEGEND = [["html", "HTML"], ["md", "md"], ["json", "JSON"], ["key", "秘密の値"], ["folder", "フォルダ"], ["chat", "チャット"]];
function icon(k, size) {
  var s = el("span", "ic");
  s.innerHTML = '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + '</svg>';
  return s;
}
function kindOf(x) {
  if (x[0] === "フォルダ" || /\\/$/.test(x[1])) return "folder";
  if (x[0] === "チャット") return "chat";
  var m = x[1].match(/\\.(html|md|json|env)$/);
  return m ? (m[1] === "env" ? "key" : m[1]) : "txt";
}
// 「references/ と scripts/」のように 2 つのフォルダを 1 つの名前にした出力は、区切らない
function parts(name) { return / と /.test(name) ? [name] : name.replace(/\\/$/, "").split("/"); }
function lastPart(name) { if (/ と /.test(name)) return name; var p = parts(name); return p[p.length - 1] + (/\\/$/.test(name) ? "/" : ""); }
// 押すと、同じ名前の出力を指す場所(表の行、流れの札、置き場所の行)をすべて目立たせる。もう一度押すと消える
function mark(name) {
  document.querySelectorAll("#d-body [data-out]").forEach(function (e) {
    var on = e.dataset.out === name; e.classList.toggle("sel", on);
    if (e.tagName === "BUTTON") e.setAttribute("aria-pressed", String(on));
  });
}
function pickable(cls, name) {
  var b = el("button", cls); b.type = "button"; b.dataset.out = name; b.setAttribute("aria-pressed", "false");
  b.addEventListener("click", function () { mark(b.getAttribute("aria-pressed") === "true" ? null : name); });
  return b;
}
// 出力の見本。モーダルの中身の上に重ねて出し、「一覧に戻る」で元の位置に戻る
var SAMPLES = JSON.parse(document.getElementById("samples").textContent), pvBack = null;
function behind(on) {
  var dlg = document.querySelector(".dlg"); dlg.classList.toggle("previewing", on);
  dlg.querySelector(".dh").inert = on; document.getElementById("d-body").inert = on; document.getElementById("getbar").inert = on;
}
// 目的の見本を、流れの手順の順に並べる。no は手順の番号
var curGoal = null;
function goalSamples(g) {
  var list = [], seen = {}, n = 0;
  (g ? g.steps : []).forEach(function (st) {
    var no = st.human ? "人" : String(++n);
    st.outs.forEach(function (y) { if (SAMPLES[y[3]] && !seen[y[3]]) { seen[y[3]] = 1; list.push({ x: y, no: no }); } });
  });
  return list;
}
function openSample(x) { mark(x[1]); preview(x); }
function sampleMark() { return el("span", "has", "見本"); }
function preview(x) {
  var dlg = document.querySelector(".dlg"), pv = document.getElementById("pv");
  if (!pv) { pv = el("div", "pv"); pv.id = "pv"; pv.hidden = true; dlg.appendChild(pv); }
  if (pv.hidden) pvBack = document.activeElement;
  pv.hidden = false; pv.textContent = ""; behind(true);
  var head = el("div", "pvh"), back = el("button", "ag", "← 一覧に戻る"), list = goalSamples(curGoal), ttl = el("div", "pvt");
  back.type = "button"; back.addEventListener("click", closePreview); head.appendChild(back);
  ttl.appendChild(el("b", null, "出力の見本")); ttl.appendChild(el("span", null, (curGoal ? curGoal.name + " ・ " : "") + list.length + " 件")); head.appendChild(ttl);
  // 左のサイドバーに、手順ごとのまとまりで見本を並べる。人の手順は、頭に「人の手順」を出す。全部のパスは、部品の帯に出る
  var side = el("nav", "pvs"), grp = null, lastNo = null; side.setAttribute("aria-label", "見本の一覧");
  list.forEach(function (s) {
    var y = s.x;
    if (!grp || s.no !== lastNo) {
      grp = el("span", "pvg"); grp.appendChild(el("span", "pvgt", s.no === "人" ? "人の手順" : "手順 " + s.no));
      side.appendChild(grp); lastNo = s.no;
    }
    var b = el("button", "pvi"); b.type = "button"; b.title = y[1]; b.setAttribute("aria-pressed", String(y[3] === x[3]));
    b.appendChild(icon(kindOf(y), 16)); b.appendChild(el("span", "pvn", lastPart(y[1])));
    b.addEventListener("click", function () { openSample(y); var on = document.querySelector('#pv [aria-pressed="true"]'); if (on) on.focus(); }); grp.appendChild(b);
  });
  var main = el("div", "pvm");
  pv.appendChild(head); pv.appendChild(main); main.appendChild(side);
  // 見本の表示は部品 SampleViewer が持つ。key と txt は種類を渡さず、部品の detect に任せる
  var sm = SAMPLES[x[3]], k = kindOf(x), data = { name: x[1], text: sm.text }, body = el("div", "pvb");
  if (OKIND[k][1]) data.note = OKIND[k][1];
  if (sm.html) data.kind = "html"; else if (k !== "key" && k !== "txt") data.kind = k;
  main.appendChild(body); SampleViewer.render(body, data);
  var cur = side.querySelector('[aria-pressed="true"]'); if (cur) cur.scrollIntoView({ block: "nearest" });
  back.focus();
}
function closePreview() {
  var pv = document.getElementById("pv");
  if (!pv || pv.hidden) return false;
  pv.hidden = true; pv.textContent = ""; behind(false);
  // 見本を切り替えたあとは、最後に見た出力の場所へ戻る
  if (pvBack && (pvBack.dataset.out !== undefined && !pvBack.classList.contains("sel") || pvBack.className === "see" && !pvBack.closest("tr").classList.contains("sel"))) pvBack = Array.prototype.filter.call(document.querySelectorAll("#d-body button.sel"), function (e) { return e.offsetParent !== null; })[0] || pvBack;
  if (pvBack) pvBack.focus();
  return true;
}
function madeSection(g) {
  var sec = el("div", "made"), head = el("div", "shead"), wrap = el("div", "mtw"), table = el("table", "mt"), hr = el("tr"), body = el("tbody");
  // 狭い幅ではかたまりの縦の並びにするので、表の役割を明示して支援技術に残す
  table.setAttribute("role", "table"); body.setAttribute("role", "rowgroup"); hr.setAttribute("role", "row");
  head.appendChild(el("h3", null, "最終的なアウトプット")); head.appendChild(el("span", null, "使い終えたときに、手元に残るもの。「見本を見る」があるものは、押すと見本が開きます。"));
  ["種類", "名前", "中身", "見本"].forEach(function (t) { var th = el("th", null, t); th.scope = "col"; th.setAttribute("role", "columnheader"); hr.appendChild(th); });
  table.appendChild(el("thead")).appendChild(hr);
  g.finals.forEach(function (x) {
    var k = kindOf(x), tr = el("tr"), kind = el("span", "kline"), name = el("th"), sample = el("td");
    name.scope = "row"; name.setAttribute("role", "rowheader"); tr.setAttribute("role", "row");
    tr.dataset.out = x[1];
    kind.appendChild(icon(k, 22)); kind.appendChild(el("span", "tag", OKIND[k][0])); if (OKIND[k][1]) kind.appendChild(el("span", "how", OKIND[k][1]));
    tr.appendChild(el("td")).appendChild(kind);
    var nb = name.appendChild(pickable(k === "chat" ? "fname" : "fname mono", x[1])); nb.textContent = x[1]; tr.appendChild(name);
    // 名前を押して印を付けるときは、流れと置き場所の行を開く
    nb.addEventListener("click", function () { if (nb.getAttribute("aria-pressed") === "true") ["flow", "place"].forEach(openRow); });
    tr.appendChild(el("td", "fdesc", x[2]));
    if (SAMPLES[x[3]]) { var b = el("button", "see", "見本を見る"); b.type = "button"; b.addEventListener("click", function () { openSample(x); }); sample.appendChild(b); }
    Array.prototype.forEach.call(tr.children, function (c) { if (c.tagName === "TD") c.setAttribute("role", "cell"); });
    sample.setAttribute("role", "cell");
    tr.appendChild(sample); body.appendChild(tr);
  });
  table.appendChild(body); wrap.appendChild(table); sec.appendChild(head); sec.appendChild(wrap); return sec;
}
function flowColumn(g, finals) {
  var col = el("div", "fcol"), head = el("div", "shead"), legend = el("span", "legend"), n = 0;
    LEGEND.forEach(function (l) { var s = el("span"); s.appendChild(icon(l[0], 16)); s.appendChild(document.createTextNode(l[1])); legend.appendChild(s); });
  head.appendChild(legend); col.appendChild(head);
  if (g.after.length) {
    var af = el("div", "after"); af.appendChild(el("span", null, "この前に使うセット"));
    g.after.forEach(function (name) { var b = el("button", "ag", name); b.type = "button"; b.addEventListener("click", function () { D.forEach(function (d2, i2) { d2.goals.forEach(function (g2, j2) { if (g2.name === name) open(i2, j2); }); }); }); af.appendChild(b); });
    col.appendChild(af);
  }
  g.steps.forEach(function (st) {
    var link = el("div", "link");
    if (st.get) { var get = el("div"); get.appendChild(el("b", null, "受け取る")); get.appendChild(document.createTextNode(" " + st.get)); get.title = st.getFull; link.appendChild(get); }
    else if (st.dn) link.appendChild(el("div", null, st.dn));
    if (st.other) { var o = el("div", null, "ほかに受け取る: " + st.other); o.title = "ほかに受け取る: " + st.otherFull; link.appendChild(o); }
    if (link.childNodes.length) col.appendChild(link);
    var card = el("div", "step" + (st.human ? " human" : "") + (st.prep ? " prep" : "")), top = el("div", "stop"), no = el("span", "no"), nm = el("div", "snm");
    if (st.human) no.appendChild(icon("person", 18)); else no.textContent = String(++n);
    nm.appendChild(el("span", "ja", st.human || st.ja)); nm.appendChild(el("span", st.human ? "sid" : "sid mono", st.human ? "使う人の作業" : st.s));
    var it = st.human ? null : ITEM[st.s];
    if (it && it.mark) nm.appendChild(markOf(it));
    if (it && it.licOk) nm.appendChild(okOf(it));
    if (it) { var wk = el("span", "wk"); wk.appendChild(el("span", "tag", "工程")); wk.appendChild(el("span", null, phaseText(it))); nm.appendChild(wk); }
    if (st.prep) { var pt2 = el("span", "prep-t", "共通準備"); pt2.title = "このセットの主な作業ではない。先に済ませる準備"; nm.appendChild(pt2); }
    if (st.only) nm.appendChild(el("span", "on", st.only));
    top.appendChild(no); top.appendChild(nm);
    if (st.fig) { var ga = el("a", "guide", "案内を開く"); ga.href = st.fig; top.appendChild(ga); }
    else if (it && it.url) top.appendChild(srcLinkOf(it));
    card.appendChild(top);
    if (!st.human) card.dataset.id = st.s;
    var ocs = el("div", "ocs"), rank = function (x) { var i = finals.indexOf(x[1]); return i < 0 ? finals.length : i; };
    st.outs.slice().sort(function (a, b) { return rank(a) - rank(b); }).forEach(function (x) {
      var k = kindOf(x), b = pickable("oc", x[1]); b.title = x[2];
      b.appendChild(icon(k, 18)); b.appendChild(el("span", k === "chat" ? null : "mono", k === "chat" ? x[1] : lastPart(x[1])));
      if (finals.indexOf(x[1]) >= 0) b.appendChild(el("span", "done", "最終的なアウトプット"));
      if (SAMPLES[x[3]]) { b.appendChild(sampleMark()); b.addEventListener("click", function () { openSample(x); }); }
      ocs.appendChild(b);
    });
    card.appendChild(ocs); col.appendChild(card);
  });
  return col;
}
// 目的の全部の出力を、ファイルとフォルダは 1 つの木に、チャットは別の欄に並べる。右の札は、出す手順の番号
function placeColumn(g, finals) {
  var col = el("div", "pcol"), top = { kids: [] }, loose = [], chats = [], seen = {}, n = 0;
  function child(node, label, dir) {
    var k = node.kids.filter(function (c) { return c.label === label && c.dir === dir; })[0];
    if (!k) { k = { label: label, dir: dir, kids: [], e: null }; node.kids.push(k); }
    return k;
  }
  g.steps.forEach(function (st) {
    var no = st.human ? "人" : String(++n);
    st.outs.forEach(function (x) {
      var k = kindOf(x), key = (k === "chat" ? "chat:" : "file:") + x[1], e = seen[key];
      if (!e) {
        e = seen[key] = { x: x, nos: [] };
        if (k === "chat") chats.push(e);
        else if (x[1].indexOf("/") < 0) loose.push(e);
        else {
          var p = parts(x[1]), node = top;
          p.forEach(function (label, i) {
            var dir = i < p.length - 1 || k === "folder";
            node = child(node, dir && !/\\/$/.test(label) ? label + "/" : label, dir);
          });
          node.e = e;
        }
      }
      if (e.nos.indexOf(no) < 0) e.nos.push(no);
    });
  });
  var tree = el("div", "tree");
  function fileRow(parent, e, label, depth) {
    var k = kindOf(e.x), b = pickable("prow" + (finals.indexOf(e.x[1]) >= 0 ? " final" : ""), e.x[1]);
    if (k === "folder") b.dataset.dir = "1"; b.dataset.depth = depth;
    b.style.paddingLeft = (8 + depth * 20) + "px"; b.title = e.x[2];
    b.appendChild(icon(k, 18)); b.appendChild(el("span", k === "chat" ? "pn" : "pn mono", label)); if (SAMPLES[e.x[3]]) { b.appendChild(sampleMark()); b.addEventListener("click", function () { openSample(e.x); }); }
    b.appendChild(el("span", "sno", e.nos.join("・")));
    parent.appendChild(b);
  }
  function textRow(label, depth, e) {
    var has = e && SAMPLES[e.x[3]], r = has ? pickable("prow", e.x[1]) : el("div", "prow"); r.style.paddingLeft = (8 + depth * 20) + "px"; r.dataset.dir = "1"; r.dataset.depth = depth;
    if (e) r.dataset.out = e.x[1];
    r.appendChild(icon("folder", 18)); r.appendChild(el("span", "pn mono", label));
    if (has) { r.appendChild(sampleMark()); r.addEventListener("click", function () { openSample(e.x); }); }
    if (e) r.appendChild(el("span", "sno", e.nos.join("・")));
    tree.appendChild(r);
  }
  function draw(node, depth) {
    node.kids.forEach(function (kid) {
      if (!kid.dir) { fileRow(tree, kid.e, kid.label, depth); return; }
      var cur = kid, label = kid.label;
      while (!cur.e && cur.kids.length === 1 && cur.kids[0].dir) { cur = cur.kids[0]; label += cur.label; }
      textRow(label, depth, cur.e); draw(cur, depth + 1);
    });
  }
  draw(top, 0);
  var groups = [];
  loose.forEach(function (e) {
    var pl = e.x[4] || { t: "聞かない", i: "", d: "", p: "" }, key = [pl.t, pl.i, pl.d, pl.p].join("|");
    var gr = groups.filter(function (g2) { return g2.key === key; })[0];
    if (!gr) { gr = { key: key, pl: pl, list: [] }; groups.push(gr); }
    gr.list.push(e);
  });
  groups.forEach(function (gr) {
    var pl = gr.pl, head = el("div", "prow" + (pl.t === "聞かない" ? " warn" : "")); head.style.paddingLeft = "8px"; head.dataset.dir = "1"; head.dataset.depth = 0;
    head.appendChild(icon("folder", 18));
    var text = pl.t === "聞く" ? "ユーザーが決める置き場所(実行のとき「" + pl.i + "」を聞く)"
      : pl.t === "既存を直す" ? "ユーザーが渡した、直す対象(「" + pl.i + "」)"
      : pl.t === "決まった場所" ? pl.p
      : "(・_・;) 置き場所を聞かれません。スキルの設計ミスの疑い";
    head.appendChild(el("span", pl.t === "決まった場所" ? "pn mono" : "pn", text)); tree.appendChild(head);
    if (pl.t === "聞く" && pl.d) tree.appendChild(el("div", "pnote", "答えがないとき: " + pl.d));
    gr.list.forEach(function (e) { fileRow(tree, e, e.x[1], 1); });
  });
    if (tree.childNodes.length) col.appendChild(tree);
  if (chats.length) {
    var box = el("div", "tree"); col.appendChild(el("h4", null, "チャットに出るもの(ファイルに残らない)"));
    chats.forEach(function (e) { fileRow(box, e, e.x[1], 0); });
    col.appendChild(box);
  }
  col.appendChild(el("p", "foot", "右の数字は、出す手順の番号。「人」は使う人の作業。"));
  return { col: col, count: Object.keys(seen).length, rows: col.querySelectorAll(".prow") };
}
// ---- たたむ行。絵は、開いたときの形だけを写し、文字を持たない
function rect(x, y, w, h, fill, extra) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="1.5" fill="' + fill + '"' + (extra || "") + '/>'; }
function picture(label, inner) {
  var box = el("span");
  box.innerHTML = '<svg class="acc-pic" viewBox="0 0 168 104" role="img" aria-label="' + label + '">' + inner + '</svg>';
  return box.firstChild;
}
function flowPic(steps) {
  var n = steps.length, p = Math.min(25, 96 / n), h = p * 0.84, top = (104 - p * n) / 2, s = "";
  if (n > 1) s += '<path d="M20 ' + (top + p / 2) + 'V' + (top + p * (n - 0.5)) + '" stroke="#1F2937" stroke-width="1.5"/>';
  steps.forEach(function (st, i) {
    var y = top + p * i + (p - h) / 2, cy = y + h / 2;
    s += '<g class="u">' + rect(32, y, 126, h, "#E9EDF4") + '<circle cx="20" cy="' + cy + '" r="' + Math.min(5, p * 0.4) + '" fill="#1F2937"/>' + rect(40, y + h * 0.28, 56, Math.min(2.5, h * 0.2), "#4B5563");
    for (var j = 0; j < Math.min(3, st.outs.length); j++) s += rect(102 + j * 18, y + h * 0.5, 14, h * 0.34, "#FFFFFF", ' class="chip"');
    s += '</g>';
  });
  return picture("流れの形の絵", s);
}
function placePic(rows) {
  var n = rows.length, p = Math.min(11, 96 / n), a = Math.min(6, p * 0.7), top = (104 - p * n) / 2, s = "";
  Array.prototype.forEach.call(rows, function (r, i) {
    var x = 12 + Number(r.dataset.depth) * 10, y = top + p * i + p / 2, dir = r.dataset.dir === "1";
    s += '<g class="u">' + rect(x, y - a / 2, a, a, dir ? "#FCE7D2" : "#FFFFFF", ' stroke="' + (dir ? "#7A3410" : "#6B7280") + '" stroke-width=".8"');
    s += rect(x + 10, y - (dir ? 1.25 : 0.6), dir ? 74 : 56, dir ? 2.5 : 1.2, dir ? "#1F2937" : "#6B7280");
    if (!dir) s += '<circle cx="152" cy="' + y + '" r="' + Math.min(2.5, p * 0.3) + '" fill="#6B7280"/>';
    s += '</g>';
  });
  return picture("置き場所の形の絵", s);
}
function rulesPic(n) {
  var s = "", m = Math.min(3, n), w = Math.min(84, (150 - 6 * m) / m), left = m === 1 ? 24 : (168 - (m * (w + 6) - 6)) / 2;
  for (var i = 0; i < m; i++) {
    var x = left + i * (w + 6), l = w - 12;
    s += '<g class="u">' + rect(x, 12, w, 80, "#E9EDF4") + rect(x + 6, 20, l * 0.4, 4, "#6B7280") + rect(x + 6, 34, l * 0.85, 3, "#1F2937") + rect(x + 6, 46, l, 1.2, "#6B7280") + rect(x + 6, 54, l, 1.2, "#6B7280") + rect(x + 6, 62, l, 1.2, "#6B7280") + rect(x + 6, 70, l, 1.2, "#6B7280") + rect(x + 6, 78, l * 0.7, 1.2, "#6B7280") + '</g>';
  }
  return picture("守る規約の形の絵", s);
}
function setRow(sec, on) { sec.querySelector(".acc-h").setAttribute("aria-expanded", String(on)); sec.querySelector(".acc-b").hidden = !on; }
function openRow(key) { var sec = document.querySelector('#d-body .acc[data-row="' + key + '"]'); if (sec) setRow(sec, true); }
function accRow(key, pic, name, count, desc, content) {
  var sec = el("section", "acc"), h = el("h3"), b = el("button", "acc-h"), tx = el("span", "acc-tx"), nm = el("span", "acc-nm", name), d = el("span", "acc-d", desc), body = el("div", "acc-b");
  sec.dataset.row = key; b.type = "button"; body.id = "acc-" + key; b.setAttribute("aria-controls", body.id);
  nm.appendChild(document.createTextNode(" ")); nm.appendChild(el("span", "acc-n", count)); d.title = desc;
  tx.appendChild(nm); tx.appendChild(d); b.appendChild(pic); b.appendChild(tx); h.appendChild(b);
  body.appendChild(content); sec.appendChild(h); sec.appendChild(body); setRow(sec, false);
  b.addEventListener("click", function () { setRow(sec, body.hidden); });
  return sec;
}
// 詳細の画面の上の部分: 小さい絵と、関連するスキルと規約
function topSection(g, fromId) {
  var box = el("div", "gp-head"), top = el("div", "gp-top" + (g.pic || g.video ? "" : " nopic")), rel = el("div", "gp-rel");
  if (g.pic || g.video) {
    var big = el("button", "gp-big"); big.type = "button"; big.setAttribute("aria-label", g.name + (g.video ? "の動画を開く(" + g.video.seconds + " 秒)" : "の絵を大きく開く"));
    if (g.video) videoBody(big, g); else zoomBody(big, g);
    big.addEventListener("click", function () {
      var movie = g.video ? videoEl(g) : null;
      openBig(g, big, movie);
      if (movie) movie.play().catch(function () {});
    });
    top.appendChild(big);
  }
  var skills = g.steps.filter(function (s) { return !s.human; }), at = skills.map(function (s) { return s.s; }).indexOf(fromId);
  [["関連するスキル", skills], ["関連する規約", g.rules.map(function (r) { return r.ja; })]].forEach(function (p) {
    var sk = p[0] === "関連するスキル", sec = el("div"), ul = el("ul", sk ? "sk" : ""), h = sec.appendChild(el("h3", null, p[0]));
    if (sk && p[1].length) h.appendChild(el("small", null, "番号は、流れの順"));
    (p[1].length ? p[1] : ["なし"]).forEach(function (n, i) {
      var li = el("li");
      if (!p[1].length) li.textContent = n;
      else if (sk) { li.appendChild(el("span", "rno", String(i + 1))); var nm = li.appendChild(el("span", "rnm")); nm.appendChild(el("span", "rja", n.ja)); nm.appendChild(el("code", "rid", n.s)); if (i === at) li.className = "from"; }
      else { li.appendChild(el("span", "kt kind-rule", "規約")); li.appendChild(el("span", null, n)); }
      ul.appendChild(li);
    });
    sec.appendChild(ul); rel.appendChild(sec);
  });
  top.appendChild(rel); box.appendChild(top);
  return box;
}
// 工程の一覧から開いたときの帯。N は「流れ」に出る番号(使う人の作業は数えない)
function fromBand(g, item) {
  var n = g.steps.filter(function (s) { return !s.human; }).map(function (s) { return s.s; }).indexOf(item.id) + 1;
  var box = el("div", "from-band"), p = el("p", null, item.phase === "*" ? "「全工程で使う物」の" : "工程「" + item.phase + "」の");
  p.appendChild(el("b", null, "「" + ITEM[item.id].ja + "」"));
  if (n) { p.appendChild(document.createTextNode("から開きました。このセットの ")); p.appendChild(el("b", null, n + " 番目")); p.appendChild(document.createTextNode("の手順で使います。")); }
  else p.appendChild(document.createTextNode("から開きました。このセットで守る規約です。"));
  var go = el("button", null, n ? n + " 番目の手順へ進む" : "守る規約へ進む"); go.type = "button";
  go.addEventListener("click", function () {
    var hit = Array.prototype.filter.call(document.querySelectorAll(n ? "#d-body .step" : "#d-body .rule"), function (e) { return e.dataset.id === item.id; })[0];
    if (hit) { setRow(hit.closest(".acc"), true); hit.classList.add("hit"); hit.scrollIntoView({ block: "nearest" }); }
  });
  box.appendChild(p); box.appendChild(go); return box;
}
// ---- セットを自分の PC に入れる欄 ----
// スマホとタブレットでは Claude Code にスキルを入れられないので、PC へ送るリンクを出す
var MOBILE = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || /Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1;
var osWin = /Win/.test(navigator.platform), barWatch = null;
function copyBtn(cls, ic, label, text) {
  var b = el("button", cls), t = el("span", null, label), timer; b.type = "button"; t.setAttribute("aria-live", "polite");
  b.appendChild(icon(ic, 18)); b.appendChild(t);
  var say = function (s) { t.textContent = s; clearTimeout(timer); timer = setTimeout(function () { t.textContent = label; }, 2000); };
  b.addEventListener("click", function () {
    if (!navigator.clipboard) { say("コピーできません"); return; }
    navigator.clipboard.writeText(text).then(function () { say("コピーしました"); }, function () { say("コピーできません"); });
  });
  return b;
}
function getStep(n, title, parts) {
  var li = el("li"), box = el("div", "g-in"); li.appendChild(el("span", "g-no", String(n)));
  box.appendChild(el("h5", null, title));
  parts.forEach(function (p) { box.appendChild(typeof p === "string" ? el("p", null, p) : p); });
  li.appendChild(box); return li;
}
function codeLine(text) { var d = el("div", "g-cmd"); d.appendChild(el("code", "mono", text)); d.appendChild(copyBtn("gbtn", "copy", "コピー", text)); return d; }
function getLink(cls, ic, label, href) {
  var row = el("div", "get-row"), a = el("a", cls); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; a.appendChild(icon(ic, 18)); a.appendChild(document.createTextNode(label));
  row.appendChild(a); return row;
}
function sizeText(n) { return n < 100000 ? Math.ceil(n / 1000) + " KB" : (n / 1e6).toFixed(1) + " MB"; }
// 選んだセットの部品をまとめた zip の中身。goals の部品のうち、同じ部品は 1 回だけ数える
function zipOf(goals, kinds) {
  var p = ZIP_ASSEMBLE.plan(goals.map(function (g) { return Z.sets[g.name]; }).filter(Boolean), kinds);
  p.size = p.parts.reduce(function (n, x) { return n + Z.parts[x[0]][0]; }, 0);
  p.skills = p.parts.filter(function (x) { return x[0].indexOf("skill-") === 0 && x[2] === "スキル"; }).length;
  return p;
}
var KINDS = ["スキル", "一式", "規約"];
// 部品を読んで 1 つの zip に組み立て、保存する
function zipBtn(p, label) {
  var row = el("div", "get-row"), b = el("button", "gbtn go"), say = el("p", null, p.name + ".zip"); b.type = "button"; say.setAttribute("role", "status");
  b.appendChild(icon("get", 18)); b.appendChild(document.createTextNode(label));
  b.addEventListener("click", function () {
    b.disabled = true; say.textContent = "zip を作っています。";
    ZIP_ASSEMBLE.fetchZip(p, "downloads/parts/", Z.parts).then(function (z) { ZIP_ASSEMBLE.save(z, p.name + ".zip"); say.textContent = p.name + ".zip"; }, function () { say.textContent = "ファイルを読めませんでした。ネットのつながりを確かめて、もう一度ボタンを押してください。"; }).then(function () { b.disabled = false; });
  });
  row.appendChild(b); row.appendChild(say); return row;
}
// 札、名前、説明、手順を持つ 1 枚。スマホとタブレットでは入れられないので、手順を出さない
function getCard(tag, name, texts, steps) {
  var c = el("section", "g-card"), ol = el("ol"); c.appendChild(tag); c.appendChild(el("h4", null, name));
  texts.forEach(function (x) { c.appendChild(el("p", null, x)); });
  if (!MOBILE) { steps.forEach(function (s, i) { ol.appendChild(getStep(i + 1, s[0], s.slice(1))); }); c.appendChild(ol); }
  return c;
}
// goals のスキル、フォルダの一式、規約は、1 つの zip にまとめる。公式のプラグインは、別々の 1 枚に分ける。kinds は、zip に入れる物の種類
function getSection(goals, kinds) {
  var one = goals.length === 1 ? goals[0] : null, full = zipOf(goals, KINDS), p = zipOf(goals, kinds || KINDS), sec = el("section", "get"), head = el("div", "get-h"), h = el("h3", null, one ? getName(one) + "を自分の PC に入れる" : "まとめて自分の PC に入れる"), grid = el("div", "g-cards"), inside = [];
  var folder = goals.filter(function (g) { return g.set && g.set.folder; })[0], plugins = [], rules = [], always = true, left = 0;
  goals.forEach(function (g) {
    g.plugins.forEach(function (x) { if (!plugins.some(function (y) { return y.id === x.id; })) plugins.push(x); });
    if (g.ruleGet) { always = always && g.ruleGet.always; g.ruleGet.ja.forEach(function (n) { if (rules.indexOf(n) < 0) rules.push(n); }); }
    left += g.left;
  });
  var term = (osWin ? "「PowerShell」" : "「ターミナル」") + "を開き、次の 1 行を貼り付けて実行します。", on = function (k) { return p.has.indexOf(k) >= 0; };
  var redraw = function (k, find) { var next = getSection(goals, k); sec.replaceWith(next); if (one) watchBar(next); var f = next.querySelector(find); if (f) f.focus({ preventScroll: true }); };
  h.tabIndex = -1; h.id = "get-h"; sec.setAttribute("aria-labelledby", "get-h"); head.appendChild(h); sec.appendChild(head);
  if (full.skills) inside.push("スキル " + full.skills + " 本");
  if (folder) inside.push("スキル " + folder.set.n + " 本、規約 " + folder.set.rules + " 本、hook、画面の入ったフォルダの一式");
  if (plugins.length) inside.push("公式のプラグイン " + plugins.length + " つ");
  if (rules.length) inside.push("規約 " + rules.length + " 本");
  head.appendChild(el("p", null, (left ? "ここから入れられるのは、" + inside.join("と") + "です。スキル " + left + " 本は、まだ配っていません。" : "中身は、" + inside.join("と") + "です。") + (MOBILE ? "Claude Code のある PC に入れて使います。スマホからは、リンクを PC に送ってください。" : "")));
  if (MOBILE) head.appendChild(copyBtn("gbtn go", "link", "リンクをコピー", location.href.split("#")[0] + "#" + encodeURIComponent(one ? "セット=" + one.name : pickHash())));
  else if (full.has.length) {
    var os = el("div", "g-os"); os.setAttribute("role", "group"); os.setAttribute("aria-label", "PC の種類");
    [["Mac", false], ["Windows", true]].forEach(function (o, i) {
      var b = el("button", null, o[0]); b.type = "button"; b.setAttribute("aria-pressed", String(osWin === o[1]));
      b.addEventListener("click", function () { osWin = o[1]; redraw(kinds, ".g-os button:nth-child(" + (i + 1) + ")"); }); os.appendChild(b);
    });
    head.appendChild(os);
  }
  if (full.has.length) {
    var name = [on("スキル") ? "スキル " + p.skills + " 本" : "", on("一式") ? "フォルダの一式" : "", on("規約") ? "規約 " + rules.length + " 本" : ""].filter(Boolean).join("と"), tags = el("div", "lg-tags");
    p.has.forEach(function (k) { tags.appendChild(el("span", "kt " + (k === "規約" ? "kind-rule" : "kind-skill"), k)); });
    var texts = [on("規約") ? "規約: " + rules.join("、") : "", one && one.set ? "先に要るもの: " + one.set.needs : ""].filter(Boolean), steps = [
      ["zip を保存する(" + sizeText(p.size) + ")", zipBtn(p, name + "をダウンロード")],
      ["zip の中身を置く", term, codeLine(ZIP_ASSEMBLE.command(p.name, p.has, osWin))]];
    if (on("スキル")) steps[1].push("スキルは、~/.claude/skills/${KIT} に入ります。ほかのセットのスキルも同じフォルダに入るので、このフォルダを消すと、すべて消えます。");
    if (on("規約")) steps[1].push("規約は、~/.claude/rules に入り、" + (always ? "どのプロジェクトでも、自動で読み込まれます。" : "規約ごとに決まった場面で、自動で読み込まれます。"));
    if (on("一式")) { steps[1].push("一式は、ホームのフォルダの " + folder.set.name + " に入ります。検査用の部品も、このフォルダの中に入ります。"); steps.push(["置いたフォルダで Claude Code を起動して、作りたいスキルを送る", codeLine(folder.set.open), codeLine(folder.set.ask)]); }
    var asks = goals.filter(function (g) { return g.set && !g.set.folder; });
    if (on("スキル")) {
      var box = el("div", "g-asks"); asks.forEach(function (g) { if (!one) box.appendChild(el("p", null, setName(g))); box.appendChild(codeLine(g.set.ask)); });
      steps.push(["Claude Code を開き直して、最初の依頼を送る", "フォルダの名前は、自分のプロジェクトに合わせて直してください。", box]);
    } else if (on("規約")) steps.push(["Claude Code を開き直す"]);
    var card = getCard(tags, name, texts, steps);
    if (full.has.length > 1 && !MOBILE) {
      var fs = el("fieldset", "g-kinds"); fs.appendChild(el("legend", null, "zip に入れる物"));
      full.has.forEach(function (k) {
        var l = el("label"), c = document.createElement("input"); c.type = "checkbox"; c.checked = on(k); c.value = k; c.disabled = on(k) && p.has.length === 1; l.appendChild(c); l.appendChild(document.createTextNode(k)); fs.appendChild(l);
        c.addEventListener("change", function () { redraw(KINDS.filter(function (x) { return x === k ? c.checked : on(x); }), '.g-kinds input[value="' + k + '"]'); });
      });
      card.insertBefore(fs, card.querySelector("ol"));
    }
    grid.appendChild(card);
  }
  plugins.forEach(function (x) {
    var c = getCard(el("span", "mk mark-official", "公式"), x.id, [x.ja + "ための、Anthropic の公式のプラグインです。"], [
      ["公式のページで中身を見る", getLink("gbtn", "out", "公式のページを開く", x.url)],
      ["プラグインを入れる", "Claude Code を開き、次の 1 行を貼り付けて実行します。", codeLine(x.install)]]);
    if (MOBILE) c.appendChild(getLink("gbtn", "out", "公式のページを開く", x.url));
    grid.appendChild(c);
  });
  sec.appendChild(grid); return sec;
}
// ---- 選んだセットをまとめて入れる ----
// 選んだセットの名前は、URL の #選択=<名前>&選択=<名前> に置く。開き直しても、送った先でも、同じ選択になる
function hashValues(key) {
  var want = ""; try { want = decodeURIComponent(location.hash.slice(1)); } catch (e) { want = ""; }
  return want.split("&").filter(function (x) { return x.indexOf(key + "=") === 0; }).map(function (x) { return x.slice(key.length + 1); });
}
function pickedGoals() { var a = []; D.forEach(function (d) { d.goals.forEach(function (g) { if (picked.indexOf(g.name) >= 0) a.push(g); }); }); return a; }
function pickHash() { return pickedGoals().map(function (g) { return "選択=" + g.name; }).join("&"); }
function pick(name, yes) {
  picked = picked.filter(function (n) { return n !== name; }); if (yes) picked.push(name);
  history.replaceState(null, "", picked.length ? "#" + encodeURIComponent(pickHash()) : location.pathname + location.search);
  pickBar();
}
function pickBar() {
  var bar = document.getElementById("pickbar"), goals = pickedGoals(), p = zipOf(goals, KINDS), t = el("p");
  bar.textContent = ""; bar.hidden = !goals.length; document.body.classList.toggle("picking", !!goals.length);
  if (!goals.length) return;
  t.setAttribute("role", "status"); t.appendChild(el("b", null, "セットを " + goals.length + " 件選んでいます。")); t.appendChild(el("span", null, [p.skills ? "スキル " + p.skills + " 本" : "", p.has.indexOf("一式") >= 0 ? "フォルダの一式" : "", p.size ? "zip " + sizeText(p.size) : ""].filter(Boolean).join("、")));
  var clear = el("button", "gbtn", "選択を解除"), go = el("button", "gbtn go"); clear.type = go.type = "button"; go.id = "pick-go"; go.setAttribute("aria-haspopup", "dialog");
  go.appendChild(icon("box", 18)); go.appendChild(document.createTextNode("まとめて入れる"));
  clear.addEventListener("click", function () { picked = []; pick("", false); render(); document.getElementById("q").focus(); });
  go.addEventListener("click", openPicked);
  bar.appendChild(t); bar.appendChild(clear); bar.appendChild(go);
}
function openPicked() {
  var goals = pickedGoals(), body = document.getElementById("d-body"), ul = el("ul", "picks");
  closePreview(); curGoal = null; document.getElementById("save").hidden = true; setBar(null); setMulti(0, 0, null);
  document.getElementById("d-name").textContent = "選んだセット";
  document.getElementById("d-line").textContent = ""; document.getElementById("d-count").textContent = goals.length + " 件";
  body.textContent = "";
  goals.forEach(function (g) {
    var li = el("li"), tx = el("div"), b = el("button", "gbtn", "選択から外す"); b.type = "button"; b.setAttribute("aria-label", setName(g) + "を選択から外す");
    tx.appendChild(el("b", null, g.name)); tx.appendChild(el("span", null, "先に要るもの: " + (g.set ? g.set.needs : "Claude Code"))); li.appendChild(tx); li.appendChild(b); ul.appendChild(li);
    b.addEventListener("click", function () { pick(g.name, false); render(); if (picked.length) openPicked(); else shut(); });
  });
  body.appendChild(ul); body.appendChild(getSection(goals));
  lastCard = document.getElementById("pick-go");
  document.getElementById("ov").hidden = false; body.scrollTop = 0; document.getElementById("close").focus({ preventScroll: true });
}
// 下の帯は、入れる欄が見えている間は隠す
function watchBar(sec) {
  var bar = document.getElementById("getbar");
  if (barWatch) barWatch.disconnect();
  barWatch = new IntersectionObserver(function (es) { bar.hidden = es[es.length - 1].isIntersecting; }, { root: document.getElementById("d-body"), rootMargin: "0px 0px -80px 0px" });
  barWatch.observe(sec);
}
function setBar(g) {
  var bar = document.getElementById("getbar"), s = g && g.set;
  if (barWatch) { barWatch.disconnect(); barWatch = null; }
  bar.textContent = ""; bar.hidden = true;
  if (!g || !canGet(g) || MOBILE) return;
  var i = el("span", "gb-i"), p = el("p"), b = el("button", "gbtn"); i.appendChild(icon("box", 24));
  p.appendChild(el("b", null, getName(g) + "は、自分の PC に入れられます。")); p.appendChild(el("span", null, "先に要るもの: " + (s ? s.needs : "Claude Code")));
  b.type = "button"; b.appendChild(icon("down", 18)); b.appendChild(document.createTextNode("入れ方へ進む"));
  b.addEventListener("click", function () { var h = document.getElementById("get-h"); h.closest(".get").scrollIntoView({ block: "start" }); h.focus({ preventScroll: true }); });
  bar.appendChild(i); bar.appendChild(p); bar.appendChild(b); bar.hidden = false;
}
function open(di, gi, item) {
  var g = D[di].goals[gi], body = document.getElementById("d-body");
  closePreview();
  curGoal = g; document.getElementById("save").hidden = false;
  setMulti(di, gi, item);
  document.getElementById("d-name").textContent = g.name;
  document.getElementById("d-line").textContent = g.line;
  document.getElementById("d-count").textContent = setName(g) + "(" + counts(g, true) + ")";
  body.textContent = "";
  if (item) body.appendChild(fromBand(g, item));
  body.appendChild(topSection(g, item && item.id));
  var accs = el("div", "accs");
  if (g.steps.length) {
    var finals = g.finals.map(function (x) { return x[1]; });
    body.appendChild(madeSection(g));
    accs.appendChild(accRow("flow", flowPic(g.steps), "流れ", g.steps.length + " 手順", "スキルを使う順と、手順ごとの出力、次へ渡すもの", flowColumn(g, finals)));
    var place = placeColumn(g, finals);
    if (place.count) accs.appendChild(accRow("place", placePic(place.rows), "置き場所", "出力 " + place.count + " 件", "出力が、どのフォルダに、どの名前で置かれるか", place.col));
  } else {
    body.appendChild(el("p", "nosteps", "このセットは、スキルを使いません。下の規約を守ります。"));
  }
  if (g.rules.length) {
    var rs = el("div", "rules"), rg = el("div", "rgrid");
    rs.appendChild(el("p", "note", g.rulesNote));
    g.rules.forEach(function (r) {
      var c = el("div", "rule"); c.dataset.id = r.name;
      c.appendChild(el("span", "tag", r.src)); c.appendChild(el("span", "ja", r.ja)); c.appendChild(el("span", "en mono", r.name));
      c.appendChild(el("span", "ln", r.line)); c.appendChild(el("span", "wh", "読み込まれる場面: " + r.when));
      r.docs.forEach(function (p) { var a = el("a", null, "規約の md を開く(" + p.split("/").pop() + ")"); a.href = p; c.appendChild(a); });
      (r.guides || []).forEach(function (p) { var a = el("a", null, "案内を開く(" + (r.guides.length > 1 ? p.split("/").slice(-2).join("/") : "guide.html") + ")"); a.href = p; a.target = "_blank"; a.rel = "noopener"; c.appendChild(a); });
      rg.appendChild(c);
    });
    rs.appendChild(rg);
    accs.appendChild(accRow("rules", rulesPic(g.rules.length), "守る規約", g.rules.length + " 本", "このセットを使うときに守る決まり", rs));
  }
  if (accs.children.length) body.appendChild(accs);
  setBar(g);
  body.appendChild(classSection(g, EXPORTED ? "" : D[di].name));
  if (canGet(g)) { var get = getSection([g]); body.appendChild(get); }
  if (!EXPORTED) { var end = el("div", "save-end"), sv = el("button", "ag save"); sv.type = "button"; sv.appendChild(icon("txt", 18)); sv.appendChild(document.createTextNode("この説明を保存")); sv.addEventListener("click", saveGoal); end.appendChild(sv); body.appendChild(end); }
  // 行が 1 つだけの目的と、保存した HTML は、開いて出す
  if (accs.children.length === 1 || EXPORTED) Array.prototype.forEach.call(accs.children, function (sec) { setRow(sec, true); });
  document.getElementById("ov").hidden = false;
  body.scrollTop = 0;
  if (canGet(g) && !MOBILE) watchBar(get);
  document.getElementById("close").focus({ preventScroll: true });
}
// 開いている目的のモーダルだけを持つ HTML を作って保存する。保存先で使えないリンクと、ほかの目的へのボタンは外す
var EXPORTED = document.documentElement.hasAttribute("data-export");
function saveGoal() {
  var g = JSON.parse(JSON.stringify(curGoal)), used = {};
  // 保存した HTML は 1 つのファイルなので、動画の代わりに目的の絵を出す
  g.after = []; g.set = null; g.plugins = []; g.ruleGet = null; delete g.video;
  g.rules.forEach(function (r) { r.docs = []; r.guides = []; });
  g.steps.forEach(function (st) { st.fig = ""; st.outs.forEach(function (y) { if (SAMPLES[y[3]]) used[y[3]] = SAMPLES[y[3]]; }); });
  var page = document.documentElement.cloneNode(true), find = function (q) { return page.querySelector(q); };
  var json = function (v) { return JSON.stringify(v).replace(/</g, "\\\\u003c"); };
  page.setAttribute("data-export", "");
  find("title").textContent = g.name;
  page.querySelectorAll('link[href*="fonts.g"]').forEach(function (e) { e.remove(); });
  ["#domains", "#filters", "#rail", "#phase-body", "#d-body", "#d-multi", "#getbar", "#pickbar"].forEach(function (q) { find(q).textContent = ""; });
  find("#pickbar").setAttribute("hidden", ""); find("body").classList.remove("picking"); find("#zips").textContent = "{}";
  if (find("#pv")) find("#pv").remove();
  find("#big").setAttribute("hidden", ""); find("#big-body").textContent = ""; find(".dlg").removeAttribute("inert");
  page.querySelectorAll("#scenes symbol").forEach(function (e) { if (e.id !== g.pic) e.remove(); });
  find("#data").textContent = json([{ name: "", goals: [g] }]);
  // 工程から探すの物は、この目的のスキルの分だけを残す
  var work = JSON.parse(JSON.stringify(W)), mine = names(g).map(function (p) { return p[1]; });
  work.items = work.items.filter(function (it) { return mine.indexOf(it.id) >= 0; });
  find("#work").textContent = json(work);
  find("#scrim").removeAttribute("aria-label"); find("#scrim").setAttribute("aria-hidden", "true");
  find("#samples").textContent = json(used);
  var a = el("a"), url = URL.createObjectURL(new Blob(["<!doctype html>\\n" + page.outerHTML], { type: "text/html" }));
  a.href = url; a.download = g.name.replace(/[\\\\/:*?"<>|]/g, "_") + ".html";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}
function shut() { if (EXPORTED) return; closeBig(); closePreview(); document.getElementById("ov").hidden = true; if (lastCard && document.contains(lastCard)) lastCard.focus(); }
document.getElementById("q").addEventListener("input", render);
document.getElementById("sw-goal").addEventListener("click", function () { mode = "goal"; render(); });
document.getElementById("sw-phase").addEventListener("click", function () { mode = "phase"; render(); });
document.querySelectorAll("[data-ph]").forEach(function (b) {
  b.addEventListener("click", function () {
    pickPhase(b.dataset.ph);
    // 図の箱を押すと図が隠れるので、帯の同じ工程にフォーカスを移す
    Array.prototype.forEach.call(document.querySelectorAll(".band .pb"), function (x) { if (x.dataset.ph === phase) x.focus({ preventScroll: true }); });
  });
});
document.querySelectorAll(".vmap .pb, .allrow .pb").forEach(function (b) {
  b.addEventListener("mouseenter", function () { setHover(b.dataset.ph); });
  b.addEventListener("mouseleave", function () { setHover(null); });
  b.addEventListener("focus", function () { if (document.documentElement.classList.contains("kb")) setHover(b.dataset.ph); });
  b.addEventListener("blur", function () { setHover(null); });
});
document.getElementById("mapopen").addEventListener("click", function () { mapOpen = true; render(); document.getElementById("fold").focus({ preventScroll: true }); });
document.getElementById("fold").addEventListener("click", function () { mapOpen = false; render(); document.getElementById("mapopen").focus({ preventScroll: true }); });
document.getElementById("ph-sel").addEventListener("change", function () { pickPhase(this.value || null); });
document.getElementById("close").addEventListener("click", shut);
document.getElementById("save").addEventListener("click", saveGoal);
document.getElementById("scrim").addEventListener("click", shut);
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !closeBig() && !document.getElementById("ov").hidden && !closePreview()) shut(); });
document.getElementById("big-close").addEventListener("click", closeBig);
document.getElementById("big-scrim").addEventListener("click", closeBig);
window.addEventListener("resize", function () { if (!document.getElementById("big").hidden) bigHint(); });
${read(path.join(root, "scripts/facet-ui.js"))}
if (!EXPORTED) fltRead();
if (!EXPORTED) picked = hashValues("選択").filter(function (n) { return D.some(function (d) { return d.goals.some(function (g) { return g.name === n && canGet(g); }); }); });
render();
if (EXPORTED) open(0, 0);
else {
  pickBar();
  // 「リンクをコピー」のリンク(#セット=<名前>。前に送られたリンクは #目的=<名前>)で開いたときは、その目的を開く
  var want = hashValues("セット").concat(hashValues("目的"))[0];
  D.forEach(function (d, i) { d.goals.forEach(function (g, j) { if (want && (want === g.name || want === g.id)) { if (g.ext) openTool(i, j); else open(i, j); } }); });
}
</script>
</body>
</html>
`;

// ---- 書く、または確かめる ----
if (warnings.length) console.log(`注意 ${warnings.length} 件(止めない):\n` + uniq(warnings).join("\n"));
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
const outFile = path.join(payload, OUT_LIST);
if (process.argv.includes("--check")) {
  if (!fs.existsSync(outFile) || read(outFile) !== htmlList) { console.error(`payload/${OUT_LIST} が古いです。\nnode scripts/build-skill-catalog.mjs で作り直してください。`); process.exit(1); }
  console.log(`payload/${OUT_LIST} は最新です。`);
} else {
  fs.writeFileSync(outFile, htmlList);
  console.log(`payload/${OUT_LIST}(目的 ${nGoals}、外部ツール ${facets.tools.length}、規約 ${shownRules.size}、スキル ${[...shownSkills].filter((n) => skillInfo[n]).length}、公式の物 ${[...shownSkills].filter((n) => !skillInfo[n]).length}、工程の物 ${pageItems.length})を書きました。`);
}
