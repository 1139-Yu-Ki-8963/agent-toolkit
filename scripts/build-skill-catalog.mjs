#!/usr/bin/env node
// payload/ の SKILL.md と規約の md と scripts/skill-catalog.json から、次の 2 つの HTML を作る。
//   payload/Web開発の工程とスキル.html: Web 開発の 9 工程の行に、使う規約とスキルと未作成の物を並べる
//   payload/スキルと規約の一覧.html: 目的(scripts/skill-goals.json)ごとに、使うスキルの流れと出力と守る規約を並べる
// 使い方: node scripts/build-skill-catalog.mjs [--check]
//   --check: 書かずに、次のどれかに当たれば終了コード 1 で止まる
//     1. 2 つの HTML のどちらかが、今の payload と skill-catalog.json から作ったものと違う
//     2. 配布フォルダの SKILL.md を持つスキルと、skill-catalog.json の folders の skills が 1 対 1 で合わない
//     3. 配布フォルダの規約の md(template を含むパスを除く)と、folders の rules の docs が 1 対 1 で合わない。または、規則を 1 つも取り出せない規約がある
//     4. web の band と rows が指す項目が items にない。rows の数が phases の数と違う。src が 5 つの出どころのどれでもない。または、出どころが「自作」の項目が payload にない
//     5. web の band と rows が指す項目の view(観点)が、空か、web の views にない語を持つ。または、items にあるのに band にも rows にも置いていない項目がある
//     6. skill-goals.json の excludeFolders のほかの配布フォルダのスキルか規約が、どの目的にもない。または、目的が指すスキル、規約、出力が、folders か skill-goals.json にない
//   folders にない配布フォルダが payload に増えても、検知しない。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const payload = path.join(root, "payload");
const conf = JSON.parse(fs.readFileSync(path.join(root, "scripts/skill-catalog.json"), "utf8"));
const OUT_WEB = "Web開発の工程とスキル.html";
const OUT_LIST = "スキルと規約の一覧.html";
// 各スキルの説明の図。スキルのフォルダに guide.html があればそれを指し、なければ、新しい形に移す前のスキルが references/ に持つ図を指す。
const GUIDE = "guide.html";
const MINDMAP = "references/スキルの構成.html";
const SRC = { 自作: "j", 本体: "h", 公式: "k", 補助: "s", 未作成: "m" };
const ORDER = Object.keys(SRC);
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
  const docsOnDisk = ruleDocs.filter((p) => !/template/i.test(p)).sort();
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

// ---- ① Web 開発の工程とスキル ----
const W = conf.web;
const useIds = [...W.band, ...W.rows.flat()];
useIds.filter((id) => !W.items[id]).forEach((id) => errors.push(`web の band か rows の ${id} が、web の items にありません。`));
if (W.rows.length !== conf.phases.length) errors.push(`web の rows の数(${W.rows.length})が、phases の数(${conf.phases.length})と違います。`);
Object.entries(W.items).forEach(([id, it]) => {
  if (!SRC[it.src]) errors.push(`web の items の ${id} の src「${it.src}」は、${ORDER.join("、")} のどれでもありません。`);
  if (it.src === "自作" && !(it.kind === "規約" ? ruleInfo[id] : skillInfo[id])) errors.push(`web の items の ${id} は「自作」ですが、payload の${it.kind}にありません。`);
});

