#!/usr/bin/env node
// 目的: 前の回に決めた仮を決め直す流れ(挙げた番号だけが前の値つきで材料に入る、決め直した値が新しい版の JSON と HTML に入る、今は決めないは前の値のまま、決めた記録は後ろの行が有効、無い番号は止まる)を、架空の入力で確かめる
// 引数: なし(node --test で実行する)
// 読むもの: ../ のスクリプトと、make-sample-input/テストケース-単体.json
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import { argv } from './呼び方.mjs';
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AJV_SKIP } from "../../../共通/scripts/tests/ajv-skip.mjs";

const scripts = fileURLToPath(new URL("..", import.meta.url));
const roots = [];
after(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
const run = (script, ...args) => {
  const r = spawnSync("node", argv(scripts, script, args), { encoding: "utf8" });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const ok = (script, ...args) => {
  const r = run(script, ...args);
  assert.equal(r.code, 0, `${script}: ${r.err}`);
  return r;
};
const read = (p) => JSON.parse(readFileSync(p, "utf8"));

function setup() {
  const root = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "redo-"));
  roots.push(root);
  const src = join(root, "テストケース-単体.json");
  cpSync(join(scripts, "tests", "make-sample-input", "テストケース-単体.json"), src);
  const out = join(root, "出力");
  mkdirSync(out);
  return { root, src, out, record: join(out, "決めた記録-単体.json"), n: 0 };
}

// 1 回分の実行を始め、step 4-2 までを流す。request は依頼の文面
function start(s, request = "テストケース-単体.json の仮を決めて。") {
  const tmp = join(s.root, `一時-${++s.n}`);
  mkdirSync(tmp);
  const requestPath = join(tmp, "依頼の文.txt");
  writeFileSync(requestPath, request);
  ok("read-test-cases.mjs", s.src, tmp);
  ok("select-carried-decisions.mjs", s.src, s.out, tmp);
  return { tmp, requestPath, materials: run("make-materials.mjs", s.src, tmp, "--依頼の文", requestPath) };
}
const materialsOf = (tmp) => read(join(tmp, "仮ごとの材料の一覧.json"))["材料"];
function ask(tmp, only) {
  return JSON.parse(ok("decide-ask-mode.mjs", tmp, ...(only ? ["--仮", only.join(",")] : [])).out);
}
function decide(tmp, group, lines) {
  writeFileSync(join(tmp, `使う人の答えの文-${group}.txt`), lines.join("\n"));
  ok("make-decisions.mjs", tmp, "鈴木", "--日", "2026-12-20");
  return read(join(tmp, "決めた値の一覧.json"));
}
function write(s, tmp) {
  const appended = run("append-records.mjs", s.src, tmp, s.out);
  assert.ok([0, 4].includes(appended.code), appended.err);
  for (const w of JSON.parse(appended.out)["書く一覧"]) cpSync(w["一時フォルダの中のパス"], w["書く先"]);
  return JSON.parse(ok("make-new-version.mjs", s.src, tmp, s.out).out);
}
// 前の回: 仮-1 と仮-4 を決め、ほかは決めない
function firstRun() {
  const s = setup();
  const r = start(s);
  assert.equal(r.materials.code, 0, r.materials.err);
  ask(r.tmp);
  decide(r.tmp, 1, ["仮-1: /members/new", "仮-4: 「年齢を入れてください」"]);
  write(s, r.tmp);
  return s;
}
const valueOf = (list, n) => list["決めた値"].find((v) => v["仮の番号"] === n);

test("番号を挙げると、確定済みの仮が前の値つきで材料に入る。挙げないと入らない", { skip: AJV_SKIP }, () => {
  const s = firstRun();
  const plain = start(s);
  assert.deepEqual(materialsOf(plain.tmp).map((m) => m["仮の番号"]), [2, 3]);
  const redo = start(s, "テストケース-単体.json の 仮-4 を決め直して");
  assert.deepEqual(materialsOf(redo.tmp).map((m) => m["仮の番号"]), [2, 3, 4]);
  assert.equal(materialsOf(redo.tmp)[2]["前の決定"]["決めた値"], "「年齢を入れてください」");
  // 「決め直」と書いていない文の番号は、読まない
  const other = start(s, "仮-4 はそのままでよい。仮を決めて。");
  assert.deepEqual(materialsOf(other.tmp).map((m) => m["仮の番号"]), [2, 3]);
  const many = start(s, "仮-1、４ を決め直して");
  assert.deepEqual(materialsOf(many.tmp).map((m) => m["仮の番号"]), [1, 2, 3, 4]);
});

