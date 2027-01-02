// AI がよく使う言い回しを止める textlint の規則。単語の並びで見つけられない言い回しを、DB の表 banned_phrase の正規表現で見つける
// 呼び方: textlint に --rulesdir <このフォルダ> を渡す
"use strict";
const { openDb } = require("./open-db.cjs");
const blank = (s) => s.replace(/[^\n]/g, " ");
const db = openDb();
const entries = db.prepare("SELECT message, pattern FROM banned_phrase ORDER BY id").all().map((r) => ({ message: r.message, re: new RegExp(r.pattern, "gm") }));
db.close();

module.exports = (context) => {
  const { Syntax, RuleError, report, getSource } = context;
  // 引用する原文(かぎ括弧の中と、引用の段落)と、コードは調べない
  const check = (node) => {
    for (let p = node.parent; p; p = p.parent) if (p.type === Syntax.BlockQuote) return;
    const text = getSource(node).replace(/`[^`]*`/g, blank).replace(/「[^」\n]*」/g, blank);
    for (const e of entries) for (const m of text.matchAll(e.re)) report(node, new RuleError(e.message, { index: m.index }));
  };
  return { [Syntax.Paragraph]: check, [Syntax.Header]: check, [Syntax.TableCell]: check };
};
