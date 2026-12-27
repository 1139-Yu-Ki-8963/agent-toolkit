// 同じスキルの名前が 2 つあるときに止まることと、詳細の帯の文を確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkSkillNames } from "../check-skill-names.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const items = [{ id: "checking-invoices", kind: "スキル", ja: "請求書を点検して、合わない行を出す" }];

test("物の表と目的の流れで名前が違うスキルは、スキルの名前と 2 つの文を出して止める", () => {
  const errors = checkSkillNames(items, [{ name: "checking-invoices", ja: "請求書を点検する" }]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /checking-invoices/);
  assert.match(errors[0], /「請求書を点検して、合わない行を出す」/);
  assert.match(errors[0], /「請求書を点検する」/);
});

test("名前が同じスキルと、目的の流れに名前を持たないスキルは、止めない", () => {
  assert.deepEqual(checkSkillNames(items, [{ name: "checking-invoices", ja: items[0].ja }]), []);
  assert.deepEqual(checkSkillNames(items, []), []);
});

// 作った一覧の HTML から帯を作る関数を取り出し、DOM の代わりの小さな部品で動かして、画面に出る文を読む
function bandText(item) {
  const html = fs.readFileSync(path.join(root, "payload/スキルと規約の一覧.html"), "utf8");
  const source = html.match(/^function fromBand\(g, item\) \{[\s\S]*?^\}/m)[0];
  const node = (text = "") => ({ text, children: [], appendChild(c) { this.children.push(c); }, addEventListener() {} });
  const textOf = (n) => n.text + n.children.map(textOf).join("");
  const el = (tag, cls, text) => node(text || "");
  const fromBand = new Function("el", "document", "ITEM", `${source}; return fromBand;`)(el, { createTextNode: node }, { x: { ja: "請求書を点検する" } });
  return textOf(fromBand({ steps: [{ s: "other" }, { human: "人" }, { s: "x" }] }, item).children[0]);
}

test("工程から開いた帯の文は、頭に「工程」と工程の名前を持ち、「番目」と「の」が続く", () => {
  assert.equal(bandText({ id: "x", phase: "製造" }), "工程「製造」の「請求書を点検する」から開きました。このセットの 2 番目の手順で使います。");
});

test("「全工程で使う物」から開いた帯の文は、頭に「工程」を付けない", () => {
  assert.equal(bandText({ id: "x", phase: "*" }), "「全工程で使う物」の「請求書を点検する」から開きました。このセットの 2 番目の手順で使います。");
});