test("決め直した値が、新しい版の JSON と HTML と決めた記録に入り、前の値と新しい値が表示される", { skip: AJV_SKIP }, () => {
  const s = firstRun();
  const before = read(s.record)["決めた記録"];
  const r = start(s, "仮-4 を決め直して");
  assert.match(ask(r.tmp)["質問の文の一覧"][0]["質問の文"], /前の回に決めた値: 「年齢を入れてください」\n- 今回の新しい値: まだない/);
  const list = decide(r.tmp, 1, ["仮-4: 「年齢は数字で入れてください」"]);
  assert.equal(valueOf(list, 4)["前の値"], "「年齢を入れてください」");
  assert.equal(valueOf(list, 4)["由来"], "今回の答え");
  assert.equal(list["決めた値"].filter((v) => v["仮の番号"] === 4).length, 1);
  assert.match(ok("../../共通/scripts/shared/書き出す.mjs", "決まり/決めた値の表示.sql", `一覧=${join(r.tmp, "決めた値の一覧.json")}`).out, /- 前の値: 「年齢を入れてください」\n- 新しい値: 「年齢は数字で入れてください」/);
  assert.match(ask(r.tmp, [4])["質問の文の一覧"][0]["質問の文"], /今回の新しい値: 「年齢は数字で入れてください」/);
  ok("../../共通/scripts/shared/HTMLを作る.mjs", join(scripts, "..", "assets", "仮の材料.json"), join(r.tmp, "仮ごとの材料の一覧.json"), join(r.tmp, "答えを見る.html"), "--yes");
  const page = readFileSync(join(r.tmp, "答えを見る.html"), "utf8");
  assert.ok(page.includes("「年齢を入れてください」") && page.includes("「年齢は数字で入れてください」"));
  const made = write(s, r.tmp);
  assert.equal(made["新しい版の番号"], 2);
  const json = readFileSync(made["新しい版のパス"], "utf8");
  assert.ok(json.includes("「年齢は数字で入れてください」"));
  assert.ok(!json.includes("「年齢を入れてください」"));
  ok("../../共通/scripts/shared/順に動かす.mjs", "render-spec-html", made["新しい版のパス"], made["テスト仕様書の HTML のパス"]);
  assert.ok(readFileSync(made["テスト仕様書の HTML のパス"], "utf8").includes("「年齢は数字で入れてください」"));
  // 決めた記録は足すだけで、前の行は変わらない
  const records = read(s.record)["決めた記録"];
  assert.equal(records.length, before.length + 1);
  assert.deepEqual(records.slice(0, before.length), before);
  // 次の回は、後ろの行の値を引き継ぐ
  const next = start(s);
  const carried = read(join(next.tmp, "使える決定の一覧.json"))["使える決定"];
  assert.equal(carried.find((c) => c["仮の番号"] === 4)["決めた値"], "「年齢は数字で入れてください」");
});

test("決め直しで今は決めない、番号の行なし、すべて今は決めないは、前の値のままで、記録に行を足さない", { skip: AJV_SKIP }, () => {
  for (const lines of [["仮-4: 今は決めない"], ["仮-2: 押す"], ["すべて今は決めない"], ["仮-4: 「年齢を入れてください」"]]) {
    const s = firstRun();
    const before = read(s.record)["決めた記録"].filter((x) => x["仮の番号"] === 4);
    const r = start(s, "仮-4 を決め直して");
    ask(r.tmp);
    const list = decide(r.tmp, 1, lines);
    assert.equal(valueOf(list, 4)["決めた値"], "「年齢を入れてください」", lines[0]);
    assert.equal(valueOf(list, 4)["由来"], "前の回の決定");
    assert.ok(!list["今は決めない"].includes(4));
    write(s, r.tmp);
    assert.deepEqual(read(s.record)["決めた記録"].filter((x) => x["仮の番号"] === 4), before);
  }
});

test("決めた記録に同じ番号の行が 2 つあるとき、後ろの行の値が有効になる", { skip: AJV_SKIP }, () => {
  const s = firstRun();
  const doc = read(s.record);
  const row = doc["決めた記録"].find((x) => x["仮の番号"] === 4);
  // 番号の大小ではなく、並びの後ろの行を使う
  doc["決めた記録"].push({ ...row, "番号": "D000", "決めた値": "後ろの行の値" });
  writeFileSync(s.record, JSON.stringify(doc));
  const r = start(s);
  const carried = read(join(r.tmp, "使える決定の一覧.json"))["使える決定"];
  assert.equal(carried.find((c) => c["仮の番号"] === 4)["決めた値"], "後ろの行の値");
});