W.rows.flat().forEach((id) => { if (W.items[id] && !W.cats.includes(W.items[id].cat)) errors.push(`web の items の ${id} の cat「${W.items[id].cat}」は、web の cats のどれでもありません。`); });
useIds.forEach((id) => { const it = W.items[id]; if (it && (!Array.isArray(it.view) || !it.view.length || it.view.some((v) => !W.views.includes(v)))) errors.push(`web の items の ${id} の view は、${W.views.join("、")} から 1 つ以上を持つ配列にしてください。`); });
Object.keys(W.items).filter((id) => !useIds.includes(id)).forEach((id) => errors.push(`web の items の ${id} が、band にも rows にも置かれていません。`));
const viewOf = (id) => W.views.filter((v) => (W.items[id].view || []).includes(v));
// 段の説明は、段の中の項目の観点から作る。観点ごとに、使える物の数と、未作成を含む全体の数を出す。
const viewNote = (m) => W.views.map((v) => { const h = m.filter((id) => viewOf(id).includes(v)); return h.length ? `${v} ${h.filter((id) => W.items[id].src !== "未作成").length}/${h.length}` : ""; }).filter(Boolean).join("、");
const where = {};
W.band.forEach((id) => { where[id] = ["全工程"]; });
W.rows.forEach((ids, i) => ids.forEach((id) => { (where[id] = where[id] || []).push(conf.phases[i]); }));
const detail = {};
Object.entries(W.items).forEach(([id, it]) => {
  const mine = it.src === "自作" ? (it.kind === "規約" ? ruleInfo[id] : skillInfo[id]) : null;
  const full = it.desc || (mine ? (it.kind === "規約" ? mine.about : mine.desc) : "");
  const short = shortDesc(full);
  detail[id] = {
    kind: it.kind, src: it.src, ja: it.ja || id, en: it.src === "未作成" ? "" : id,
    desc: short, full: short === full ? "" : full,
    where: (where[id] || []).join("、"),
    view: viewOf(id).join("、"),
    locLabel: it.src === "自作" || it.src === "未作成" ? "場所" : "入れ方",
    loc: mine ? mine.loc : it.src === "本体" ? "最初から入っている" : it.src === "未作成" ? "" : `/plugin install ${id}@claude-plugins-official`,
    note: it.note || "",
    fig: mine && mine.fig ? mine.fig : "",
  };
});
const sortItems = (ids) => [...new Set(ids)].filter((id) => W.items[id]).sort((a, b) => W.views.indexOf(viewOf(a)[0]) - W.views.indexOf(viewOf(b)[0]) || ORDER.indexOf(W.items[a].src) - ORDER.indexOf(W.items[b].src));
const count = (ids) => { const u = [...new Set(ids)].filter((id) => W.items[id]); const miss = u.filter((id) => W.items[id].src === "未作成").length; return { use: u.length - miss, miss }; };
const FIRST = "designing-black-box-test-cases";
const card = (id) => {
  const it = W.items[id], d = detail[id];
  const kd = `<span class="mk ${it.kind === "規約" ? (it.src === "未作成" ? "mk-rm" : "mk-r") : "mk-sk"}">${esc(it.kind)}</span>`;
  const sr = it.src === "自作" ? "" : `<span class="mk mk-${SRC[it.src]}">${esc(it.src)}</span>`;
  return `<button type="button" class="card s-${SRC[it.src]}" data-id="${esc(id)}" aria-pressed="${id === FIRST}"><span class="tg">${kd}${sr}<span class="vw">${esc(viewOf(id).join("・"))}</span></span><span class="ja">${esc(d.ja)}</span>${d.en ? `<span class="en">${esc(d.en)}</span>` : ""}</button>`;
};
// 規約の行とスキルの行。それぞれの中では、観点の順、同じ観点の中では出どころの順(未作成が最後)。
const line = (m, kind) => { const ids = sortItems(m.filter((id) => W.items[id].kind === kind)); return ids.length ? `<div class="ln${kind === "規約" ? " r" : ""}"><span class="lh">${kind}</span><div class="cards">${ids.map(card).join("")}</div></div>` : ""; };
const total = count(useIds);
const rowsHtml = W.rows.map((ids, i) => {
  const c = count(ids);
  // どの行も、カテゴリーの段に分ける。段の順は web の cats の順。段の中は、規約の行とスキルの行に分ける。
  const u = [...new Set(ids)].filter((id) => W.items[id]);
  const cs = W.cats.filter((k) => u.some((id) => W.items[id].cat === k));
  const body = `<div class="segs">${cs.map((k) => { const m = u.filter((id) => W.items[id].cat === k); return `<div class="seg"><div class="sh"><b>${esc(k)}</b><span>${esc(viewNote(m))} ・ ${m.length}</span></div>${line(m, "規約")}${line(m, "スキル")}</div>`; }).join("")}</div>`;
  return `<li class="row box${c.use ? "" : " empty"}"><div class="ph"><span class="num">${i + 1}</span><div class="pt"><h3>${esc(conf.phases[i])}</h3><span class="cnt">使える ${c.use}・未作成 ${c.miss}</span>${c.use ? "" : `<span class="none">使える物がない</span>`}</div></div>${body}</li>`;
}).join("\n");
const emptyPhases = W.rows.filter((ids) => count(ids).use === 0).length;
const bandCount = count(W.band);

