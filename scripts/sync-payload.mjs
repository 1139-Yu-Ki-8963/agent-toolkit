#!/usr/bin/env node
// 正本(このリポジトリの外の作業環境)→ payload/ の乖離検知・同期スクリプト。
// ゼロ依存。node:fs/path/os/process のみ使用。
// 使い方: node scripts/sync-payload.mjs [--list|--check|--check-artifacts|--apply] [--only <dst-prefix>]
//   --only <dst-prefix>: dst が指定 prefix で始まる mapping だけを対象に絞り込む
//   （例: --only payload/skills）。mirror の dst より深い prefix(例: 1 つのスキルのフォルダ
//   payload/skills/.claude/skills/<スキルの名前>)を渡すと、その mirror をそのフォルダの下だけに絞る

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const PRIVATE_DIR = path.join(REPO_ROOT, ".private");
const MANIFEST_PATH = path.join(PRIVATE_DIR, "sync-manifest.json");
const ARTIFACTS_PATH = path.join(__dirname, "payload-artifacts.json");

const args = process.argv.slice(2);
const flag = args.find((a) => ["--list", "--check", "--check-artifacts", "--apply"].includes(a));

const onlyIndex = args.indexOf("--only");
let onlyPrefix = null;
if (onlyIndex !== -1) {
  onlyPrefix = args[onlyIndex + 1];
  if (!onlyPrefix || onlyPrefix.startsWith("--")) {
    console.error("--only には dst prefix を指定してください（例: --only payload/skills）");
    process.exit(1);
  }
}

// ── パス解決（~ を os.homedir() で解決。/Users/... のリテラルは書かない） ──

function resolveHome(p) {
  const home = os.homedir();
  if (p === "~") return home;
  if (p.startsWith("~/")) return path.join(home, p.slice(2));
  return p;
}

// builder パスは REPO_ROOT 起点の相対パス（manifest の dst と同じ規約。
// 例: "scripts/build-portal-payload.mjs"）として解決する。
function resolveBuilder(m) {
  return path.resolve(REPO_ROOT, m.builder);
}

function loadManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    console.error("写しの対応 .private/sync-manifest.json がない。正本のある PC でだけ使える。");
    process.exit(1);
  }
  const text = fs.readFileSync(MANIFEST_PATH, "utf8");
  const json = JSON.parse(text);
  let mappings = json.mappings;
  if (onlyPrefix !== null) {
    const only = onlyPrefix.replace(/\/+$/, "");
    mappings = mappings.flatMap((m) => {
      if (m.dst.startsWith(only)) return [m];
      // 1 つのスキルのフォルダのように、mirror の dst より深い prefix は、その mirror をそのフォルダの下だけに絞る。
      // 直したスキルだけを、ほかのスキルの乖離を写さずに公開できるようにするため。
      const dst = m.dst.replace(/\/+$/, "");
      if (m.mode === "mirror" && only.startsWith(dst + "/")) {
        const sub = only.slice(dst.length + 1);
        return [{ ...m, src: path.join(m.src, sub), dst: only }];
      }
      return [];
    });
    if (mappings.length === 0) {
      console.error(`--only ${onlyPrefix} に一致する mapping がありません`);
    }
  }
  return mappings.map((m) => ({
    ...m,
    // build モードは src を持たず builder のみを持つ（resolveBuilder で解決）
    srcAbs: m.src !== undefined ? resolveHome(m.src) : undefined,
    dstAbs: path.join(REPO_ROOT, m.dst),
    // mirror の src の中の symlink を写すときだけ持つ。リンクが指してよいフォルダ。
    symlinkRootAbs: m.symlinkRoot !== undefined ? resolveHome(m.symlinkRoot) : undefined,
  }));
}

// ── ファイル列挙（mirror 用。node_modules・.DS_Store を除外） ──

const EXCLUDE_NAMES = new Set(["node_modules", ".DS_Store", ".venv", "__pycache__"]);
const EXCLUDE_SUFFIXES = [".local.yml"];