test("番号の書き方の違いを読み、番号でない数は読まない", { skip: AJV_SKIP }, () => {
  const s = firstRun();
  const listed = (text) => materialsOf(start(s, text).tmp).map((m) => m["仮の番号"]);
  for (const text of ["次の仮を決め直して:\n- 仮-4", "仮-4 を決めなおして", "仮−4 を決め直して", "仮の4を決め直して", "仮-4、30分を目安に決め直して"]) {
    assert.deepEqual(listed(text), [2, 3, 4], text);
  }
  for (const text of ["仮-1〜4 を決め直して", "仮-1および4を決め直して"]) assert.deepEqual(listed(text), [1, 2, 3, 4], text);
  for (const text of ["4番の仮を決め直して", "仮番号4を決め直して", "4番を決め直して"]) assert.deepEqual(listed(text), [2, 3, 4], text);
  for (const text of ["仮-4 は決め直さないで", "仮-4 の決め直しは不要です"]) assert.deepEqual(listed(text), [2, 3], text);
  for (const text of ["仮-4 です。決め直してください。", "仮-4 以外を決め直して"]) {
    const stopped = start(s, text).materials;
    assert.equal(stopped.code, 6, text);
    assert.match(stopped.err, /読み取れない/);
  }
  const r = start(s);
  const fix = join(r.tmp, "直す点の文.txt");
  for (const [text, want] of [["4番を直して", [4]], ["4: 30", [4]], ["4 を直したい", [4]], ["仮-4、30分にして", [4]], ["値がおかしい", []]]) {
    writeFileSync(fix, text);
    assert.deepEqual(JSON.parse(ok("make-materials.mjs", s.src, r.tmp, "--直す点の文", fix).out)["聞き直す番号"], want, text);
    rmSync(join(r.tmp, "仮ごとの材料の一覧.json"));
  }
});

test("無い番号を挙げると止まる。決めた版の JSON で決めた仮を挙げても止まる", { skip: AJV_SKIP }, () => {
  const s = firstRun();
  const r = start(s, "仮-9 を決め直して");
  assert.equal(r.materials.code, 3);
  assert.match(r.materials.err, /仮-9/);
  assert.ok(!existsSync(join(r.tmp, "仮ごとの材料の一覧.json")));
  s.src = join(s.out, "テストケース-単体-仮を決めた版-1.json");
  const decided = start(s, "仮-4 を決め直して");
  assert.equal(decided.materials.code, 3);
  assert.match(decided.materials.err, /仮-4/);
});

test("決めた値の確認の回答で挙げた番号を、材料に足して聞き直す。前に挙げた番号は残る", { skip: AJV_SKIP }, () => {
  const s = setup();
  const first = start(s);
  ask(first.tmp);
  decide(first.tmp, 1, ["仮-1: a", "仮-2: b", "仮-3: c", "仮-4: d"]);
  write(s, first.tmp);
  // 全部の仮が引き継がれ、聞く仮が 0 件
  const r = start(s);
  assert.equal(r.materials.code, 5);
  ok("make-decisions.mjs", r.tmp, "鈴木");
  const fix = join(r.tmp, "直す点の文.txt");
  const rematerial = (text) => {
    writeFileSync(fix, text);
    return JSON.parse(ok("make-materials.mjs", s.src, r.tmp, "--依頼の文", r.requestPath, "--直す点の文", fix).out);
  };
  assert.deepEqual(rematerial("仮-4 の値を 30 にしたい")["聞き直す番号"], [4]);
  ask(r.tmp, [4]);
  assert.equal(valueOf(decide(r.tmp, 1, ["仮-4: 30"]), 4)["前の値"], "d");
  assert.deepEqual(rematerial("2")["聞き直す番号"], [2]);
  assert.deepEqual(materialsOf(r.tmp).map((m) => m["仮の番号"]), [2, 4]);
  ask(r.tmp, [2]);
  const list = decide(r.tmp, 2, ["仮-2: 今は決めない"]);
  assert.equal(valueOf(list, 2)["決めた値"], "b");
  assert.equal(valueOf(list, 4)["決めた値"], "30");
});
