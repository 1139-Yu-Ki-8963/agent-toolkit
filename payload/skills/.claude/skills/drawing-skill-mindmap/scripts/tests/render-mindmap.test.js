#!/usr/bin/env node
// render-mindmap.js のテスト。node render-mindmap.test.js で流し、失敗があれば終了コード 1 で終わる。
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert");
const { check, render, main } = require("../render-mindmap.js");

const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "mindmap-test-"));
let failed = 0;

function t(name, fn) {
  try {
    fn();
    process.stdout.write("ok " + name + "\n");
  } catch (e) {
    failed++;
    process.stdout.write("NG " + name + ": " + e.message + "\n");
  }
}

function leaf(n, t) {
  return { n, t: t || "", k: [] };
}

function makeSkill(files) {
  const dir = fs.mkdtempSync(path.join(tmp, "skill-"));
  fs.writeFileSync(path.join(dir, "SKILL.md"), "---\nname: x\n---\n");
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), "x");
  }
  return dir;
}

function data(refKids, scriptKids, other) {
  const k = [
    { n: "一言で", t: "branch", k: [{ n: "何をするか", t: "", k: [leaf("語")] }] },
    leaf("入力", "branch"),
    leaf("出力", "branch"),
    leaf("フロー", "branch"),
    { n: "リファレンス", t: "branch", k: refKids },
    { n: "スクリプト", t: "branch", k: scriptKids },
  ];
  if (other) k.push({ n: "ほかのファイル", t: "branch", k: other });
  return { title: "x", root: { n: "x", t: "skill", k } };
}

try {
  t("フォルダがないスキルは、2 本の枝に「なし」を 1 つずつ持てば通る", () => {
    const dir = makeSkill([]);
    assert.deepStrictEqual(check(data([leaf("なし", "none")], [leaf("なし", "none")]), dir), []);
  });

  t("フォルダがないのに「なし」がないと NG", () => {
    const dir = makeSkill([]);
    assert.strictEqual(check(data([], [leaf("なし")]), dir).length, 1);
  });

  t("枝の順が違うと NG", () => {
    const dir = makeSkill([]);
    const d = data([leaf("なし")], [leaf("なし")]);
    d.root.k.reverse();
    assert.match(check(d, dir)[0], /順でない/);
  });

  t("references の下のフォルダとファイル、scripts の下のテストの枠を、パスでたどれる", () => {
    const dir = makeSkill(["references/a.md", "references/見本/b.html", "references/スキルの構成.html", "scripts/r.js", "scripts/tests/r.test.js"]);
    const refs = [leaf("a.md", "file"), { n: "見本/", t: "file", k: [leaf("b.html", "file")] }];
    const scripts = [{ n: "r.js", t: "file", k: [leaf("tests/r.test.js", "file")] }];
    assert.deepStrictEqual(check(data(refs, scripts), dir), []);
  });

  t("枠のないファイルを NG で挙げる", () => {
    const dir = makeSkill(["references/a.md", "scripts/r.js"]);
    const errors = check(data([leaf("なし")], [leaf("r.js")]), dir);
    assert.strictEqual(errors.length, 1);
    assert.match(errors[0], /references|a\.md/);
  });

  t("references と scripts のほかのファイルがあるときは、7 本目の枝を求める", () => {
    const dir = makeSkill(["assets/x.md"]);
    assert.match(check(data([leaf("なし")], [leaf("なし")]), dir)[0], /ほかのファイル/);
    assert.deepStrictEqual(check(data([leaf("なし")], [leaf("なし")], [leaf("assets/x.md", "file")]), dir), []);
  });

  t("「何をするか」の枠が子を持たないと NG", () => {
    const dir = makeSkill([]);
    const d = data([leaf("なし", "none")], [leaf("なし", "none")]);
    d.root.k[0].k[0].k = [];
    assert.match(check(d, dir)[0], /何をするか/);
  });

  t("決まった値でない種類を NG にする", () => {
    const dir = makeSkill([]);
    assert.match(check(data([leaf("なし", "red")], [leaf("なし")]), dir)[0], /種類/);
  });

  t("HTML は、データを持ち、文字 < を逃がす", () => {
    const html = render(data([leaf("<b>")], [leaf("なし")]));
    assert.ok(html.startsWith("<!doctype html>"));
    assert.ok(html.includes("\\u003cb>"));
    assert.ok(!html.includes('"n":"<b>"'));
    assert.ok(html.includes("#map{padding:24px 24px 40px;display:inline-block;width:max-content}"));
  });

  t("main は、通ったときに HTML を書いて 0 を返し、NG のときは書かずに 1 を返す", () => {
    const dir = makeSkill([]);
    const ok = path.join(tmp, "ok.json");
    fs.writeFileSync(ok, JSON.stringify(data([leaf("なし")], [leaf("なし")])));
    const out = path.join(tmp, "out", "スキルの構成.html");
    assert.strictEqual(main([ok, dir, out]), 0);
    assert.ok(fs.existsSync(out));
    const ng = path.join(tmp, "ng.json");
    fs.writeFileSync(ng, JSON.stringify(data([], [])));
    const out2 = path.join(tmp, "out2.html");
    assert.strictEqual(main([ng, dir, out2]), 1);
    assert.ok(!fs.existsSync(out2));
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

process.exit(failed ? 1 : 0);