function isExcluded(name) {
  return EXCLUDE_NAMES.has(name) || EXCLUDE_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

// ── 禁止アーティファクト（配布してはいけないプロジェクトローカル実行時生成物） ──
// src 側の walkFiles 結果からのみ除外する（非対称）。理由: dst 側に既に紛れ込んで
// いる場合は "extra" drift として検知・削除させたいため、dst 側は除外しない。
// 詳細: CLAUDE.md「payload禁止アーティファクト機構」節。

function loadForbiddenPatterns() {
  const json = JSON.parse(fs.readFileSync(ARTIFACTS_PATH, "utf8"));
  // ローカルオーバーライド（リポジトリ外・非公開）: 固有プロジェクト名などの
  // 検査文字列は公開リポジトリに置かず、.private/ 側(git の対象外)で管理する。
  const localPath = path.join(PRIVATE_DIR, "payload-forbidden-content.json");
  let local = {};
  if (fs.existsSync(localPath)) {
    local = JSON.parse(fs.readFileSync(localPath, "utf8"));
  }
  return {
    names: new Set([...(json.names || []), ...(local.names || [])]),
    pathSuffixes: [...(json.pathSuffixes || []), ...(local.pathSuffixes || [])],
    content: [...(json.forbiddenContent || []), ...(local.forbiddenContent || [])],
  };
}

const FORBIDDEN = loadForbiddenPatterns();

function isForbiddenArtifact(relPath) {
  const segments = relPath.split(path.sep);
  if (segments.some((seg) => FORBIDDEN.names.has(seg))) return true;
  const posixRel = segments.join("/");
  return FORBIDDEN.pathSuffixes.some(
    (suffix) => posixRel === suffix || posixRel.endsWith("/" + suffix)
  );
}

// symlinkRoot を渡したときだけ、symlink を指す先のファイルかフォルダとして拾う。
// フォルダへのリンクは、リンクの名前のフォルダとしてたどる(--only で写すときと、全体を見るときで、同じファイルを拾う)。
// 壊れたリンクと、symlinkRoot の外を指すリンクは、エラーで止める。
// symlinkRoot を渡さないときは、これまでどおり symlink を拾わない。
// 戻り値: "dir" か "file"
function resolveLink(full, symlinkRoot) {
  let target;
  try {
    target = fs.realpathSync(full);
  } catch {
    throw new Error(`壊れた symlink です: ${full}`);
  }
  const root = fs.realpathSync(symlinkRoot);
  if (!target.startsWith(root + path.sep)) {
    throw new Error(`symlink が許した範囲 ${symlinkRoot} の外を指しています: ${full} -> ${target}`);
  }
  return fs.statSync(target).isDirectory() ? "dir" : "file";
}

function walkFiles(dir, symlinkRoot) {
  const results = [];
  function recurse(cur) {
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (isExcluded(entry.name)) continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        recurse(full);
      } else if (entry.isFile()) {
        results.push(path.relative(dir, full));
      } else if (entry.isSymbolicLink() && symlinkRoot !== undefined) {
        if (resolveLink(full, symlinkRoot) === "dir") recurse(full);
        else results.push(path.relative(dir, full));
      }
    }
  }
  recurse(dir);
  return results;
}

// ── mirror mapping の overlay 解決 ──
// 同じ dst ディレクトリ配下を指す file mapping は「期待されるファイル」として
// mirror の削除対象・内容比較対象から除外し、file mapping 側の src と比較する。

function buildOverlayIndex(mappings) {
  // key: mirror mapping の dstAbs, value: Map<relPathFromMirrorDst, fileMapping>
  const overlays = new Map();
  const mirrorMappings = mappings.filter((m) => m.mode === "mirror");
  const fileMappings = mappings.filter((m) => m.mode === "file");

  for (const mirror of mirrorMappings) {
    const overlayMap = new Map();
    for (const file of fileMappings) {
      const rel = path.relative(mirror.dstAbs, file.dstAbs);
      // rel が ".." で始まらない = mirror.dstAbs 配下
      if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
        overlayMap.set(rel, file);
      }
    }
    overlays.set(mirror.dstAbs, overlayMap);
  }
  return overlays;
}

// ── 作者の PC だけで使う手順を、写すときに除く ──
// 規約集 agent-rule は、作者のフォルダで公開する手順を持つ。受け取った人には使えないので、
// 配る写しからは、from で始まる行から to で始まる行までと、phrase と、hookWord を持つ hook の説明と、
// 規約集を作者のデータベースから作る説明(lines で始まる行。agent-rule.md だけにある)を除く。
// 目印が見つからないときは、除けないまま公開しないように、エラーで止める。

const AGENT_RULE_DIR = "payload/skill-factory/.claude/rules/agent/";
const OMIT = {
  from: "AI は、agent-home の公開するスキル",
  to: "直した公開するスキルの公開は、",
  phrase: "(直した公開するスキルの公開を除く)",
  hookWord: "公開するスキルの公開",
  lines: ["規約集のファイルは、`tools/catalog/rules.mjs` が、", "採用した理由と採用しなかった理由は、DB の表"],
};

