// AI がよく使う言い回しを止める textlint の規則。単語の並びで見つけられない言い回しを、ai-phrases-dict.json の正規表現で見つける
// 呼び方: textlint に --rulesdir <このフォルダ> を渡す。.textlintrc.json には書かない(--rulesdir を渡さない所で、ほかの検査も全部動かなくなるため)
"use strict";
const fs = require("fs");
const path = require("path");
const blank = (s) => s.replace(/[^\n]/g, " ");

module.exports = (context) => {
  const { Syntax, RuleError, report, getSource } = context;
  const entries = JSON.parse(fs.readFileSync(path.join(__dirname, "ai-phrases-dict.json"), "utf8")).entries.map((e) => ({ message: e.message, re: new RegExp(e.pattern, "gm") }));
  // 引用する原文(かぎ括弧の中と、引用の段落)と、コードは調べない
  const check = (node) => {
    for (let p = node.parent; p; p = p.parent) if (p.type === Syntax.BlockQuote) return;
    const text = getSource(node).replace(/`[^`]*`/g, blank).replace(/「[^」\n]*」/g, blank);
    for (const e of entries) for (const m of text.matchAll(e.re)) report(node, new RuleError(e.message, { index: m.index }));
  };
  return { [Syntax.Paragraph]: check, [Syntax.Header]: check, [Syntax.TableCell]: check };
};