const DARK = "--bg:#10151D;--sf:#171E29;--ink:#E6EAF0;--sub:#A4AFBF;--line:#2E3948;--soft:#223047;--ac:#8DB2F0;--dk:#2A3A55;--xf:#1D2940;--xb:#3A4C68;--xmb:#2A3A55;--xmf:#C9D8F0;--amb:#222A36;--amf:#A4AFBF;--mb:#6B7688";
const BASE_CSS = `:root{--bg:#F4F6F9;--sf:#FFFFFF;--ink:#1B2A41;--sub:#4A5466;--line:#CDD4DF;--soft:#E8EDF5;--ac:#1F4E8C;--dk:#1B2A41;--xf:#EEF3FA;--xb:#B9C7DC;--xmb:#DCE6F4;--xmf:#163A69;--amb:#EEF0F3;--amf:#4A5466;--mb:#8A95A8}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${DARK}}}
:root[data-theme="dark"]{${DARK}}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--ink);font-family:"Hiragino Sans","Noto Sans JP","Yu Gothic UI",system-ui,sans-serif}
a{color:var(--ac)}a:hover{color:var(--ink)}
:focus-visible{outline:3px solid var(--ac);outline-offset:2px}
.mono,.en,code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.en{font-size:12px;color:var(--sub);overflow-wrap:anywhere}
.lbl{font-size:12px;font-weight:700;color:var(--sub)}
header{background:var(--sf);border-bottom:1px solid var(--line);padding:20px 24px;display:flex;flex-wrap:wrap;gap:14px 32px;align-items:flex-end;justify-content:space-between}
header .ttl{display:flex;flex-direction:column;gap:4px;min-width:0}
header h1{margin:0;font-size:24px;line-height:1.3}
header p{margin:0;font-size:13px;color:var(--sub);line-height:1.6}`;