function omitRange(list, textOf, where) {
  const from = list.findIndex((x) => textOf(x).startsWith(OMIT.from));
  const to = list.findIndex((x) => textOf(x).startsWith(OMIT.to));
  if (from < 0 || to < from) throw new Error(`${where} に、除く行の目印がない。scripts/sync-payload.mjs の OMIT を、今の規約集の行に合わせてください。`);
  return [...list.slice(0, from), ...list.slice(to + 1)];
}

const DATA = /(<script type="application\/json" id="data">)([\s\S]*?)(<\/script>)/;
const embed = (data) => JSON.stringify(data).replace(/</g, "\\u003c");

function omitAuthorSteps(rel, text) {
  if (rel === "agent-rule.md") {
    let list = omitRange(text.split("\n"), (l) => l.replace(/^- /, ""), rel);
    for (const start of OMIT.lines) {
      const rest = list.filter((l) => !l.startsWith("- " + start));
      if (rest.length !== list.length - 1) throw new Error(`${rel} に、除く行の目印がない(${start})。scripts/sync-payload.mjs の OMIT を、今の規約集の行に合わせてください。`);
      list = rest;
    }
    return list.join("\n").replace(OMIT.phrase, "");
  }
  const data = JSON.parse(DATA.exec(text)[2]);
  if (embed(data) !== DATA.exec(text)[2]) throw new Error(`${rel} のデータの書き方が変わった。scripts/sync-payload.mjs の embed を合わせてください。`);
  const rule = data.chapters.flatMap((c) => c.rules).find((r) => r.blocks.some((b) => b.text?.startsWith(OMIT.from)));
  rule.blocks = omitRange(rule.blocks, (b) => b.text ?? "", rel);
  for (const b of rule.blocks) if (b.text) b.text = b.text.replace(OMIT.phrase, "");
  if (rule.hooks) rule.hooks = rule.hooks.filter((h) => !h.what.includes(OMIT.hookWord));
  return text.replace(DATA, (_, open, __, close) => open + embed(data) + close);
}

// 写す中身。作者だけの手順を除くファイルのほかは、正本のまま
function readSource(srcAbs, dstAbs) {
  const buf = fs.readFileSync(srcAbs);
  const dst = path.relative(REPO_ROOT, dstAbs).split(path.sep).join("/");
  const rel = dst.startsWith(AGENT_RULE_DIR) ? dst.slice(AGENT_RULE_DIR.length) : null;
  return rel === "agent-rule.md" || rel === "guide.html" ? Buffer.from(omitAuthorSteps(rel, buf.toString("utf8"))) : buf;
}

function copySource(srcAbs, dstAbs) {
  fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
  fs.copyFileSync(srcAbs, dstAbs);
  const content = readSource(srcAbs, dstAbs);
  if (!content.equals(fs.readFileSync(dstAbs))) fs.writeFileSync(dstAbs, content);
}

// ── --check / --apply 共通のドリフト計算 ──

function compareFiles(srcAbs, dstAbs) {
  const srcExists = fs.existsSync(srcAbs);
  const dstExists = fs.existsSync(dstAbs);
  if (!srcExists && !dstExists) return "same";
  if (!srcExists || !dstExists) return "drift";
  const srcBuf = readSource(srcAbs, dstAbs);
  const dstBuf = fs.readFileSync(dstAbs);
  return srcBuf.equals(dstBuf) ? "same" : "drift";
}

function computeMirrorDrift(mirror, overlayMap) {
  const drifts = [];
  if (!fs.existsSync(mirror.srcAbs)) {
    return { skip: true, drifts };
  }

  const srcFiles = new Set(
    [...walkFiles(mirror.srcAbs, mirror.symlinkRootAbs)].filter((rel) => !isForbiddenArtifact(rel))
  );
  const dstFiles = fs.existsSync(mirror.dstAbs) ? new Set(walkFiles(mirror.dstAbs)) : new Set();

  // src に存在するファイル: overlay があればその file mapping の src と比較、
  // なければ mirror.srcAbs 側と比較
  for (const rel of srcFiles) {
    if (overlayMap.has(rel)) continue; // overlay 側の file mapping が別途担当する
    const srcAbs = path.join(mirror.srcAbs, rel);
    const dstAbs = path.join(mirror.dstAbs, rel);
    if (compareFiles(srcAbs, dstAbs) === "drift") {
      drifts.push({ type: dstFiles.has(rel) ? "modified" : "missing", rel, srcAbs, dstAbs });
    }
  }

  // dst にのみ存在するファイル（overlay 期待ファイルは除外）→ 削除対象
  for (const rel of dstFiles) {
    if (overlayMap.has(rel)) continue;
    if (!srcFiles.has(rel)) {
      drifts.push({ type: "extra", rel, srcAbs: path.join(mirror.srcAbs, rel), dstAbs: path.join(mirror.dstAbs, rel) });
    }
  }

  return { skip: false, drifts };
}

