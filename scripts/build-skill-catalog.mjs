#!/usr/bin/env node
// payload/ の各 SKILL.md と scripts/skill-catalog.json から、payload/スキルの一覧.html を作る。
// 使い方: node scripts/build-skill-catalog.mjs [--check]
//   --check: 書かずに、今の payload/スキルの一覧.html と同じかだけを確かめる(違えば終了コード 1)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const payload = path.join(root, "payload");
const conf = JSON.parse(fs.readFileSync(path.join(root, "scripts/skill-catalog.json"), "utf8"));
const out = path.join(payload, "スキルの一覧.html");
// 各スキルの説明の図。スキル drawing-skill-mindmap が、この名前で references/ に書く。
const MINDMAP = "references/スキルの構成.html";

function findSkills() {
  const found = [];
  for (const folder of Object.keys(conf.folders)) {
    const dir = path.join(payload, folder, ".claude/skills");
    if (!fs.existsSync(dir)) throw new Error(`スキルのフォルダがありません: ${path.relative(root, dir)}`);
    for (const name of fs.readdirSync(dir).sort()) {
      const skillDir = path.join(dir, name);
      const md = path.join(skillDir, "SKILL.md");
      if (!fs.existsSync(md)) continue;
      found.push({ name, folder, skillDir, md });
    }
  }
  return found;
}

function description(md) {
  const fm = fs.readFileSync(md, "utf8").split("---")[1] || "";
  const lines = fm.split("\n");
  const i = lines.findIndex((l) => /^description:/.test(l));
  if (i < 0) return "";
  let d = lines[i].replace(/^description:\s*/, "");
  if (/^[|>]/.test(d)) d = "";
  for (let j = i + 1; j < lines.length && /^\s/.test(lines[j]); j++) d += " " + lines[j].trim();
  d = d.replace(/^"|"$/g, "").replace(/^このスキルは、/, "").replace(/\s+/g, " ").trim();
  const first = d.split("。")[0];
  return first ? first + "。" : "";
}

function count(dir) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) n += e.isDirectory() ? count(path.join(dir, e.name)) : 1;
  return n;
}

const skills = findSkills().map((s) => {
  const c = conf.skills[s.name] && !s.folder.startsWith("隔離/") ? conf.skills[s.name] : {};
  const category = c.category || conf.folderDefaults[s.folder] || "doc";
  const mm = fs.existsSync(path.join(s.skillDir, MINDMAP)) ? `${s.folder}/.claude/skills/${s.name}/${MINDMAP}` : "";
  return {
    key: `${s.folder}/${s.name}`,
    name: s.name,
    folder: s.folder,
    path: `payload/${s.folder}/.claude/skills/${s.name}/`,
    category,
    phases: c.phases || [],
    desc: description(s.md),
    refs: count(path.join(s.skillDir, "references")),
    scripts: count(path.join(s.skillDir, "scripts")),
    mindmap: mm,
  };
});

const data = { phases: conf.phases, folders: conf.folders, categories: conf.categories, flows: conf.flows, skills };
const json = JSON.stringify(data).replace(/</g, "\\u003c");