const htmlWeb = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Web 開発の工程とスキル</title>
<style>
${BASE_CSS}
.stats{margin:0;display:flex;flex-wrap:wrap;gap:8px}
.stats div{padding:8px 14px;border:1px solid var(--sub);border-radius:8px;min-width:96px}
.stats div.miss{border:1.5px dashed var(--mb)}
.stats dt{font-size:12px;color:var(--sub)}.stats dd{margin:0;font-size:22px;font-weight:700}
.legend{padding:12px 24px;border-bottom:1px solid var(--line);display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;font-size:12px;color:var(--sub)}
.legend b{color:var(--ink)}.legend .vdef{flex:1 1 100%;flex-wrap:wrap;gap:4px 16px}.vdef>span{display:inline-flex;gap:6px}.legend>span{display:flex;align-items:center;gap:6px}
.mk{display:inline-block;font-size:11px;font-weight:700;padding:0 6px;line-height:18px;border:1px solid transparent;border-radius:4px;white-space:nowrap}
.mk-r{background:var(--dk);border-color:var(--dk);color:#FFFFFF}
.mk-sk{border-color:var(--ink);color:var(--ink)}
.mk-rm,.mk-m{border:1px dotted var(--ink);color:var(--ink)}
.mk-h,.mk-k{background:var(--xmb);color:var(--xmf)}
.mk-s,.mk-j{background:var(--amb);color:var(--amf)}
.wrap{display:flex;flex-wrap:wrap;align-items:flex-start;gap:24px;padding:24px;max-width:1440px;margin:0 auto}
main{flex:999 1 640px;min-width:0;display:flex;flex-direction:column;gap:16px}
.box{background:var(--sf);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.band{background:var(--soft);display:flex;flex-direction:column;gap:10px}
.band .hd{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:baseline}
.band h2{margin:0;font-size:15px;line-height:28px}
.band.row{flex-direction:row;flex-wrap:wrap;gap:12px 20px}
ol.rows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.row{display:flex;flex-wrap:wrap;gap:12px 20px}
.row.empty{border:1.5px dashed var(--mb);background:transparent}
.ph{flex:0 0 170px;display:flex;gap:10px;align-items:flex-start}
.num{flex:0 0 28px;width:28px;height:28px;border-radius:50%;background:var(--dk);color:#FFFFFF;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center}
.pt{display:flex;flex-direction:column;gap:2px;min-width:0}
.ph h3{margin:0;font-size:15px;font-weight:700;line-height:28px}
.cnt{font-size:12px;color:var(--sub)}
.none{margin-top:4px;font-size:13px;font-weight:700}
.row>.cards,.segs{flex:999 1 380px;min-width:0}
.seg{display:flex;flex-direction:column;gap:10px;padding:14px 0}
.ln{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:flex-start}.ln>.cards{flex:1 1 220px;min-width:0}
.lh{flex:0 0 52px;box-sizing:border-box;text-align:center;font-size:12px;font-weight:700;line-height:28px;border-radius:4px;border:1px solid var(--ink);color:var(--ink)}
.ln.r .lh{background:var(--dk);border-color:var(--dk);color:#FFFFFF}
.ln.r>.cards{background:var(--soft);border-radius:8px;padding:8px}.seg:first-child{padding-top:0}.seg:last-child{padding-bottom:0}.seg+.seg{border-top:1px solid var(--line)}
.sh{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px}.sh b{font-size:13px}.sh span{font-size:12px;color:var(--sub)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
.card{display:flex;flex-direction:column;gap:4px;text-align:left;font:inherit;color:var(--ink);background:var(--sf);border:1px solid var(--line);border-radius:6px;padding:10px 12px;min-height:64px;cursor:pointer}
.s-s{color:var(--sub)}
.s-h,.s-k{background:var(--xf);border-color:var(--xb)}
.s-m{border:1.5px dashed var(--mb);background:transparent}
.card[aria-pressed="true"]{box-shadow:0 0 0 3px var(--ac)}
.tg{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px}.vw{margin-left:auto;font-size:11px;color:var(--sub)}
.card .ja{font-size:14px;font-weight:700;line-height:1.45;word-break:auto-phrase;line-break:strict}.card .en{font-size:11.5px}
aside{flex:1 1 380px;min-width:0;background:var(--sf);border:1px solid var(--line);border-radius:10px;padding:20px;display:flex;flex-direction:column;gap:14px}
@media (min-width:1000px){aside{position:sticky;top:16px;max-height:calc(100vh - 32px);overflow-y:auto}}
aside .tags{display:flex;gap:6px}
aside h2{margin:0;font-size:20px;line-height:1.4;word-break:auto-phrase;line-break:strict}
aside .en{font-size:13px;margin:0}
.desc{margin:0;font-size:14px;line-height:1.75}
.full{font-size:13px;line-height:1.75}.full summary{cursor:pointer;color:var(--ac);font-weight:700;min-height:32px;display:flex;align-items:center}.full p{margin:6px 0 0}
aside dl{margin:0;display:grid;grid-template-columns:72px minmax(0,1fr);gap:10px 12px;font-size:13px;line-height:1.7;border-top:1px solid var(--line);padding-top:14px}
aside dt{color:var(--sub);font-weight:700}aside dd{margin:0;overflow-wrap:anywhere}
.fig{align-self:flex-start;display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1px solid var(--ac);border-radius:8px;font-size:13px;font-weight:700;text-decoration:none}
@media print{.card,.mk,.num,.band{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style>
</head>
<body>
<header>
<div class="ttl"><span class="lbl">配布フォルダ payload の案内 ①</span><h1>Web 開発の工程とスキル</h1><p>工程ごとに、カテゴリーと観点で分けて、使える規約とスキルと、まだない物を並べています。項目を選ぶと、横に詳細が出ます(狭い画面では、詳細の欄へ移ります)。</p></div>
<dl class="stats"><div><dt>使える物</dt><dd>${total.use}</dd></div><div class="miss"><dt>未作成</dt><dd>${total.miss}</dd></div><div><dt>使える物が 0 の工程</dt><dd>${emptyPhases}</dd></div></dl>
</header>
<section class="legend" aria-label="見分け方"><b>見分け方</b>
<span><span class="mk mk-r">規約</span>規約</span>
<span><span class="mk mk-rm">規約</span>未作成の規約</span>
<span><span class="mk mk-sk">スキル</span>スキル(プラグインのコマンド、エージェント、hook、MCP を含む)</span>
<span><span class="mk mk-h">本体</span>Claude Code 本体</span>
<span><span class="mk mk-k">公式</span>公式のプラグイン</span>
<span><span class="mk mk-s">補助</span>補助に使える物</span>
<span><span class="mk mk-m">未作成</span>まだない物</span>
<span>印のないものは自作</span>
<span>カードの右上の語と、段の名前の横の語は、観点。段の横の「2/3」は、その観点の 3 つの物のうち 2 つが使えること。並んでいない観点は、その段では要らないと見た観点</span>
<span class="vdef">${W.views.map((v) => `<span><b>${esc(v)}</b> ${esc(W.viewNotes[v] || "")}</span>`).join("")}</span>
</section>
<div class="wrap">
<main>
<section class="box band row" aria-labelledby="band-h"><div class="ph"><div class="pt"><h2 id="band-h">全工程で使う物</h2><span class="cnt">使える ${bandCount.use}・未作成 ${bandCount.miss}</span></div></div><div class="segs"><div class="seg">${line(W.band.filter((id) => W.items[id]), "規約")}${line(W.band.filter((id) => W.items[id]), "スキル")}</div></div></section>
<ol class="rows" id="rows">
${rowsHtml}
</ol>
</main>
<aside aria-labelledby="dt-h">
<span class="lbl">選んだ項目の詳細</span>
<div class="tags"><span id="dt-kind"></span><span id="dt-src"></span></div>
<h2 id="dt-h" tabindex="-1"></h2>
<p class="en" id="dt-en"></p>
<p class="desc" id="dt-desc"></p>
<details class="full" id="dt-full"><summary>全文を見る</summary><p id="dt-fulltext"></p></details>
<dl id="dt-dl"></dl>
<a href="#rows" id="dt-back" style="align-self:flex-start;font-size:13px">選んだ項目へ戻る</a>
<a class="fig" id="dt-fig" href="#" target="_blank" rel="noopener">構成の図を開く</a>
</aside>
</div>
<script>
const D = ${JSON.stringify(detail).replace(/</g, "\\u003c")};
const $ = (id) => document.getElementById(id);
function show(id, move) {
  const d = D[id]; if (!d) return;
  document.querySelectorAll(".card").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
  const sc = { 自作: "j", 本体: "h", 公式: "k", 補助: "s", 未作成: "m" }[d.src];
  $("dt-kind").className = "mk " + (d.kind === "規約" ? (d.src === "未作成" ? "mk-rm" : "mk-r") : "mk-sk"); $("dt-kind").textContent = d.kind;
  $("dt-src").className = "mk mk-" + sc; $("dt-src").textContent = d.src;
  $("dt-h").textContent = d.ja; $("dt-en").textContent = d.en; $("dt-en").hidden = !d.en;
  $("dt-desc").textContent = d.desc; $("dt-desc").hidden = !d.desc;
  $("dt-fulltext").textContent = d.full; $("dt-full").hidden = !d.full; $("dt-full").open = false;
  const dl = $("dt-dl"); dl.textContent = "";
  [["使う工程", d.where], ["観点", d.view], [d.locLabel, d.loc, "mono"], ["注意", d.note]].forEach(([k, v, c]) => { if (!v) return; const t = document.createElement("dt"); t.textContent = k; const e = document.createElement("dd"); e.textContent = v; if (c) { e.className = c; e.style.fontSize = "12px"; } dl.append(t, e); });
  dl.hidden = !dl.children.length;
  const f = $("dt-fig"); f.hidden = !d.fig; f.href = d.fig || "#";
  if (move && window.innerWidth < 1000) { $("dt-h").scrollIntoView(); $("dt-h").focus(); }
}
let last = null;
document.querySelectorAll(".card").forEach((b) => b.addEventListener("click", () => { last = b; show(b.dataset.id, true); }));
$("dt-back").addEventListener("click", (e) => { if (last) { e.preventDefault(); last.scrollIntoView({ block: "center" }); last.focus(); } });
show(${JSON.stringify(FIRST)}, false);
</script>
</body>
</html>
`;

// ---- ② スキルと規約の一覧(目的から探すページ) ----
// 目的と流れと出力は scripts/skill-goals.json が持つ。スキルの日本語名と案内の図は skill-catalog.json と payload から、
// 規約の読み込まれる場面は、規約の md の paths の有無で決め、paths を持つ規約の文は skill-goals.json の rules の when を使う(ないときは paths を並べる)。excludeFolders のほかのフォルダのスキルと規約は、どれか 1 つの目的に入る。
const goalsConf = JSON.parse(read(path.join(root, "scripts/skill-goals.json")));
const rulePaths = (file) => {
  const m = splitFront(read(file)).front.match(/^paths:\n((?:[ \t]+-.*(?:\n|$))+)/m);
  return m ? m[1].split("\n").map((l) => l.replace(/^\s*-\s*/, "").replace(/^"|"$/g, "").trim()).filter(Boolean) : [];
};
const goalRuleInfo = {};
folders.forEach((f) => f.rules.forEach((r) => {
  goalRuleInfo[r.name] = { ...r, paths: r.docs.flatMap((p) => rulePaths(path.join(payload, f.dir, ".claude/rules", p))) };
}));
const SRC_LABEL = { always: "常に読み込む規約の写し", shared: "共通の規約の写し" };
const shownSkills = new Set(), shownRules = new Set();
const pageDomains = goalsConf.domains.map((d) => ({ name: d.name, goals: d.goals.map((g) => {
  const steps = g.steps.map((st) => {
    if (st.human) return { human: st.human, get: st.get || "", outs: st.outs || [] };
    const si = skillInfo[st.s];
    if (!si) { errors.push(`skill-goals.json の目的「${g.name}」のスキル ${st.s} が、skill-catalog.json の folders にありません。`); return null; }
    if (!goalsConf.outputs[st.s]) errors.push(`skill-goals.json の outputs に、スキル ${st.s} がありません。`);
    shownSkills.add(st.s);
    return { s: st.s, ja: si.ja, fig: si.fig, get: st.get || "", other: st.other || "", outs: goalsConf.outputs[st.s] || [] };
  }).filter(Boolean);
  const folder = folders.find((f) => f.dir === g.folder);
  if (!folder) errors.push(`skill-goals.json の目的「${g.name}」の folder「${g.folder}」が、skill-catalog.json の folders にありません。`);
  const names = g.rules || goalsConf.ruleOrder[g.folder] || (folder ? folder.rules.map((r) => r.name) : []);
  const rules = names.map((n) => {
    const r = goalRuleInfo[n], extra = goalsConf.rules[n];
    if (!r || !extra) { errors.push(`skill-goals.json の目的「${g.name}」の規約 ${n} が、skill-catalog.json の folders か skill-goals.json の rules にありません。`); return null; }
    shownRules.add(n);
    return { name: n, ja: r.ja, line: extra.line, src: SRC_LABEL[extra.src] || `${r.folder} の規約`, when: r.paths.length ? (extra.when || "触るファイルが次に当たるとき: " + r.paths.join("、")) : "常に", docs: r.docs.map((p) => `${r.folder}/.claude/rules/${p}`) };
  }).filter(Boolean);
  return { name: g.name, line: g.line, steps, rules, rulesNote: g.rulesNote || goalsConf.folderNote[g.folder] || "" };
}) }));
folders.filter((f) => !goalsConf.excludeFolders.includes(f.dir)).forEach((f) => {
  f.skills.filter((s) => !shownSkills.has(s.name)).forEach((s) => errors.push(`スキル ${s.name}(${f.dir})が、skill-goals.json のどの目的にもありません。`));
  f.rules.filter((r) => !shownRules.has(r.name)).forEach((r) => errors.push(`規約 ${r.name}(${f.dir})が、skill-goals.json のどの目的の規約にもありません。`));
});
const nGoals = pageDomains.reduce((a, d) => a + d.goals.length, 0);
const pageJson = JSON.stringify(pageDomains).replace(/</g, "\\u003c");

const htmlList = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>スキルと規約の一覧</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&family=JetBrains+Mono&display=swap" rel="stylesheet">
<style>
:root{--bg:#F3F4F6;--sf:#FFFFFF;--ink:#1F2937;--sub:#4B5563;--mid:#374151;--line:#D1D5DB;--edge:#6B7280;--tag:#E5E7EB;--ac:#1D4ED8;--other:#1E40AF}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:"Noto Sans JP",sans-serif}
.mono{font-family:"JetBrains Mono",monospace}
a{color:var(--ac)}
.wrap{max-width:1200px;margin:0 auto;padding:40px 16px 64px;display:flex;flex-direction:column;gap:40px}
header{display:flex;flex-direction:column;gap:12px}
h1{margin:0;font-size:32px;line-height:1.3}
.lead{margin:0;font-size:15px;line-height:1.7;color:var(--sub)}
.search{display:flex;flex-direction:column;gap:6px;max-width:560px;margin-top:8px}
.search label{font-size:13px;font-weight:700}
#q{height:48px;padding:0 16px;font:inherit;font-size:15px;color:var(--ink);background:var(--sf);border:1px solid #9CA3AF;border-radius:10px}
#q::placeholder{color:var(--edge);opacity:1}
#status{margin:0;font-size:14px;font-weight:700}
section{display:flex;flex-direction:column;gap:16px}
h2{margin:0;font-size:20px;line-height:1.4}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:16px}
.card{height:140px;padding:18px 20px;display:flex;flex-direction:column;gap:8px;text-align:left;font:inherit;color:var(--ink);background:var(--sf);border:1px solid var(--line);border-radius:12px;cursor:pointer;min-width:0}
.card:hover{border-color:var(--ac)}
.card .nm{width:100%;font-size:17px;font-weight:700;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card .ln{font-size:14px;line-height:1.6;color:var(--sub);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.card .ct{width:100%;margin-top:auto;font-size:13px;line-height:1.4;color:var(--mid);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
:focus-visible{outline:3px solid var(--ac);outline-offset:2px}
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
.flow{overflow-x:auto;padding:28px}
.row{display:flex;align-items:flex-start;width:max-content}
.arrow{flex:none;width:168px;height:150px;padding:0 10px;display:flex;flex-direction:column;justify-content:center;gap:6px}
.arrow .up{min-height:51px;display:flex;align-items:flex-end;justify-content:center}
.arrow .up span{font-size:12px;line-height:1.4;text-align:center;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-all}
.arrow .ln{display:flex;align-items:center}
.arrow .ln div{flex:1;border-top:2px solid #4B5563}
.arrow.none .ln div{border-top-style:dashed}
.arrow .dn{min-height:51px;font-size:12px;line-height:1.4;text-align:center;color:var(--sub)}
.col{flex:none;width:248px;display:flex;flex-direction:column;gap:12px}
.box{height:150px;padding:14px 16px;background:var(--sf);border:2px solid var(--edge);border-radius:12px;display:flex;flex-direction:column;gap:6px}
.box.human{border-style:dashed}
.box .hd{display:flex;gap:10px;align-items:flex-start}
.num{flex:none;width:28px;height:28px;border-radius:14px;background:var(--ink);color:#fff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center}
.box .ja{font-size:15px;font-weight:700;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.box .en{font-size:12px;line-height:1.4;color:var(--sub);word-break:break-all;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.box .ot{margin-top:auto;font-size:12px;line-height:1.4;color:var(--other);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.outs{background:var(--sf);border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:10px}
.outs .oh{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;font-weight:700;color:var(--mid)}
.outs .oh a{font-weight:400;min-height:24px;display:inline-flex;align-items:center}
.tag{flex:none;align-self:flex-start;font-size:11px;line-height:1;padding:4px 6px;border-radius:4px;background:var(--tag);color:var(--ink)}
.out{display:flex;flex-direction:column;gap:4px}
.out .p{display:flex;gap:6px;align-items:flex-start}
.out .p span.mono{font-size:12px;line-height:1.5;word-break:break-all;color:#111827}
.out .d{font-size:12px;line-height:1.5;color:var(--sub)}
.nosteps{margin:0;padding:28px 28px 8px;font-size:14px;line-height:1.7;color:var(--mid)}
.rules{padding:8px 28px 28px;display:flex;flex-direction:column;gap:12px}
.rules h3{margin:0;font-size:15px}
.rules .note{margin:0;font-size:13px;line-height:1.6;color:var(--sub)}
.rgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:12px}
.rule{padding:14px 16px;background:var(--sf);border:1px solid var(--line);border-radius:10px;display:flex;flex-direction:column;gap:6px}
.rule .ja{font-size:14px;font-weight:700;line-height:1.5}
.rule .en{font-size:12px;color:var(--sub);word-break:break-all}
.rule .ln{font-size:13px;line-height:1.6}
.rule .wh{font-size:12px;line-height:1.5;color:var(--mid);word-break:break-all}
.rule a{font-size:12px}
@media (max-width:560px){.dh{padding:20px 16px 16px}.flow{padding:20px 16px}.rules{padding:8px 16px 20px}.ov{padding:12px}}
</style>
</head>
<body>
<div class="wrap">
<header>
<h1>スキルと規約の一覧</h1>
<p class="lead">やりたいことから、使うスキルと守る規約を探せます。札を押すと、スキルを使う順と、受け渡すものと、出力と、守る規約が開きます。</p>
<div class="search"><label for="q">探す</label><input id="q" type="search" autocomplete="off" placeholder="目的、スキル、規約の名前(例: E2E、checking-ui)"></div>
<p id="status" role="status" hidden></p>
</header>
<div id="domains"></div>
</div>
<div class="ov" id="ov" hidden>
<button type="button" class="scrim" id="scrim" aria-label="閉じる" tabindex="-1"></button>
<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="d-name">
<div class="dh"><div class="t"><h2 id="d-name"></h2><p id="d-line"></p><p id="d-count"></p></div>
<button type="button" class="x" id="close" aria-label="閉じる"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3 L15 15 M15 3 L3 15" stroke="#1F2937" stroke-width="2" stroke-linecap="round" fill="none"></path></svg></button></div>
<div class="db" id="d-body"></div>
</div>
</div>
<script type="application/json" id="data">${pageJson}</script>
<script>
var D = JSON.parse(document.getElementById("data").textContent);
function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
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
  var raw = document.getElementById("q").value.trim(), q = raw.toLowerCase(), total = 0;
  var root = document.getElementById("domains"); root.textContent = "";
  root.style.display = "flex"; root.style.flexDirection = "column"; root.style.gap = "40px";
  D.forEach(function (d, di) {
    var grid = el("div", "grid"), n = 0;
    d.goals.forEach(function (g, gi) {
      var line = counts(g, false);
      if (q) {
        var direct = (g.name + "\\n" + g.line).toLowerCase().indexOf(q) >= 0;
        if (!direct) {
          var hits = [];
          names(g).forEach(function (p) { var h = p[0] && p[0].toLowerCase().indexOf(q) >= 0 ? p[0] : p[1].toLowerCase().indexOf(q) >= 0 ? p[1] : null; if (h && hits.indexOf(h) < 0) hits.push(h); });
          if (!hits.length) return;
          line = "当たった: " + hits[0] + (hits.length > 1 ? " ほか " + (hits.length - 1) : "");
        }
      }
      var b = el("button", "card"); b.type = "button";
      b.appendChild(el("span", "nm", g.name)); b.appendChild(el("span", "ln", g.line)); b.appendChild(el("span", "ct", line));
      b.addEventListener("click", function () { lastCard = b; open(di, gi); });
      grid.appendChild(b); n++;
    });
    total += n;
    if (!n) return;
    var sec = el("section"); sec.appendChild(el("h2", null, d.name)); sec.appendChild(grid); root.appendChild(sec);
  });
  var st = document.getElementById("status"); st.hidden = !q;
  st.textContent = total ? "「" + raw + "」に当たる目的: " + total + " 件" : "「" + raw + "」に当たる目的はありません。";
}
function open(di, gi) {
  var g = D[di].goals[gi], body = document.getElementById("d-body"), n = 0;
  document.getElementById("d-name").textContent = g.name;
  document.getElementById("d-line").textContent = g.line;
  document.getElementById("d-count").textContent = counts(g, true);
  body.textContent = "";
  if (g.steps.length) {
    var flow = el("div", "flow"), row = el("div", "row");
    g.steps.forEach(function (st, i) {
      if (i > 0) {
        var a = el("div", "arrow" + (st.get ? "" : " none")), up = el("div", "up"), ln = el("div", "ln");
        up.appendChild(el("span", null, st.get)); ln.appendChild(el("div"));
        ln.insertAdjacentHTML("beforeend", '<svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><path d="M0 0 L10 6 L0 12 Z" fill="#4B5563"></path></svg>');
        a.appendChild(up); a.appendChild(ln); a.appendChild(el("div", "dn", st.get ? "" : "受け渡しなし"));
        row.appendChild(a);
      }
      var col = el("div", "col"), box = el("div", "box" + (st.human ? " human" : "")), hd = el("div", "hd");
      hd.appendChild(el("span", "num", st.human ? "人" : String(++n))); hd.appendChild(el("span", "ja", st.human || st.ja));
      box.appendChild(hd); box.appendChild(el("span", st.human ? "en" : "en mono", st.human ? "使う人の作業" : st.s));
      if (st.other) { var o = el("span", "ot", "ほかに受け取る: " + st.other); o.title = o.textContent; box.appendChild(o); }
      var outs = el("div", "outs"), oh = el("div", "oh");
      oh.appendChild(el("span", null, st.human ? "使う人が変えるもの" : "出力"));
      if (st.fig) { var ga = el("a", null, "案内を開く"); ga.href = st.fig; oh.appendChild(ga); }
      outs.appendChild(oh);
      st.outs.forEach(function (x) {
        var it = el("div", "out"), p = el("div", "p");
        p.appendChild(el("span", "tag", x[0])); p.appendChild(el("span", "mono", x[1]));
        it.appendChild(p); it.appendChild(el("span", "d", x[2])); outs.appendChild(it);
      });
      col.appendChild(box); col.appendChild(outs); row.appendChild(col);
    });
    flow.appendChild(row); body.appendChild(flow);
  } else {
    body.appendChild(el("p", "nosteps", "この目的は、スキルを使いません。下の規約を守ります。"));
  }
  if (g.rules.length) {
    var rs = el("div", "rules"), rg = el("div", "rgrid");
    rs.appendChild(el("h3", null, "守る規約")); rs.appendChild(el("p", "note", g.rulesNote));
    g.rules.forEach(function (r) {
      var c = el("div", "rule");
      c.appendChild(el("span", "tag", r.src)); c.appendChild(el("span", "ja", r.ja)); c.appendChild(el("span", "en mono", r.name));
      c.appendChild(el("span", "ln", r.line)); c.appendChild(el("span", "wh", "読み込まれる場面: " + r.when));
      r.docs.forEach(function (p) { var a = el("a", null, "規約の md を開く(" + p.split("/").pop() + ")"); a.href = p; c.appendChild(a); });
      rg.appendChild(c);
    });
    rs.appendChild(rg); body.appendChild(rs);
  }
  document.getElementById("ov").hidden = false;
  body.scrollTop = 0;
  document.getElementById("close").focus();
}
function shut() { document.getElementById("ov").hidden = true; if (lastCard) lastCard.focus(); }
document.getElementById("q").addEventListener("input", render);
document.getElementById("close").addEventListener("click", shut);
document.getElementById("scrim").addEventListener("click", shut);
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !document.getElementById("ov").hidden) shut(); });
render();
</script>
</body>
</html>
`;

// ---- 書く、または確かめる ----
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
const outs = [[OUT_WEB, htmlWeb], [OUT_LIST, htmlList]];
if (process.argv.includes("--check")) {
  const stale = outs.filter(([name, html]) => { const p = path.join(payload, name); return !fs.existsSync(p) || read(p) !== html; });
  if (stale.length) { console.error(stale.map(([n]) => `payload/${n} が古いです。`).join("\n") + "\nnode scripts/build-skill-catalog.mjs で作り直してください。"); process.exit(1); }
  console.log(`payload/${OUT_WEB} と payload/${OUT_LIST} は最新です。`);
} else {
  outs.forEach(([name, html]) => fs.writeFileSync(path.join(payload, name), html));
  console.log(`payload/${OUT_WEB}(使える ${total.use}、未作成 ${total.miss})と payload/${OUT_LIST}(目的 ${nGoals}、規約 ${shownRules.size}、スキル ${shownSkills.size})を書きました。`);
}
