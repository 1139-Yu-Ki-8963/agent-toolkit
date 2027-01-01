// 目的: 一覧の「セットから探す」の、絞り込みの欄、行の分類の文字、詳細の「分類」と「出典」の欄を描く。一覧のページの中に、このまま入れる。
// 計算は facet-search.js が行う。この部品は、ページの D(対象と物)、V(分類の語彙)、ITEM、el、render、renderGoals、selT、mode を使う。
var FS = FACET_SEARCH, flt = { f: {}, sub: "", open: null, showUnknown: false, bad: [] };
function goalWords(g) { var a = []; names(g).forEach(function (p) { a.push(p[0], p[1]); }); return a; }
// 計算に渡す 1 件の並び。at は、D の中の場所
var ALL = [];
D.forEach(function (d, di) { d.goals.forEach(function (g, gi) { ALL.push({ name: g.name, id: g.id, label: g.ext ? g.name : setName(g), line: g.line, target: d.name, words: goalWords(g), c: g.c || {}, g: g, at: [di, gi] }); }); });
function fltState() { return { q: document.getElementById("q").value.trim(), target: selT === null ? "" : D[selT].name, sub: flt.sub, f: flt.f }; }
function fltChosen() { var a = []; V.axes.forEach(function (x) { (flt.f[x.key] || []).forEach(function (id) { a.push({ axis: x, term: FS.term(x.terms, id) }); }); }); return a; }
function fltToggle(key, id, yes) { var a = (flt.f[key] || []).filter(function (x) { return x !== id; }); if (yes) a.push(id); if (a.length) flt.f[key] = a; else delete flt.f[key]; }
function narrowNow() { return window.matchMedia("(max-width:860px)").matches; }
// 条件を URL の ? の後ろに置く。選んだセットは # の後ろにあるので、両方が残る
var fltTimer = null;
function fltUrl() {
  if (EXPORTED) return;
  clearTimeout(fltTimer);
  fltTimer = setTimeout(function () {
    if (mode !== "goal") return;
    var want = FS.toQuery(fltState(), V);
    if (want !== location.search) try { history.replaceState(null, "", location.pathname + want + location.hash); } catch (e) { /* 書き換えの回数の上限。次の変更で書く */ }
  }, 300);
}
function fltRead() {
  var r = FS.fromQuery(location.search, V, D.map(function (d) { return d.name; }));
  flt.f = r.state.f; flt.sub = r.state.sub; flt.bad = r.bad;
  if (r.state.target) selT = D.findIndex(function (d) { return d.name === r.state.target; });
  if (r.state.q) document.getElementById("q").value = r.state.q;
}
// 描き直しても、同じ部品にフォーカスを残す。部品が消えたら、次の条件か、絞り込みのボタンに移す
function keepFocus(draw) {
  var box = document.getElementById("filters"), on = document.activeElement, key = on && box.contains(on) ? on.dataset.fk : null, body = box.querySelector(".fl-body"), top = body ? body.scrollTop : 0;
  draw();
  body = box.querySelector(".fl-body"); if (body) body.scrollTop = top;
  if (!key) return;
  var next = Array.prototype.filter.call(box.querySelectorAll("[data-fk]"), function (e) { return e.dataset.fk === key && e.offsetParent !== null; })[0] || fltFirst();
  if (next) next.focus({ preventScroll: true });
}
function fltFirst() { return Array.prototype.filter.call(document.querySelectorAll("#filters .fl-chip, #filters .fl-b"), function (e) { return e.offsetParent !== null; })[0]; }
function fltClose() {
  var key = flt.open; if (!key) return false;
  flt.open = null; renderFilters();
  var b = document.querySelector('#filters [data-fk="open:' + key + '"]'); if (b) b.focus({ preventScroll: true });
  return true;
}
function fltBox(a, s) {
  var fs = el("fieldset", "fl-set"), n = FS.optionCounts(ALL, s, a, V), group = null, into = null;
  fs.appendChild(el("legend", null, a.name));
  a.terms.forEach(function (t) {
    if (t.retired) return;
    if (!into || (t.group || "") !== group) {
      group = t.group || ""; into = el("div", "fl-opts");
      if (group) { into.setAttribute("role", "group"); into.setAttribute("aria-label", a.name + ": " + group); fs.appendChild(el("p", "fl-g", group)); }
      fs.appendChild(into);
    }
    var l = el("label", "fl-o" + (n[t.id] ? "" : " zero")), c = document.createElement("input");
    c.type = "checkbox"; c.checked = (flt.f[a.key] || []).indexOf(t.id) >= 0; c.dataset.fk = "opt:" + a.key + ":" + t.id; l.title = t.line;
    c.addEventListener("change", function () { fltToggle(a.key, t.id, c.checked); renderGoals(); });
    l.appendChild(c); l.appendChild(el("span", null, t.name)); l.appendChild(el("span", "fl-c", n[t.id] + " 件")); into.appendChild(l);
  });
  return fs;
}
function renderFilters() { keepFocus(drawFilters); }
function drawFilters() {
  var box = document.getElementById("filters"), s = fltState(), chosen = fltChosen(), narrow = narrowNow();
  if (narrow ? flt.open && flt.open !== "all" : flt.open === "all") flt.open = null;
  box.textContent = "";
  var sheet = flt.open === "all";
  ["header", "#domains", ".side", "#pickbar"].forEach(function (q) { document.querySelector(q).inert = sheet; });
  var count = function (axes) { return chosen.filter(function (x) { return axes.indexOf(x.axis) >= 0; }).length; };
  var button = function (key, label, n) {
    var b = el("button", "fl-b" + (n ? " on" : ""), label + (n ? "(" + n + ")" : "")); b.type = "button"; b.dataset.fk = "open:" + key;
    b.setAttribute("aria-expanded", String(flt.open === key)); b.setAttribute("aria-controls", "fl-panel"); b.appendChild(icon("down", 16));
    b.addEventListener("click", function () { if (flt.open === key) { fltClose(); return; } flt.open = key; renderFilters(); if (key === "all") document.querySelector(".fl-x").focus({ preventScroll: true }); });
    return b;
  };
  var always = V.axes.filter(function (a) { return a.always; }), rest = V.axes.filter(function (a) { return !a.always; }), row = el("div", "fl-row");
  if (narrow) row.appendChild(button("all", "絞り込み", chosen.length));
  else {
    row.appendChild(el("span", "fl-t", "絞り込み"));
    always.forEach(function (a) { row.appendChild(button(a.key, a.name, count([a]))); });
    row.appendChild(button("more", "条件を増やす", count(rest)));
  }
  box.appendChild(row);
  var panel = el("div", "fl-panel" + (sheet ? " sheet" : "")); panel.id = "fl-panel"; panel.hidden = !flt.open;
  if (flt.open) {
    var body = el("div", "fl-body");
    (sheet ? V.axes : flt.open === "more" ? rest : always.filter(function (a) { return a.key === flt.open; })).forEach(function (a) { body.appendChild(fltBox(a, s)); });
    panel.appendChild(body);
    if (sheet) {
      var x = el("button", "gbtn go fl-x", FS.run(ALL, s, V).hits.length + " 件を見る"); x.type = "button"; x.dataset.fk = "close"; x.addEventListener("click", fltClose);
      panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); panel.setAttribute("aria-label", "絞り込み"); panel.appendChild(x);
      var sc = el("div", "fl-scrim"); sc.addEventListener("click", fltClose); box.appendChild(sc);
    }
  }
  box.appendChild(panel);
  if (chosen.length) {
    var chips = el("div", "fl-chips");
    chosen.forEach(function (x) {
      var b = el("button", "fl-chip", x.axis.name + ": " + x.term.name + " ×"); b.type = "button"; b.dataset.fk = "chip:" + x.axis.key + ":" + x.term.id; b.setAttribute("aria-label", x.axis.name + ": " + x.term.name + " の条件を外す");
      b.addEventListener("click", function () { fltToggle(x.axis.key, x.term.id, false); renderGoals(); }); chips.appendChild(b);
    });
    var clear = el("button", "fl-clear", "すべて解除"); clear.type = "button"; clear.dataset.fk = "clear";
    clear.addEventListener("click", function () { flt.f = {}; renderGoals(); }); chips.appendChild(clear); box.appendChild(chips);
  }
  if (flt.bad.length) { var m = el("p", "fl-bad", "使えない条件を外しました: " + flt.bad.join("、")); m.setAttribute("role", "status"); box.appendChild(m); }
}
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && flt.open && document.getElementById("ov").hidden && document.getElementById("big").hidden) fltClose(); });
// 0 件のとき。条件を 1 つずつ外した場合の件数を出し、押すと外れる
function emptyBox(s) {
  var box = el("div", "fl-none"), ul = el("ul");
  box.appendChild(el("p", null, "すべての条件に当たる物はありません。条件を 1 つ外すと、次の件数になります。"));
  var add = function (label, next, drop) {
    var n = FS.run(ALL, next, V).hits.length, li = el("li"), b = el("button", "ag", label + " を外す(" + n + " 件)"); b.type = "button";
    b.addEventListener("click", function () { drop(); renderGoals(); var t = fltFirst(); if (t) t.focus({ preventScroll: true }); }); li.appendChild(b); ul.appendChild(li);
  };
  var copy = function (x) { return { q: "q" in x ? x.q : s.q, target: "target" in x ? x.target : s.target, sub: "sub" in x ? x.sub : s.sub, f: x.f || s.f }; };
  if (s.q) add("探す語「" + s.q + "」", copy({ q: "" }), function () { document.getElementById("q").value = ""; });
  if (s.sub) add("サブカテゴリー「" + FS.term(V.subcategories, s.sub).name + "」", copy({ sub: "" }), function () { flt.sub = ""; });
  else if (s.target) add("対象「" + s.target + "」", copy({ target: "" }), function () { selT = null; });
  fltChosen().forEach(function (x) {
    var f = JSON.parse(JSON.stringify(s.f)); f[x.axis.key] = f[x.axis.key].filter(function (id) { return id !== x.term.id; });
    add(x.axis.name + "「" + x.term.name + "」", copy({ f: f }), function () { fltToggle(x.axis.key, x.term.id, false); });
  });
  box.appendChild(ul); return box;
}
function relatedRow(q) {
  var t = FS.related(q, V); if (!t.length) return null;
  var p = el("p", "fl-rel", "意味は違いますが、関連する語: ");
  t.forEach(function (n) { var b = el("button", "ag", n); b.type = "button"; b.addEventListener("click", function () { var i = document.getElementById("q"); i.value = n; i.focus(); renderGoals(); }); p.appendChild(b); });
  return p;
}
// ---- 行と詳細に出す文字 ----
function axisName(key) { return FS.axis(V, key).name; }
function termName(key, id) { var t = FS.term(FS.axis(V, key).terms, id); return t ? t.name : id; }
function listName(list, id) { var t = FS.term(V[list], id); return t ? t.name : id; }
function stateText(key, v, max) {
  if (!v || v.state === "unknown") return "不明";
  if (v.state === "agnostic") return key === "languages" ? "言語非依存" : "依存しない";
  if (v.state === "not-applicable") return "対象外";
  var a = v.values.map(function (x) { return key === "languages" ? termName(key, x.id) : termName(key, x); });
  return max && a.length > max ? a.slice(0, max).join("・") + " ほか " + (a.length - max) : a.join("・");
}
// 行の 1 行の分類。対象外の軸は出さない
function metaText(g) {
  return [["languages", "言語", 3], ["testLevels", "レベル", 0], ["testViews", "視点", 0], ["methods", "手法", 2]].filter(function (r) { var v = g.c[r[0]]; return v && v.state !== "not-applicable"; })
    .map(function (r) {
      var v = g.c[r[0]];
      // 行では、対応度が「未確認」の言語を出さない
      if (r[0] === "languages" && v.values) v = { state: v.state, values: v.values.filter(function (x) { return x.support !== "unverified"; }) };
      return r[1] + ": " + stateText(r[0], v, r[2]);
    }).join(" | ");
}
function hasSkill(g) { return (g.c.parts || []).some(function (p) { return p.kind === "skill"; }); }
function kindText(g) { return termName("kind", g.c.kind) + (hasSkill(g) ? "(付属 skill あり)" : ""); }
// 行の印。多いと読めないので、大事な順に 3 個まで
function toolMarks(g) {
  var a = [];
  if (g.c.adoption !== "adopted") a.push([termName("adoption", g.c.adoption), "mark-wait"]);
  if (FS.isStale(g.c, V, Date.now())) a.push(["要再確認", "mark-wait"]);
  if (g.c.maturity === "preview" || g.c.maturity === "experimental") a.push([termName("maturity", g.c.maturity), "mark-planned"]);
  if (g.c.adoption === "adopted") a.push([termName("adoption", "adopted"), "mark-adopted"]);
  a.push([termName("origin", g.c.origin), "mark-external"]);
  return a.slice(0, 3).map(function (m) { return el("span", "mk " + m[1], m[0]); });
}
function dlRow(dl, name, text, why) { dl.appendChild(el("dt", null, name)); var dd = el("dd", null, text); if (why) dd.appendChild(el("small", null, "根拠: " + why)); dl.appendChild(dd); return dd; }
function classSection(g, target) {
  var c = g.c, sec = el("section", "cls"), dl = el("dl"), ev = c.evidence || {}, off = [], sub = FS.term(V.subcategories, c.subcategory || "");
  sec.appendChild(el("h3", null, "分類"));
  if (target) dlRow(dl, "置き場所", target + (sub ? " > " + sub.name : ""), c.placement && c.placement.reason);
  if (sub && g.stage) dlRow(dl, "使う場面", g.stage);
  dlRow(dl, "種別", kindText(g));
  ["languages", "testLevels", "testViews", "methods"].forEach(function (k) {
    var v = c[k]; if (!v) return;
    if (v.state === "not-applicable") { off.push(axisName(k)); return; }
    dlRow(dl, axisName(k), k === "languages" && v.values ? v.values.map(function (x) { return termName(k, x.id) + "(" + listName("supports", x.support) + ")"; }).join("、") : stateText(k, v).replace(/・/g, "、"), ev[k]);
  });
  if (c.targets && c.targets.values) dlRow(dl, "確かめる物", c.targets.values.map(function (x) { return listName("targets", x); }).join("、"), ev.targets);
  if (c.judgement) dlRow(dl, "判定の仕方", c.judgement.map(function (x) { return listName("judgements", x); }).join("、"));
  if (c.tools) dlRow(dl, axisName("tools"), c.tools.map(function (x) { return termName("tools", x.id) + "(" + listName("needs", x.need) + (x.range ? "。" + x.range : "") + ")"; }).join("、"), ev.tools);
  if (c.runtimes) dlRow(dl, "実行環境", c.runtimes.map(function (x) { return listName("runtimes", x.id) + (x.range ? " " + x.range : ""); }).join("、"));
  if (c.agents) dlRow(dl, "AI エージェント", c.agents.values ? c.agents.values.map(function (x) { return listName("agents", x); }).join("、") : stateText("agents", c.agents), ev.agents);
  if (c.prerequisites) dlRow(dl, "ほかに要るもの", c.prerequisites);
  [["origin", c.origin], ["acquisition", c.acquisition], ["adoption", c.adoption], ["maturity", c.maturity]].forEach(function (r) { var a = [].concat(r[1] || []); if (a.length) dlRow(dl, axisName(r[0]), a.map(function (x) { return termName(r[0], x); }).join("、"), ev[r[0]]); });
  if (c.relations) dlRow(dl, "関係", c.relations.map(function (r) { var o = ALL.filter(function (x) { return x.id === r.id; })[0]; return (o ? o.name : r.id) + "(" + listName("relations", r.type) + ")"; }).join("、"));
  if (off.length) dlRow(dl, "対象外", off.join("、"));
  sec.appendChild(dl); return sec;
}
function linkTo(url) { var a = el("a", null, url); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; }
var PART = { "package": "パッケージ", cli: "コマンド", skill: "付属 skill", action: "GitHub Action" };
// 外部ツールの入れ方。コマンドは、固定した版だけを書く。動画を見ながら読めるように、スマホでも手順を出す
function toolInstall(g) {
  var c = g.c, x = c.install, sec = el("section", "get"), head = el("div", "get-h"), h = el("h3", null, g.name + " の入れ方と使い方"), card = el("section", "g-card"), ol = el("ol");
  h.id = "get-h"; h.tabIndex = -1; sec.setAttribute("aria-labelledby", "get-h"); head.appendChild(h);
  head.appendChild(el("p", null, "固定する版は " + c.pinnedVersion + " です。" + x.checked.text + "(" + x.checked.at + ")"));
  sec.appendChild(head);
  card.appendChild(el("p", null, "先に要るもの: " + x.needs));
  if (x.cautions) { card.appendChild(el("h4", "g-wh", "注意")); var ul = el("ul", "g-warn"); x.cautions.forEach(function (t) { ul.appendChild(el("li", null, t)); }); card.appendChild(ul); }
  x.steps.forEach(function (s, i) { ol.appendChild(getStep(i + 1, s.title, [s.text || ""].filter(Boolean).concat((s.commands || []).map(codeLine)))); });
  card.appendChild(ol); card.appendChild(el("p", null, "やめるとき")); card.appendChild(codeLine(x.remove));
  sec.appendChild(card); return sec;
}
// 外部ツールの詳細の上の部分: 動画と、中身の一覧
function toolTop(g) {
  var box = el("div", "gp-head"), top = el("div", "gp-top"), rel = el("div"), big = el("button", "gp-big"), ul = el("ul");
  big.type = "button"; big.setAttribute("aria-label", g.name + "の動画を開く(" + g.video.seconds + " 秒)"); videoBody(big, g);
  big.addEventListener("click", function () { playTool(g, big); });
  rel.className = "gp-rel one"; rel.appendChild(el("div")).appendChild(el("h3", null, "中身")); rel.firstChild.appendChild(ul);
  g.c.parts.forEach(function (p) { var li = el("li"); li.appendChild(el("span", "kt " + (p.kind === "skill" ? "kind-skill" : "kind-rule"), PART[p.kind])); li.appendChild(el("code", "mono", p.id)); ul.appendChild(li); });
  if (g.video.note) rel.firstChild.appendChild(el("p", "v-note", g.video.note));
  top.appendChild(big); top.appendChild(rel); box.appendChild(top); return box;
}
function playTool(g, from) { var movie = videoEl(g); openBig(g, from, movie); movie.play().catch(function () {}); }
// 外部ツールの詳細。採用済みの物には入れ方を、採用済みでない物には未承認の注意を出す
function openTool(di, gi) {
  var g = D[di].goals[gi], c = g.c, s = c.source, body = document.getElementById("d-body");
  closePreview(); curGoal = null; document.getElementById("save").hidden = true; setBar(null); setMulti(0, 0, null);
  document.getElementById("d-name").textContent = g.name;
  document.getElementById("d-line").textContent = g.line;
  document.getElementById("d-count").textContent = kindText(g);
  body.textContent = "";
  var note = el("div", "tool-note"), marks = el("div", "lg-tags"); toolMarks(g).forEach(function (m) { marks.appendChild(m); }); note.appendChild(marks);
  if (c.adoption !== "adopted") note.appendChild(el("p", null, c.adoption === "candidate" ? "採用は未承認です。版と導入手順は決まっていません。" : "使わないと決めたツールです。"));
  else note.appendChild(el("p", null, "使うと決めたツールです。固定する版は " + c.pinnedVersion + " です。"));
  if (g.video) body.appendChild(toolTop(g));
  body.appendChild(note);
  if (c.adoption === "adopted" && c.install) body.appendChild(toolInstall(g));
  var sec = classSection(g, D[di].name); body.appendChild(sec);
  var src = el("section", "cls"), dl = el("dl"); src.appendChild(el("h3", null, "出典"));
  dlRow(dl, "配布元", "").appendChild(linkTo(s.url));
  if (s.docs) dlRow(dl, "説明", "").appendChild(linkTo(s.docs));
  dlRow(dl, "作者", s.author);
  if (!g.video) dlRow(dl, "中身", c.parts.map(function (p) { return PART[p.kind] + " " + p.id; }).join("、"));
  dlRow(dl, "確かめた日", s.checkedAt + (FS.isStale(c, V, Date.now()) ? "(期限切れ。要再確認)" : ""));
  dlRow(dl, "確かめた版", s.observedVersion === "unknown" ? "不明" : s.observedVersion + (c.pinnedVersion ? "" : "(確かめたときの版で、勧める版ではない)"), c.evidence && c.evidence.source);
  dlRow(dl, "ライセンス", s.license + "(" + s.licenseChecked + " に確認) ").appendChild(linkTo(s.licenseUrl));
  src.appendChild(dl); body.appendChild(src);
  document.getElementById("ov").hidden = false; body.scrollTop = 0;
  document.getElementById("close").focus({ preventScroll: true });
}
