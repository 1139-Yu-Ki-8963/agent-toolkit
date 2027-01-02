// 禁止語を止める textlint の規則。文を単語に分け、DB の表 banned_word の単語の並びと比べる。「足す」の行は、「足した」も見つける(基本の形で比べるため)
// 呼び方: textlint に --rulesdir <このフォルダ> を渡す。例外の言葉は、.textlintrc.json の allowlist に書く
"use strict";
const { openDb } = require("./open-db.cjs");
// 単語に分けるライブラリは、動いている textlint と同じ node_modules にある物を使う。このフォルダには node_modules がない
const { tokenize } = require.main.require("kuromojin");

const fits = (token, want) => want.every(([key, values]) => values.includes(token[key]));

const db = openDb();
// 欄の値は、1 つでも一覧でも書ける。一覧のときは、どれか 1 つと同じなら合う
const wantsOf = (json) => JSON.parse(json).map((want) => Object.entries(want).map(([key, value]) => [key, [value].flat()]));
const entries = db.prepare("SELECT message, tokens FROM banned_word ORDER BY id").all().map((r) => ({ message: r.message, wants: wantsOf(r.tokens) }));
db.close();

module.exports = (context) => {
  const { Syntax, RuleError, report, getSource } = context;
  return {
    async [Syntax.Str](node) {
      const tokens = await tokenize(getSource(node));
      const matched = entries.map(() => 0);  // 項目ごとの、並びの先頭から続けて合った単語の数。文ごとに 0 から数える
      tokens.forEach((token, i) => entries.forEach(({ message, wants }, n) => {
        matched[n] = fits(token, wants[matched[n]]) ? matched[n] + 1 : 0;
        if (matched[n] < wants.length) return;
        report(node, new RuleError(message, { index: tokens[i - wants.length + 1].word_position - 1 }));
        matched[n] = 0;
      }));
    },
  };
};
