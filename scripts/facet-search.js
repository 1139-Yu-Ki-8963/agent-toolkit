// 目的: 一覧の「セットから探す」の、検索、絞り込み、件数の計算。一覧のページの中に、このまま入れる。テストと、分類を確かめる catalog-facets.mjs は、Node.js で読む。
// 1 件 g は、name、id、label、line、target、words(スキルと規約の名前)、c(分類)を持つ。vocab は catalog/データ/分類.json。画面の部品には触らない。
var FACET_SEARCH = (function () {
  // 全角と半角、大文字と小文字、空白とハイフンの違いをなくす
  function normalize(s) { return String(s).normalize("NFKC").toLowerCase().replace(/[\s\-_\u2010-\u2015\u2212]/g, ""); }
  function axis(vocab, key) { return vocab.axes.filter(function (a) { return a.key === key; })[0]; }
  function term(list, id) { return list.filter(function (t) { return t.id === id; })[0]; }
  function ids(v, key) { return ((v && v.values) || []).map(function (x) { return key === "languages" ? x.id : x; }); }
  // 1 件が持つ値の id の並び
  function valuesOf(g, a) {
    var v = g.c[a.key];
    if (a.stated) return ids(v, a.key);
    if (a.key === "tools") return (v || []).map(function (x) { return x.id; });
    return v === undefined ? [] : [].concat(v);
  }
  // 選んだ語の 1 つに当たるか。返り値は "hit"、"unknown"(不明)、"miss"
  function matchOne(g, a, id) {
    var v = g.c[a.key], have = valuesOf(g, a);
    if (a.stated) {
      if (!v || v.state === "unknown") return "unknown";
      if (v.state === "agnostic") return "hit";
      if (v.state === "not-applicable") return "miss";
    }
    if (a.key === "languages") {
      // 対応度が「未確認」の言語は、不明と同じに扱う。「その他」が未確認なら、挙がっていない言語は、どれも未確認になる
      var own = term(v.values, id), rest = term(v.values, "other");
      if (own) return own.support === "unverified" ? "unknown" : "hit";
      return rest && rest.support === "unverified" ? "unknown" : "miss";
    }
    // 上の語(カバレッジなど)で絞ると、下の語(C0 など)を持つ物も出す
    return have.some(function (h) { var t = term(a.terms, h); return h === id || (t && t.parent === id); }) ? "hit" : "miss";
  }
  // 同じ軸の中は「どれか」、違う軸の間は「すべて」。f は { 軸の key: [id, …] }
  function match(g, f, vocab) {
    var unknown = false;
    for (var i = 0; i < vocab.axes.length; i++) {
      var a = vocab.axes[i], want = f[a.key] || [];
      if (!want.length) continue;
      var r = want.map(function (id) { return matchOne(g, a, id); });
      if (r.indexOf("hit") >= 0) continue;
      if (r.indexOf("unknown") < 0) return "miss";
      unknown = true;
    }
    return unknown ? "unknown" : "hit";
  }
  // 語の全体が、分類の語の表示名か別名に一致したもの
  var SEARCH_AXES = ["languages", "testLevels", "testViews", "methods", "tools", "topics"];
  function wordTerms(vocab, n) {
    var out = [], hit = function (t) { return [t.name].concat(t.aliases || []).some(function (w) { return normalize(w) === n; }); };
    SEARCH_AXES.forEach(function (k) { var a = axis(vocab, k); a.terms.forEach(function (t) { if (hit(t)) out.push({ axis: a, term: t }); }); });
    vocab.subcategories.forEach(function (t) { if (hit(t)) out.push({ sub: true, term: t }); });
    return out;
  }
  function byWord(g, n, vocab) {
    // 2 字までの英数字(TS、JS など)は、ほかの語の途中に当たりやすいので、区切られた 1 語と一致したときだけ当てる
    var short = /^[a-z0-9]{1,2}$/.test(n);
    var has = function (w) { return short ? String(w || "").normalize("NFKC").toLowerCase().split(/[^a-z0-9]+/).indexOf(n) >= 0 : normalize(w || "").indexOf(n) >= 0; };
    if ([g.name, g.id, g.label].concat(g.c.aliases || [], g.words || []).some(has)) return { rank: 1, why: "" };
    var t = wordTerms(vocab, n).filter(function (x) {
      if (x.sub) return g.c.subcategory === x.term.id;
      return valuesOf(g, x.axis).some(function (h) { var own = term(x.axis.terms, h); return h === x.term.id || (own && own.parent === x.term.id); });
    })[0];
    if (t) return { rank: 2, why: (t.sub ? "サブカテゴリー" : t.axis.name) + ": " + t.term.name + "に一致" };
    return has(g.line) ? { rank: 3, why: "" } : null;
  }
  // 検索。当たらなければ null。rank は、1 が名前、2 が分類の語、3 が説明
  function search(g, raw, vocab) {
    var whole = normalize(raw);
    if (!whole) return { rank: 1, why: "" };
    // 「E2E テスト」のように、空白を入れた全体が 1 つの語のときは、分けない
    var parts = wordTerms(vocab, whole).length ? [whole] : raw.normalize("NFKC").split(/\s+/).map(normalize).filter(Boolean);
    var rank = 1, whys = [];
    for (var i = 0; i < parts.length; i++) {
      var r = byWord(g, parts[i], vocab);
      if (!r) return null;
      rank = Math.max(rank, r.rank); if (r.why && whys.indexOf(r.why) < 0) whys.push(r.why);
    }
    return { rank: rank, why: whys.join("、") };
  }
  // 意味は違うが、一緒に探されやすい語
  function related(raw, vocab) {
    var n = normalize(raw), out = [];
    (vocab.related || []).forEach(function (r) {
      if (n && r.words.some(function (w) { return normalize(w) === n; })) r.terms.forEach(function (id) { vocab.axes.forEach(function (a) { var t = term(a.terms, id); if (t && SEARCH_AXES.indexOf(a.key) >= 0) out.push(t.name); }); });
    });
    return out;
  }
  // 全件を、検索、カテゴリー、サブカテゴリー、絞り込みで分ける。s は { q, target, sub, f }
  function run(all, s, vocab) {
    var hits = [], unknown = [];
    all.forEach(function (g) {
      if (s.target && g.target !== s.target) return;
      if (s.sub && g.c.subcategory !== s.sub) return;
      var w = search(g, s.q || "", vocab);
      if (!w) return;
      var m = match(g, s.f || {}, vocab);
      if (m === "hit") hits.push({ g: g, rank: w.rank, why: w.why }); else if (m === "unknown") unknown.push({ g: g, rank: w.rank, why: w.why });
    });
    return { hits: hits, unknown: unknown };
  }
  function without(s, key) { var f = {}; Object.keys(s.f || {}).forEach(function (k) { if (k !== key) f[k] = s.f[k]; }); return { q: s.q, target: s.target, sub: s.sub, f: f }; }
  // 選択肢の横の件数。同じ軸の選択を外し、ほかの条件を当てたあとに、その語に当たる件数
  function optionCounts(all, s, a, vocab) {
    var base = run(all, without(s, a.key), vocab).hits, out = {};
    a.terms.forEach(function (t) { out[t.id] = base.filter(function (h) { return matchOne(h.g, a, t.id) === "hit"; }).length; });
    return out;
  }
  // URL の ? の後ろとの変換。知らない値は捨てて、bad に入れる
  function toQuery(s, vocab) {
    var p = new URLSearchParams();
    if (s.q) p.set("q", s.q);
    if (s.target) p.set("cat", s.target);
    if (s.sub) p.set("sub", s.sub);
    vocab.axes.forEach(function (a) { ((s.f || {})[a.key] || []).forEach(function (id) { p.append(a.param, id); }); });
    var t = p.toString(); return t ? "?" + t : "";
  }
  function fromQuery(text, vocab, targets) {
    var p = new URLSearchParams(text), s = { q: p.get("q") || "", target: "", sub: "", f: {} }, bad = [], cat = p.get("cat"), sub = p.get("sub");
    if (cat) { if (targets.indexOf(cat) >= 0) s.target = cat; else bad.push(cat); }
    if (sub) { var x = term(vocab.subcategories, sub); if (x && s.target === x.target) s.sub = sub; else bad.push(sub); }
    vocab.axes.forEach(function (a) {
      p.getAll(a.param).forEach(function (id) {
        var t = term(a.terms, id);
        if (t && t.retired) t = term(a.terms, t.movedTo);
        if (!t) bad.push(id); else if ((s.f[a.key] = s.f[a.key] || []).indexOf(t.id) < 0) s.f[a.key].push(t.id);
      });
    });
    return { state: s, bad: bad };
  }
  // 確かめ直しの期限を過ぎたか
  function isStale(c, vocab, now) {
    var m = term(axis(vocab, "maturity").terms, c.maturity);
    return !!(c.source && m && m.recheckDays && (now - Date.parse(c.source.checkedAt)) / 864e5 > m.recheckDays);
  }
  return { normalize: normalize, axis: axis, term: term, valuesOf: valuesOf, match: match, search: search, related: related, run: run, without: without, optionCounts: optionCounts, toQuery: toQuery, fromQuery: fromQuery, isStale: isStale };
})();
if (typeof module !== "undefined") module.exports = FACET_SEARCH;