// ── --list ──

function cmdList() {
  const mappings = loadManifest();
  console.log("\nsync-manifest.json マッピング一覧");
  console.log("─".repeat(70));
  for (const m of mappings) {
    console.log(`  [${m.mode}] ${m.src} -> ${m.dst}`);
    if (m.note) console.log(`      note: ${m.note}`);
  }
  console.log("─".repeat(70));
  console.log(`  合計 ${mappings.length} 件`);
}

// ── --check ──

function cmdCheck() {
  const mappings = loadManifest();
  const overlays = buildOverlayIndex(mappings);
  let hasDrift = false;

  console.log("\n乖離チェック");
  console.log("─".repeat(70));

  for (const m of mappings) {
    if (m.mode === "manual") {
      if (!fs.existsSync(m.srcAbs)) {
        console.log(`  SKIP (source missing) ${m.dst}`);
        continue;
      }
      let differs = "no";
      if (fs.statSync(m.srcAbs).isDirectory()) {
        // ディレクトリの manual は情報表示のみ（差分内容の詳細比較はしない）
        differs = "unknown（ディレクトリ）";
      } else {
        differs = compareFiles(m.srcAbs, m.dstAbs) === "drift" ? "yes" : "no";
      }
      console.log(`  MANUAL ${m.dst} (differs: ${differs})`);
      continue;
    }

    if (m.mode === "build") {
      const builderAbs = resolveBuilder(m);
      if (!fs.existsSync(builderAbs)) {
        console.log(`  SKIP (builder missing) ${m.dst}`);
        continue;
      }
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sync-payload-build-"));
      try {
        const result = spawnSync(process.execPath, [builderAbs, tmpDir], { stdio: "inherit" });
        if (result.status !== 0) {
          console.log(`  ERROR (builder failed) ${m.dst}`);
          hasDrift = true;
          continue;
        }
        const { drifts } = computeMirrorDrift({ srcAbs: tmpDir, dstAbs: m.dstAbs }, new Map());
        for (const d of drifts) {
          console.log(`  DRIFT build ${path.join(m.dst, d.rel)} (${d.type})`);
          hasDrift = true;
        }
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
      continue;
    }

    if (m.mode === "file") {
      if (!fs.existsSync(m.srcAbs)) {
        console.log(`  SKIP (source missing) ${m.dst}`);
        continue;
      }
      const result = compareFiles(m.srcAbs, m.dstAbs);
      if (result === "drift") {
        console.log(`  DRIFT file ${m.dst}`);
        hasDrift = true;
      }
      continue;
    }

    if (m.mode === "mirror") {
      const { skip, drifts } = computeMirrorDrift(m, overlays.get(m.dstAbs) || new Map());
      if (skip) {
        console.log(`  SKIP (source missing) ${m.dst}`);
        continue;
      }
      for (const d of drifts) {
        console.log(`  DRIFT mirror ${path.join(m.dst, d.rel)} (${d.type})`);
        hasDrift = true;
      }
      continue;
    }
  }

  console.log("─".repeat(70));
  if (hasDrift) {
    console.log("乖離あり。node scripts/sync-payload.mjs --apply で同期してください。");
    process.exit(1);
  } else {
    console.log("乖離なし（manual は対象外）。");
  }
}

// ── --check-artifacts ── payload/ 配下を manifest と無関係に独立スキャンし、
// 禁止パターンに一致するファイル・ディレクトリの残存を検出する。

function cmdCheckArtifacts() {
  const payloadRoot = path.join(REPO_ROOT, "payload");
  const files = walkFiles(payloadRoot);
  const hits = files.filter((rel) => isForbiddenArtifact(rel));
  let hasViolation = false;

  console.log("\n禁止アーティファクトスキャン（payload/ 配下）");
  console.log("─".repeat(70));
  if (hits.length === 0) {
    console.log("  該当なし。");
  } else {
    for (const rel of hits) {
      console.log(`  FOUND payload/${rel}`);
    }
    console.log("─".repeat(70));
    console.log(
      `禁止アーティファクトが ${hits.length} 件見つかりました。該当ファイルを payload/ から削除して` +
      `ください。除外パターンの追加先は .private/payload-forbidden-content.json です` +
      `（正本側の除外が漏れている場合は sync-manifest.json の mapping 見直しも検討する）。`
    );
    hasViolation = true;
  }

  if (FORBIDDEN.content.length > 0) {
    const contentHits = [];
    for (const rel of files) {
      const fullPath = path.join(payloadRoot, rel);
      try {
        const content = fs.readFileSync(fullPath, "utf8");
        for (const term of FORBIDDEN.content) {
          if (content.includes(term)) {
            contentHits.push({ rel, term });
            break;
          }
        }
      } catch {
        // binary files — skip
      }
    }
    if (contentHits.length > 0) {
      console.log("\n禁止コンテンツスキャン（payload/ 配下のファイル内容）");
      console.log("─".repeat(70));
      for (const { rel, term } of contentHits) {
        console.log(`  FOUND payload/${rel} (term: "${term}")`);
      }
      console.log("─".repeat(70));
      console.log(
        `禁止コンテンツが ${contentHits.length} 件見つかりました。該当ファイルから` +
        `プロジェクト固有語を除去するか、正本側で匿名化してから再同期してください。`
      );
      hasViolation = true;
    }
  }

  if (hasViolation) {
    process.exit(1);
  }
}

// ── --apply ──

function cmdApply() {
  const mappings = loadManifest();
  const overlays = buildOverlayIndex(mappings);
  let applied = 0;
  let skippedNoSrc = 0;

  console.log("\n同期を適用します（mirror / file のみ。manual は書き込みません）");
  console.log("─".repeat(70));

  for (const m of mappings) {
    if (m.mode === "manual") {
      console.log(`  SKIP (manual) ${m.dst}`);
      continue;
    }

    if (m.mode === "build") {
      const builderAbs = resolveBuilder(m);
      if (!fs.existsSync(builderAbs)) {
        console.log(`  SKIP (builder missing) ${m.dst}`);
        skippedNoSrc++;
        continue;
      }
      const result = spawnSync(process.execPath, [builderAbs], { stdio: "inherit" });
      if (result.status !== 0) {
        console.log(`  ERROR (builder failed) ${m.dst}`);
        continue;
      }
      console.log(`  APPLIED build ${m.dst}`);
      applied++;
      continue;
    }

    if (m.mode === "file") {
      if (!fs.existsSync(m.srcAbs)) {
        console.log(`  SKIP (source missing) ${m.dst}`);
        skippedNoSrc++;
        continue;
      }
      const result = compareFiles(m.srcAbs, m.dstAbs);
      if (result === "drift") {
        copySource(m.srcAbs, m.dstAbs);
        console.log(`  APPLIED file ${m.dst}`);
        applied++;
      } else {
        console.log(`  OK file ${m.dst}`);
      }
      continue;
    }

    if (m.mode === "mirror") {
      const overlayMap = overlays.get(m.dstAbs) || new Map();
      const { skip, drifts } = computeMirrorDrift(m, overlayMap);
      if (skip) {
        console.log(`  SKIP (source missing) ${m.dst}`);
        skippedNoSrc++;
        continue;
      }
      for (const d of drifts) {
        if (d.type === "extra") {
          fs.rmSync(d.dstAbs, { force: true });
          console.log(`  REMOVED mirror ${path.join(m.dst, d.rel)}`);
        } else {
          copySource(d.srcAbs, d.dstAbs);
          console.log(`  APPLIED mirror ${path.join(m.dst, d.rel)}`);
        }
        applied++;
      }
      if (drifts.length === 0) {
        console.log(`  OK mirror ${m.dst}`);
      }
      continue;
    }
  }

  console.log("─".repeat(70));
  console.log(`適用完了: ${applied} 件反映 / ${skippedNoSrc} 件ソースなし skip`);
}

// ── エントリポイント ──

switch (flag) {
  case "--list":
    cmdList();
    break;
  case "--check":
    cmdCheck();
    break;
  case "--check-artifacts":
    cmdCheckArtifacts();
    break;
  case "--apply":
    cmdApply();
    break;
  default:
    console.error("使い方: node scripts/sync-payload.mjs [--list|--check|--check-artifacts|--apply] [--only <dst-prefix>]");
    process.exit(1);
}
