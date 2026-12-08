#!/usr/bin/env node
// payload/ の SKILL.md と規約の md と scripts/skill-catalog.json から、次の 2 つの HTML を作る。
//   payload/Web開発の工程とスキル.html: Web 開発の 9 工程の行に、使う規約とスキルと未作成の物を並べる
//   payload/スキルと規約の一覧.html: 配布フォルダごとに、規約(中の規則の本文つき)とスキルを並べる
// 使い方: node scripts/build-skill-catalog.mjs [--check]
//   --check: 書かずに、次のどれかに当たれば終了コード 1 で止まる
//     1. 2 つの HTML のどちらかが、今の payload と skill-catalog.json から作ったものと違う
//     2. 配布フォルダの SKILL.md を持つスキルと、skill-catalog.json の folders の skills が 1 対 1 で合わない
//     3. 配布フォルダの規約の md(template を含むパスを除く)と、folders の rules の docs が 1 対 1 で合わない。または、規則を 1 つも取り出せない規約がある
//     4. web の band と rows が指す項目が items にない。rows の数が phases の数と違う。src が 5 つの出どころのどれでもない。または、出どころが「自作」の項目が payload にない
//     5. web の band と rows が指す項目の view(観点)が、空か、web の views にない語を持つ。または、items にあるのに band にも rows にも置いていない項目がある
//     6. web の axis(feature-dev の縦軸)の phases が、rows の添字のすべてを 1 回ずつ、小さい順に続けて持たない。または、axis の add の r が items にない
//   folders にない配布フォルダが payload に増えても、検知しない。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const payload = path.join(root, "payload");
const conf = JSON.parse(fs.readFileSync(path.join(root, "scripts/skill-catalog.json"), "utf8"));
const OUT_WEB = "Web開発の工程とスキル.html";
const OUT_LIST = "スキルと規約の一覧.html";
// 各スキルの説明の図。スキル drawing-skill-mindmap が、この名前で references/ に書く。
const MINDMAP = "references/スキルの構成.html";
const SRC = { 自作: "j", 本体: "h", 公式: "k", 補助: "s", 未作成: "m" };
const ORDER = Object.keys(SRC);
const errors = [];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inline = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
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

