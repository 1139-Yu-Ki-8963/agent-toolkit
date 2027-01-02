"use strict";
// 禁止語の元 banned-words.sql を、メモリの中の DB に入れて開く。規則 ai-words.js と ai-phrases.js と、build-dicts.mjs が使う
// DB のファイルは作らない。textlint を動かすたびに元から開くので、作り直しを忘れて古い語で調べることがない。制約に合わない行があれば、ここで止まる
// 拡張子を .cjs にするのは、textlint が、--rulesdir のフォルダの .js と .ts を全部、規則として読み込むため
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

exports.openDb = (file = path.join(__dirname, "banned-words.sql")) => {
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(file, "utf8"));
  return db;
};