const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>スキルの一覧</title>
<style>
:root{--bg:#F4F6F9;--surface:#FFFFFF;--ink:#1B2A41;--sub:#4A5466;--line:#CDD4DF;--soft:#E8EDF5;--accent:#1F4E8C;--head:#1B2A41}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#10151D;--surface:#171E29;--ink:#E6EAF0;--sub:#A4AFBF;--line:#2E3948;--soft:#223047;--accent:#8DB2F0;--head:#2A3A55}}
:root[data-theme="dark"]{--bg:#10151D;--surface:#171E29;--ink:#E6EAF0;--sub:#A4AFBF;--line:#2E3948;--soft:#223047;--accent:#8DB2F0;--head:#2A3A55}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:"Hiragino Sans","Noto Sans JP","Yu Gothic UI",system-ui,sans-serif}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
header{background:var(--surface);border-bottom:1px solid var(--line);padding:12px 24px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
header h1{margin:0;font-size:20px}
header .meta{font-size:13px;color:var(--sub)}
.views{display:flex;gap:4px;background:var(--soft);padding:4px;border-radius:8px}
.views button{border:0;cursor:pointer;min-height:36px;padding:0 14px;border-radius:6px;font:inherit;font-size:13px;font-weight:700;background:transparent;color:var(--sub)}
.views button[aria-pressed="true"]{background:var(--head);color:#FFFFFF}
.wrap{display:flex;flex-wrap:wrap;align-items:stretch}
main{flex:999 1 640px;min-width:0;padding:24px;display:flex;flex-direction:column;gap:28px}
aside{flex:1 1 420px;min-width:0;max-width:100%;background:var(--surface);border-left:1px solid var(--line);padding:24px;display:flex;flex-direction:column;gap:16px}
h2{margin:0;font-size:18px}
.note{font-size:13px;color:var(--sub)}
.rail{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,132px),1fr));gap:8px;align-items:start}
.ph{display:flex;flex-direction:column;gap:6px}
.ph-h{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:8px;background:var(--head);color:#FFFFFF}
.ph-h.none{background:transparent;border:1px dashed var(--line);color:var(--sub)}
.ph-h small{font-size:11px}
.ph-h b{font-size:14px}
.groups{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:12px;align-items:start}
.group{display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:10px;background:var(--surface);border:1px solid var(--line)}
.group .top{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.group .top b{font-size:14px;overflow-wrap:anywhere}
.lbl{font-size:12px;font-weight:700;color:var(--sub)}
.chip{display:block;width:100%;text-align:left;font:inherit;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;line-height:1.35;padding:8px 10px;border-radius:6px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer;overflow-wrap:anywhere}
.chip:hover{border-color:var(--accent)}
.chip[aria-pressed="true"]{background:var(--accent);border-color:var(--accent);color:#FFFFFF}
.tags{display:flex;flex-wrap:wrap;gap:6px}
.tag{padding:3px 10px;border-radius:999px;background:var(--soft);font-size:12px;font-weight:700}
.tag.iso{background:#F3EEE2;color:#5C4410}
.kv{display:grid;grid-template-columns:96px minmax(0,1fr);gap:6px 12px;font-size:13px;line-height:1.6}
.kv .mono{overflow-wrap:anywhere}
.sec{border-top:1px solid var(--line);padding-top:14px;display:flex;flex-direction:column;gap:8px}
.sec h3{margin:0;font-size:15px}
.rel{display:grid;grid-template-columns:36px minmax(0,1fr);gap:8px;align-items:center}
iframe{width:100%;height:420px;border:1px solid var(--line);border-radius:8px;background:#FFFFFF}
.open{align-self:flex-start;display:inline-flex;align-items:center;min-height:40px;padding:0 16px;border-radius:8px;background:var(--accent);color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none}
.empty{padding:14px;border:1px dashed var(--line);border-radius:8px;font-size:13px;line-height:1.7;color:var(--sub)}
p.desc{margin:0;font-size:14px;line-height:1.75}
</style>
</head>
<body>
<header>
  <div><h1>スキルの一覧</h1><div class="meta" id="meta"></div></div>
  <div class="views" role="group" aria-label="見方">
    <button type="button" data-view="phase">工程で見る</button>
    <button type="button" data-view="folder">フォルダで見る</button>
  </div>
</header>
<div class="wrap">
  <main id="main"></main>
  <aside id="detail" aria-live="polite"></aside>
</div>
<script>
const D = ${json};
const st = { view: "phase", sel: (D.skills.find(s => s.name === "designing-black-box-test-cases") || D.skills[0]).key };
try { const v = localStorage.getItem("skill-catalog-view"); if (v === "phase" || v === "folder") st.view = v; } catch (e) {}
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
function chip(s) {
  const b = el("button", "chip", s.name); b.type = "button";
  b.setAttribute("aria-pressed", String(s.key === st.sel));
  b.addEventListener("click", () => { st.sel = s.key; render(); });
  return b;
}
function group(title, kind, list) {
  const g = el("div", "group"); const top = el("div", "top");
  top.append(el("b", "", title), el("span", "note", list.length + " 本"));
  g.append(top, el("span", "lbl", kind));
  const box = el("div"); box.style.cssText = "display:flex;flex-direction:column;gap:4px";
  list.forEach(s => box.append(chip(s))); g.append(box); return g;
}
function renderMain() {
  const m = document.getElementById("main"); m.textContent = "";
  if (st.view === "phase") {
    const sec = el("section"); sec.style.cssText = "display:flex;flex-direction:column;gap:12px";
    const h = el("div"); h.append(el("h2", "", "Web 開発の工程"), el("span", "note", "工程への割り当ては推測"));
    const rail = el("div", "rail");
    D.phases.forEach((n, i) => {
      const list = D.skills.filter(s => s.phases.includes(i + 1));
      const c = el("div", "ph"); const hd = el("div", "ph-h" + (list.length ? "" : " none"));
      hd.append(el("small", "", "工程 " + (i + 1)), el("b", "", n)); c.append(hd);
      list.forEach(s => c.append(chip(s))); rail.append(c);
    });
    sec.append(h, rail); m.append(sec);
    const sec2 = el("section"); sec2.style.cssText = "display:flex;flex-direction:column;gap:12px";
    sec2.append(el("h2", "", "工程の外"));
    const gs = el("div", "groups");
    Object.keys(D.categories).filter(k => k !== "web").forEach(k => {
      const list = D.skills.filter(s => s.category === k);
      const [kind, name] = D.categories[k].includes(": ") ? D.categories[k].split(": ") : ["手直しが要る", D.categories[k]];
      gs.append(group(name, kind, list));
    });
    sec2.append(gs); m.append(sec2);
  } else {
    const sec = el("section"); sec.style.cssText = "display:flex;flex-direction:column;gap:12px";
    sec.append(el("h2", "", "フォルダ"));
    const gs = el("div", "groups");
    Object.keys(D.folders).forEach(f => gs.append(group("payload/" + f + "/", D.folders[f], D.skills.filter(s => s.folder === f))));
    sec.append(gs); m.append(sec);
  }
}
function renderDetail() {
  const a = document.getElementById("detail"); a.textContent = "";
  const s = D.skills.find(x => x.key === st.sel); if (!s) return;
  a.append(el("span", "lbl", "選んだスキル"));
  const nm = el("div", "mono", s.name); nm.style.cssText = "font-size:18px;overflow-wrap:anywhere"; a.append(nm);
  const tags = el("div", "tags");
  tags.append(el("span", "tag", D.categories[s.category]));
  tags.append(el("span", "tag", s.phases.length ? s.phases.map(n => D.phases[n - 1]).join("・") : "工程の外"));
  if (s.folder.startsWith("隔離/")) tags.append(el("span", "tag iso", "手直しが要るので隔離"));
  a.append(tags, el("p", "desc", s.desc));
  const kv = el("div", "kv");
  kv.append(el("span", "lbl", "場所"), el("span", "mono", s.path), el("span", "lbl", "中身"), el("span", "", "SKILL.md ・ references " + s.refs + " ・ scripts " + s.scripts));
  a.append(kv);
  const rel = el("div", "sec"); rel.append(el("h3", "", "連携するスキル"));
  const pairs = [];
  D.flows.forEach(f => { if (f[1] === s.name) pairs.push(["前", f[0]]); });
  D.flows.forEach(f => { if (f[0] === s.name) pairs.push(["次", f[1]]); });
  const found = pairs.map(p => [p[0], D.skills.find(x => x.name === p[1] && x.folder.startsWith("隔離/") === s.folder.startsWith("隔離/")) || D.skills.find(x => x.name === p[1])]).filter(p => p[1]);
  if (!found.length) rel.append(el("span", "note", "前後につながるスキルはない"));
  found.forEach(p => { const r = el("div", "rel"); r.append(el("span", "lbl", p[0]), chip(p[1])); rel.append(r); });
  a.append(rel);
  const mm = el("div", "sec"); mm.append(el("h3", "", "マインドマップ"));
  if (s.mindmap) {
    const f = el("iframe"); f.src = encodeURI(s.mindmap); f.title = s.name + " のマインドマップ"; f.loading = "lazy";
    const o = el("a", "open", "マインドマップを開く"); o.href = encodeURI(s.mindmap); o.target = "_blank"; o.rel = "noopener";
    mm.append(f, o);
  } else {
    mm.append(el("div", "empty", "まだない。隔離のスキルは、作り直すときに、スキル drawing-skill-mindmap で references/スキルの構成.html に作る。"));
  }
  a.append(mm);
}
function render() {
  document.querySelectorAll(".views button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === st.view)));
  renderMain(); renderDetail();
}
document.querySelectorAll(".views button").forEach(b => b.addEventListener("click", () => {
  st.view = b.dataset.view; try { localStorage.setItem("skill-catalog-view", st.view); } catch (e) {} render();
}));
document.getElementById("meta").textContent = "agent-toolkit / payload ・ " + D.skills.length + " 本 ・ すべて公開";
render();
</script>
</body>
</html>
`;

if (process.argv.includes("--check")) {
  const now = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
  if (now !== html) { console.error("payload/スキルの一覧.html が古いです。node scripts/build-skill-catalog.mjs で作り直してください。"); process.exit(1); }
  console.log("payload/スキルの一覧.html は最新です。");
} else {
  fs.writeFileSync(out, html);
  const by = {}; skills.forEach((s) => { by[s.category] = (by[s.category] || 0) + 1; });
  console.log(`payload/スキルの一覧.html を書きました(${skills.length} 本)。`, JSON.stringify(by));
}