// 規則の本文の md を、段落、箇条書き、表の HTML にする。
function bodyHtml(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^\s*```/.test(l)) {
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) { code.push(lines[i]); i++; }
      i++;
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (/^\s*\d+\. /.test(l)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\. /.test(lines[i])) { items.push(`<li>${inline(lines[i].replace(/^\s*\d+\. /, ""))}</li>`); i++; }
      out.push(`<ol class="num">${items.join("")}</ol>`);
      continue;
    }
    if (/^\s*\|/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
      const cells = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r)).map((r) => r.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|")));
      out.push(`<div class="tbl"><table><thead><tr>${cells[0].map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${cells.slice(1).map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (/^\s*- /.test(l)) {
      const items = [];
      while (i < lines.length && /^\s*- /.test(lines[i])) {
        const m = lines[i].match(/^(\s*)- (.*)/);
        items.push(`<li class="lv${Math.min(Math.floor(m[1].length / 2), 3)}">${inline(m[2])}</li>`);
        i++;
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    out.push(`<p>${inline(l.trim())}</p>`);
    i++;
  }
  return out.join("");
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
    const fig = fs.existsSync(path.join(dir, MINDMAP)) ? `${f.dir}/.claude/skills/${s.name}/${MINDMAP}` : "";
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
const axPh = W.axis.flatMap((a) => a.phases);
if (axPh.join() !== W.rows.map((_, i) => i).join() || W.axis.some((a) => a.phases.some((p, k) => k && p !== a.phases[k - 1] + 1))) errors.push("web の axis の phases は、rows の添字のすべてを 1 回ずつ、小さい順に続けて持ってください。");
W.axis.forEach((a) => a.add.filter((x) => x.r && !W.items[x.r]).forEach((x) => errors.push(`web の axis の ${a.label} の ${x.r} が、web の items にありません。`)));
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
// feature-dev の縦軸の 1 区間。広い画面では、受け持つ工程の行と同じ高さに並ぶ。狭い画面では、工程の表の下に積む。
// feature-dev が受け持つ区間は、1 本の帯(axf)にまとめ、帯の中を Phase の区間に分ける。受け持たない区間は、帯の外の点線の箱にする。
const span = (a) => `grid-row:${a.phases[0] + 1}/${a.phases[a.phases.length - 1] + 2}`;
const segHtml = (a) => {
  const ks = [...new Set(a.add.map((x) => x.k))];
  const val = (x) => x.r ? `<button type="button" class="axr" data-id="${esc(x.r)}">${esc(detail[x.r].ja)}</button>` : esc(x.t);
  return `<span class="axp">${esc(a.label)}</span><span class="axw">${esc(a.phases.map((p) => conf.phases[p]).join("・"))}</span><p class="axd">${esc(a.does)}</p><dl>${ks.map((k) => `<dt>${esc(a.out ? "進む先" : k === "承認" ? "承認の場面" : "足す" + k)}</dt><dd>${a.add.filter((x) => x.k === k).map(val).join("")}</dd>`).join("")}</dl>`;
};
const inAx = W.axis.filter((a) => !a.out);
const axisHtml = (a) => {
  if (a.out) return `<li class="ax out" style="${span(a)}">${segHtml(a)}</li>`;
  if (a !== inAx[0]) return "";
  const first = inAx[0].phases[0], last = inAx[inAx.length - 1].phases.slice(-1)[0];
  return `<li class="ax axf" style="grid-row:${first + 1}/${last + 2}"><span class="axt">feature-dev が受け持つ範囲<br>${esc(conf.phases[first])}〜${esc(conf.phases[last])}</span>${inAx.map((s) => `<div class="axs" style="grid-row:${s.phases[0] - first + 1}/${s.phases[s.phases.length - 1] - first + 2}">${segHtml(s)}</div>`).join("")}</li>`;
};
const total = count(useIds);
const rowsHtml = W.rows.map((ids, i) => {
  const c = count(ids);
  // どの行も、カテゴリーの段に分ける。段の順は web の cats の順。段の中は、規約の行とスキルの行に分ける。
  const u = [...new Set(ids)].filter((id) => W.items[id]);
  const cs = W.cats.filter((k) => u.some((id) => W.items[id].cat === k));
  const body = `<div class="segs">${cs.map((k) => { const m = u.filter((id) => W.items[id].cat === k); return `<div class="seg"><div class="sh"><b>${esc(k)}</b><span>${esc(viewNote(m))} ・ ${m.length}</span></div>${line(m, "規約")}${line(m, "スキル")}</div>`; }).join("")}</div>`;
  const ax = W.axis.find((a) => a.phases[0] === i);
  return `<li class="row box${c.use ? "" : " empty"}" style="grid-row:${i + 1}"><div class="ph"><span class="num">${i + 1}</span><div class="pt"><h3>${esc(conf.phases[i])}</h3><span class="cnt">使える ${c.use}・未作成 ${c.miss}</span>${c.use ? "" : `<span class="none">使える物がない</span>`}</div></div>${body}</li>${ax ? axisHtml(ax) : ""}`;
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
.concept{padding:16px 24px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:10px}
.concept h2{margin:0;font-size:15px}
.cps{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:10px}
.cp{background:var(--sf);border:1px solid var(--line);border-radius:8px;padding:12px 14px;display:flex;flex-direction:column;gap:6px;font-size:13px;line-height:1.7}
.cp h3{margin:0;font-size:13px}.cp p{margin:0}
main{container-type:inline-size}
.ax,.axh{order:1}
.axh{font-size:15px;font-weight:700;line-height:28px;margin-top:8px}
.ax{background:var(--xf);border:1px solid var(--xb);border-left:6px solid var(--ac);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;font-size:13px;line-height:1.6}
.ax.out{background:transparent;border:1.5px dashed var(--mb);border-left:6px dashed var(--mb)}
.axf{padding:0;gap:0}.axt{font-size:12px;line-height:1.6;font-weight:700;color:#FFFFFF;background:var(--ac);padding:6px 14px;border-radius:4px 8px 0 0}
:root[data-theme="dark"] .axt{color:#10151D}@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .axt{color:#10151D}}
.axs{display:flex;flex-direction:column;gap:4px;padding:12px 14px}.axs+.axs{border-top:2px dashed var(--xb)}
.axp{font-size:15px;font-weight:700}.axw{font-size:12px;font-weight:700;color:var(--sub)}
.axd{margin:0}
.ax dl{margin:4px 0 0;display:flex;flex-direction:column;gap:2px}.ax dt{font-size:12px;font-weight:700;color:var(--sub);margin-top:4px}.ax dd{margin:0;display:flex;flex-direction:column;align-items:flex-start;gap:2px}
.axr{font:inherit;font-size:13px;text-align:left;color:var(--ac);background:none;border:0;padding:2px 0;min-height:24px;cursor:pointer;text-decoration:underline}
@container (min-width:700px){ol.rows{display:grid;grid-template-columns:minmax(0,1fr) 230px;align-items:stretch}.rows>.row{grid-column:1}.ax{grid-column:2}.axh{display:none}.axf{display:grid;grid-template-rows:subgrid;row-gap:12px}.axt{position:absolute;top:0;left:0;right:0}.axf{position:relative}.axs{padding-top:12px}.axs:first-of-type{padding-top:66px}}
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
<div class="ttl"><span class="lbl">配布フォルダ payload の案内 ①</span><h1>Web 開発の工程とスキル</h1><p>工程ごとに、カテゴリーと観点で分けて、使える規約とスキルと、まだない物を並べています。工程の表の右の縦軸は、feature-dev のどの Phase がどの工程を受け持つかを示します(狭い画面では、工程の表の下に出ます)。項目を選ぶと、横に詳細が出ます(狭い画面では、詳細の欄へ移ります)。</p></div>
<dl class="stats"><div><dt>使える物</dt><dd>${total.use}</dd></div><div class="miss"><dt>未作成</dt><dd>${total.miss}</dd></div><div><dt>使える物が 0 の工程</dt><dd>${emptyPhases}</dd></div></dl>
</header>
<section class="concept" aria-labelledby="cp-h"><h2 id="cp-h">feature-dev を中心にする考え方</h2><div class="cps">${W.concept.map((c) => `<div class="cp"><h3>${esc(c.h)}</h3>${c.p.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`).join("")}</div></section>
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
<li class="axh">feature-dev の縦軸</li>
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
document.querySelectorAll(".card, .axr").forEach((b) => b.addEventListener("click", () => { last = b; show(b.dataset.id, true); }));
$("dt-back").addEventListener("click", (e) => { if (last) { e.preventDefault(); last.scrollIntoView({ block: "center" }); last.focus(); } });
show(${JSON.stringify(FIRST)}, false);
</script>
</body>
</html>
`;

// ---- ② スキルと規約の一覧 ----
const lower = (s) => s.toLowerCase();
const ruleHtml = (r) => `<details class="rule" data-text="${esc(lower(r.ja + " " + r.name))}"><summary><span class="pill sq">規約</span><span class="ja">${esc(r.ja)}</span><span class="en">${esc(r.name)}</span><span class="lbl">${r.unit} ${r.count}</span></summary>
<div class="in">${r.extra ? `<p class="lbl">${esc(r.extra)}</p>` : ""}${r.groups.map((g) => `<div class="grp" data-text="${esc(lower(g.label))}">${g.label ? `<p class="lbl">${esc(g.label)}</p>` : ""}<ol>${g.items.map((it) => `<li data-text="${esc(lower(it.title))}"><details><summary>${it.no ? `<span class="no">${esc(it.no)}</span>` : ""}<span>${esc(it.title)}</span></summary><div class="body">${bodyHtml(it.body)}</div></details></li>`).join("")}</ol></div>`).join("")}</div></details>`;
const skillHtml = (s) => `<details class="skill" data-text="${esc(lower(s.ja + " " + s.name))}"><summary><span class="stg">${esc(s.stage || "")}</span><span class="ja">${esc(s.ja)}</span><span class="en">${esc(s.name)}</span><span class="pm" aria-hidden="true"></span></summary><div class="in"><p>${esc(s.desc)}</p><p class="en">${esc(s.loc)}</p>${s.fig ? `<a href="${esc(s.fig)}">スキルの構成の図を開く</a>` : ""}</div></details>`;
const nRules = folders.reduce((a, f) => a + f.rules.length, 0), nSkills = folders.reduce((a, f) => a + f.skills.length, 0);
const catHtml = (name, note, n, inner) => `<div class="cat"><div class="sh"><b>${esc(name)}</b><span>${note ? esc(note) + " ・ " : ""}${n}</span></div>${inner}</div>`;
const sectionsHtml = folders.map((f) => `<section id="f-${f.dir}" class="folder" aria-labelledby="f-${f.dir}-h">
<div class="fh"><h2 id="f-${f.dir}-h">${esc(f.title)}</h2><span class="en">payload/${f.dir}/</span></div>
<div class="blk"><h3>規約 ${f.rules.length}</h3>${f.rules.length ? ["常に", "条件付き"].map((k) => { const m = f.rules.filter((r) => r.load === k); return m.length ? catHtml(k === "常に" ? "常に読み込む" : "条件付きで読み込む", k === "常に" ? "" : "決まったファイルを触るとき", m.length, `<div class="rules">${m.map(ruleHtml).join("\n")}</div>`) : ""; }).join("\n") : `<p class="empty">このフォルダには規約はありません。</p>`}</div>
<div class="blk"><h3>スキル ${f.skills.length}</h3>${f.groups ? f.groups.map((g) => { const m = f.skills.filter((s) => s.cat === g.name); return catHtml(g.name, g.note, m.length, `<div class="list">${m.map(skillHtml).join("\n")}</div>`); }).join("\n") : `<div class="list">${f.skills.map(skillHtml).join("\n")}</div>`}</div>
</section>`).join("\n");

const htmlList = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>スキルと規約の一覧</title>
<style>
${BASE_CSS}
header{flex-direction:column;align-items:stretch}
.top-row{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px 32px;align-items:flex-end;align-content:flex-start}
.top-row .ttl{flex:1 1 420px}
.search{display:flex;flex-direction:column;gap:4px;flex:0 1 360px;min-width:0}
.search input{font:inherit;font-size:14px;min-height:44px;padding:0 12px;border:1px solid var(--sub);border-radius:8px;background:var(--bg);color:var(--ink);width:100%}
#status{margin:0;font-size:12px;color:var(--sub)}
.body-wrap{display:flex;flex-wrap:wrap;align-items:flex-start;gap:24px;padding:24px}
nav{flex:1 1 220px;min-width:0;display:flex;flex-direction:column;gap:8px}
nav a{display:flex;flex-direction:column;gap:2px;padding:10px 12px;background:var(--sf);border:1px solid var(--line);border-radius:8px;text-decoration:none;color:var(--ink)}
nav a .en{font-size:13px;color:var(--ink)}
nav a .nc{font-size:12px;color:var(--sub)}
main{flex:999 1 760px;min-width:0;display:flex;flex-direction:column;gap:28px}
.folder{display:flex;flex-direction:column;gap:14px}
.fh{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;border-bottom:2px solid var(--ink);padding-bottom:8px}
.fh h2{margin:0;font-size:20px}
.blk{display:flex;flex-direction:column;gap:14px}
.cat{display:flex;flex-direction:column;gap:6px}.rules{display:flex;flex-direction:column;gap:8px}
.sh{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px}.sh b{font-size:13px}.sh span{font-size:12px;color:var(--sub)}.blk h3{margin:0;font-size:14px;color:var(--sub)}
summary{cursor:pointer;list-style:none;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;padding:12px 14px;min-height:44px}
summary::-webkit-details-marker{display:none}
summary::before{content:"＋";font-weight:700;color:var(--sub);width:1em;flex:0 0 1em}
details[open]>summary::before{content:"−"}
.ja{font-size:15px;font-weight:700;line-height:1.45}
.pill{font-size:11px;font-weight:700;border:1px solid var(--sub);color:var(--sub);padding:0 8px;line-height:18px}
.pill.sq{border-radius:0}.pill.rd{border-radius:9px}
.rule{background:var(--sf);border:1px solid var(--ink);border-radius:2px}
.in{border-top:1px solid var(--line);padding:10px 14px 14px;display:flex;flex-direction:column;gap:10px;font-size:13px;line-height:1.7}
.in p{margin:0}
.grp{display:flex;flex-direction:column;gap:4px}
.grp ol{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px}
.grp li details{border:1px solid var(--line);border-radius:2px;background:var(--bg)}
.grp li summary{padding:8px 12px;font-size:14px}
.no{font-size:12px;color:var(--sub)}
.body{padding:4px 14px 12px 36px;display:flex;flex-direction:column;gap:6px;font-size:13px;line-height:1.75}
.body p{margin:0}.body ul,.body ol.num{margin:0;padding-left:1.2em}
.body pre{margin:0;padding:8px 10px;background:var(--sf);border:1px solid var(--line);border-radius:4px;overflow-x:auto;font-size:12px;line-height:1.5}
.body li.lv1{margin-left:1.2em}.body li.lv2{margin-left:2.4em}.body li.lv3{margin-left:3.6em}
.tbl{overflow-x:auto}.tbl table{border-collapse:collapse;font-size:12px}.tbl th,.tbl td{border:1px solid var(--line);padding:4px 8px;text-align:left;vertical-align:top}
code{font-size:.92em;overflow-wrap:anywhere}
.list{background:var(--sf);border:1px solid var(--line);border-radius:6px}
.skill:not([hidden])~.skill:not([hidden]){border-top:1px solid var(--line)}
.skill>summary{display:grid;grid-template-columns:96px minmax(0,1fr) minmax(0,1fr) auto;gap:4px 12px;align-items:baseline}
.skill>summary::before{content:none}
.skill .stg{font-size:12px;color:var(--sub)}
.skill .ja{font-size:14px;font-weight:700;word-break:auto-phrase;line-break:strict}
.skill .en{font-size:12.5px;overflow-wrap:anywhere}
.skill .pm::before{content:"＋";font-weight:700;color:var(--sub)}
.skill[open] .pm::before{content:"−"}
@media (max-width:560px){.skill>summary{grid-template-columns:minmax(0,1fr) auto}.skill .stg,.skill .ja,.skill .en{grid-column:1}.skill .pm{grid-column:2;grid-row:1}.skill .stg:empty{display:none}}
.empty,#none{margin:0;padding:12px 14px;border:1px dashed var(--sub);border-radius:2px;font-size:13px;color:var(--sub)}
#none{padding:24px;text-align:center;border-radius:8px}
</style>
</head>
<body>
<header>
<div class="top-row">
<div class="ttl"><span class="lbl">配布フォルダ payload の案内 ②</span><h1>スキルと規約の一覧</h1><p>スキルは、呼ぶと決まった手順で作業する道具です。規約は、呼ばなくても読み込まれて守られる決まりで、常に読み込まれるものと、決まったファイルを触るときに読み込まれるものがあります。規約を開くと、中の規則が出ます。</p></div>
<div class="search"><label class="lbl" for="q">名前、一言、規則の見出しで探す</label><input id="q" type="search" autocomplete="off" placeholder="例: コミット、テスト、design"></div>
</div>
<p id="status" aria-live="polite">${folders.length} つの配布フォルダに、規約 ${nRules} 本とスキル ${nSkills} 本があります。</p>
</header>
<div class="body-wrap">
<nav aria-label="配布フォルダ">${folders.map((f) => `<a href="#f-${f.dir}" data-f="f-${f.dir}"><span class="en">${f.dir}/</span><span class="nc">規約 <span class="nr">${f.rules.length}</span>・スキル <span class="ns">${f.skills.length}</span></span></a>`).join("")}</nav>
<main>
${sectionsHtml}
<p id="none" hidden></p>
</main>
</div>
<script>
const INIT = document.getElementById("status").textContent;
const q = document.getElementById("q");
let saved = null; // 検索の前の開閉
q.addEventListener("input", () => {
  const v = q.value.trim().toLowerCase(); let n = 0;
  if (v && !saved) saved = new Map([...document.querySelectorAll("details")].map((d) => [d, d.open]));
  document.querySelectorAll(".folder").forEach((f) => {
    let nr = 0, ns = 0;
    f.querySelectorAll(".rule").forEach((r) => {
      const self = !v || r.dataset.text.includes(v); let hit = 0;
      r.querySelectorAll(".grp").forEach((g) => {
        let gh = 0; const gl = v && g.dataset.text.includes(v);
        g.querySelectorAll(":scope > ol > li").forEach((li) => { const own = v && li.dataset.text.includes(v); const ok = self || gl || own; li.hidden = !ok; if (ok) gh++; if (v) li.firstElementChild.open = saved.get(li.firstElementChild) || own; });
        g.hidden = !gh; hit += gh;
      });
      const ok = self || hit > 0; r.hidden = !ok; if (ok) nr++;
      if (v) r.open = ok;
    });
    f.querySelectorAll(".skill").forEach((s) => { const ok = !v || s.dataset.text.includes(v); s.hidden = !ok; if (ok) ns++; });
    f.querySelectorAll(".cat").forEach((c) => { c.hidden = !!v && !c.querySelector(".rule:not([hidden]), .skill:not([hidden])"); });
    f.querySelectorAll(".blk").forEach((b) => { b.hidden = !!v && !b.querySelector(".rule:not([hidden]), .skill:not([hidden])"); });
    f.hidden = !!v && nr + ns === 0; n += nr + ns;
    const a = document.querySelector('nav a[data-f="' + f.id + '"]'); a.hidden = f.hidden;
    a.querySelector(".nr").textContent = nr; a.querySelector(".ns").textContent = ns;
  });
  if (!v && saved) { saved.forEach((o, d) => { d.open = o; }); saved = null; }
  document.getElementById("status").textContent = v ? "「" + q.value.trim() + "」に当たる規約とスキル: " + n + " 件" : INIT;
  const none = document.getElementById("none"); none.hidden = !v || n > 0; none.textContent = "「" + q.value.trim() + "」に当たる規約とスキルはありません。";
});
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
  console.log(`payload/${OUT_WEB}(使える ${total.use}、未作成 ${total.miss})と payload/${OUT_LIST}(規約 ${nRules}、スキル ${nSkills})を書きました。`);
}
