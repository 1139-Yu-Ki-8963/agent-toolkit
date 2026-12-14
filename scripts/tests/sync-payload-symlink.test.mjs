#!/usr/bin/env node
// 目的: sync-payload.mjs が、symlinkRoot の中を指すフォルダへのリンクをたどって写し、--check で差を出さないことと、symlinkRoot の外を指すリンクで止まることを確かめる
// 引数: なし
// 読むもの: scripts/sync-payload.mjs と scripts/payload-artifacts.json(一時フォルダに写して使う)
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。1 は不合格がある
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// 一時フォルダに、スクリプトと対応表を持つ小さなリポジトリと、写し元を作る
function setup(linkTarget) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "sync-payload-"));
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(path.join(repo, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(repo, ".private"), { recursive: true });
  fs.copyFileSync(path.join(scriptsDir, "sync-payload.mjs"), path.join(repo, "scripts", "sync-payload.mjs"));
  fs.copyFileSync(path.join(scriptsDir, "payload-artifacts.json"), path.join(repo, "scripts", "payload-artifacts.json"));
  const src = path.join(tmp, "src");
  const ext = path.join(tmp, "ext");
  fs.mkdirSync(path.join(src, "a"), { recursive: true });
  fs.writeFileSync(path.join(src, "a", "SKILL.md"), "a\n");
  fs.mkdirSync(path.join(ext, "b", "references"), { recursive: true });
  fs.writeFileSync(path.join(ext, "b", "SKILL.md"), "b\n");
  fs.writeFileSync(path.join(ext, "b", "references", "r.md"), "r\n");
  fs.symlinkSync(linkTarget(tmp), path.join(src, "b"));
  fs.writeFileSync(
    path.join(repo, ".private", "sync-manifest.json"),
    JSON.stringify({ mappings: [{ mode: "mirror", src, dst: "payload/x", symlinkRoot: ext }] }),
  );
  const run = (...args) => spawnSync(process.execPath, [path.join(repo, "scripts", "sync-payload.mjs"), ...args], { encoding: "utf8" });
  return { tmp, repo, run };
}

test("symlinkRoot の中を指すフォルダへのリンクをたどって写し、--check は差を出さない", () => {
  const { tmp, repo, run } = setup((t) => path.join(t, "ext", "b"));
  try {
    const applied = run("--apply");
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(fs.readFileSync(path.join(repo, "payload", "x", "b", "references", "r.md"), "utf8"), "r\n");
    const checked = run("--check");
    assert.match(checked.stdout, /乖離なし/);
    assert.doesNotMatch(checked.stdout, /DRIFT/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("symlinkRoot の外を指すフォルダへのリンクは、止まる", () => {
  const { tmp, run } = setup((t) => {
    const outside = path.join(t, "outside");
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, "x.md"), "x\n");
    return outside;
  });
  try {
    const checked = run("--check");
    assert.notEqual(checked.status, 0);
    assert.match(checked.stdout + checked.stderr, /symlink が許した範囲/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
