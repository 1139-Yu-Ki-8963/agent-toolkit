#!/usr/bin/env node
// 目的: --tools のフォルダの @google/design.md の版と、その道具の design.md spec が出す文の sha256 を、DESIGN.mdの形.md の章「元にした Google の仕様の版」の版と sha256 と比べ、npm の最新版の仕様をまだ確かめていないか(最新版が、形の版、記録の版、--tools の道具の版のどれでもないか)を決めて、JSON の 1 行を出す。--write-record を渡したときは、--tools の道具が最新版のとき、その版と仕様の sha256 を記録のファイルに書く(形と違うときも書き、違いありとして次の実行が同じ最新版で確かめ直さないようにする)。npm もネットワークも使わない(最新版は、npm view の出力を引数で受ける)
// 引数: --tools "<仕様を出す道具を入れたフォルダ>" --form "<DESIGN.mdの形.md のパス>" --latest <npm view が出した最新版> [--record "<最新版の仕様を確かめた記録のファイルのパス>"] [--write-record "<記録を書くファイルのパス>"]
// 読むもの: <DESIGN.mdの形.md のパス>、<--tools のフォルダ>/node_modules/@google/design.md/package.json、同じフォルダの dist/index.js の spec の出力(子のプロセスで実行する)、--record の記録のファイル(読む直前に references/checked-spec.schema.json で確かめる。ないか、JSON として読めないか、形に合わないか、sha256 が形の sha256 と違うときは、記録がないものとして、最新版の仕様を確かめ直させる)
// 書くもの: 標準出力に JSON の 1 行(latest、formVersion、formSha256、specVersion、sha256、match、recordedVersion、latestSpecDiffers、latestCheckNeeded。道具が入っていない項目は null)。--write-record のときは、そのファイルに {"version":"<版>","sha256":"<仕様の sha256>"} の 1 行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は仕様の sha256 が形と同じで、最新版の仕様を確かめる要がない(--write-record のときは記録を書いた)。1 は仕様の sha256 が形と違うか、--write-record のときに道具の版が最新版でないか記録を書けない。2 は呼び出しの誤りか、記録のファイルを確かめる道具を読めない。5 は仕様の sha256 が形と同じで、最新版の仕様をまだ確かめていない。6 は --write-record のときに、最新版の仕様の sha256 が形と違い、違いを記録のファイルに書いた
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const PKG = "@google/design.md";

function parseForm(text) {
  // ほかの章の値を読まないため、章「元にした Google の仕様の版」の見出しの位置から読む。
  const start = text.indexOf("## 元にした Google の仕様の版");
  if (start < 0) return null;
  // 次の行で、この見出し自身を次の章の見出しとして見つけないため、見出しの 2 文字目から取る。
  const rest = text.slice(start + 1);
  const next = rest.indexOf("\n## ");
  const section = next < 0 ? rest : rest.slice(0, next);
  // 「検査の道具」の行から、形が元にした道具の版を取る。
  const version = section.match(/`@google\/design\.md` の `([^`]+)`/);
  // 「仕様の中身の sha256」の行から、比べる sha256 を取る。
  const sha = section.match(/sha256: `([0-9a-f]{64})`/);
  if (!version || !sha) return null;
  return { formVersion: version[1], formSha256: sha[1] };
}

function sha256Of(buf) {
  // 形のファイルの値と同じ書き方にするため、16 進の文字列で返す。
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function installedVersion(toolsDir) {
  const p = path.join(toolsDir, "node_modules", PKG, "package.json");
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8")).version;
}

function specSha256(toolsDir) {
  // .bin の下の起動の部品は Windows で .cmd になるため、道具の本体を node で呼ぶ。
  const bin = path.join(toolsDir, "node_modules", PKG, "dist", "index.js");
  if (!fs.existsSync(bin)) return null;
  // 形のファイルの値は出力をそのまま数えた値なので、出力のバイトを削らずに sha256 にする。
  return sha256Of(execFileSync(process.execPath, [bin, "spec"], { maxBuffer: 64 * 1024 * 1024 }));
}

// temp-json.mjs は ES モジュールなので、CommonJS のこのファイルは import() で読む。
const tempJson = () => import("./temp-json.mjs");

async function readRecord(recordPath) {
  if (!recordPath || !fs.existsSync(recordPath)) return null;
  const { readTemp, TempError } = await tempJson();
  try {
    return readTemp("checked-spec", recordPath);
  } catch (e) {
    // 壊れた記録は、記録がないものとして、最新版の仕様を確かめ直させる。形を確かめる道具を読めないときは、止まる。
    if (e instanceof TempError && e.kind !== "tool") return null;
    throw e;
  }
}

// 記録を書き、書いた直後に形のファイルで確かめる。
async function writeRecordFile(file, r) {
  const { writeTemp } = await tempJson();
  writeTemp("checked-spec", file, { version: r.latest, sha256: r.sha256 });
}

function compare(latest, specVersion, form, sha256, record) {
  // 形を新しい仕様に直したあとに古い記録を使わないため、記録の sha256 が形の sha256 と同じときだけ、記録の版を確かめた版とする。
  const recordedVersion = record && record.sha256 === form.formSha256 ? record.version : null;
  // 最新版の仕様が形と違うと、前の実行が記録した版は、同じ最新版のあいだ、違うことを知らせ直さない。
  const latestSpecDiffers = !!record && record.version === latest && record.sha256 !== form.formSha256;
  return {
    latest,
    formVersion: form.formVersion,
    formSha256: form.formSha256,
    specVersion,
    sha256,
    // 道具が入っていないとき(sha256 が null)は、一致しないとする。
    match: sha256 !== null && sha256 === form.formSha256,
    recordedVersion,
    latestSpecDiffers,
    latestCheckNeeded: latest !== form.formVersion && latest !== recordedVersion && !latestSpecDiffers && specVersion !== latest,
  };
}

function parseArgs(argv) {
  const a = { tools: null, form: null, latest: null, record: null, writeRecord: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--tools") a.tools = argv[++i];
    else if (argv[i] === "--form") a.form = argv[++i];
    else if (argv[i] === "--latest") a.latest = argv[++i];
    else if (argv[i] === "--record") a.record = argv[++i];
    else if (argv[i] === "--write-record") a.writeRecord = argv[++i];
    else throw new Error(`知らない引数: ${argv[i]}`);
  }
  if (!a.tools || !a.form || !a.latest) throw new Error("--tools、--form、--latest の 3 つが要る");
  return a;
}

async function main() {
  let a;
  try {
    a = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`理由: 呼び出しの誤り: ${e.message}`);
    console.error("ユーザーが次にすること: スキルのフォルダに references/DESIGN.mdの形.md と scripts/check-design-md-spec.js があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。");
    process.exit(2);
  }
  if (!fs.existsSync(a.form)) {
    console.error(`理由: 呼び出しの誤り: DESIGN.md の形のファイルがない: ${a.form}`);
    console.error("ユーザーが次にすること: スキルのフォルダに references/DESIGN.mdの形.md と scripts/check-design-md-spec.js があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。");
    process.exit(2);
  }
  const form = parseForm(fs.readFileSync(a.form, "utf8"));
  if (!form) {
    console.error("理由: 呼び出しの誤り: DESIGN.md の形のファイルに、章「元にした Google の仕様の版」の版と sha256 がない");
    console.error("ユーザーが次にすること: スキルのフォルダに references/DESIGN.mdの形.md と scripts/check-design-md-spec.js があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。");
    process.exit(2);
  }
  let sha;
  try {
    sha = specSha256(a.tools);
  } catch (e) {
    console.error(`理由: 呼び出しの誤り: design.md spec を実行できない: ${e.message.split("\n")[0]}`);
    console.error("ユーザーが次にすること: スキルのフォルダに references/DESIGN.mdの形.md と scripts/check-design-md-spec.js があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。");
    process.exit(2);
  }
  // npm view の出力の末尾の改行を版に入れないため、最新版の前後の空白と改行を除く。
  let record;
  try {
    record = await readRecord(a.record);
  } catch (e) {
    process.exit(stop(e.reason ?? `${a.record} を確かめられない(${e.message.split("\n")[0]})。`, e.next ?? "スキルを入れ直してから、もう一度依頼する。", 2));
  }
  const r = compare(a.latest.trim(), installedVersion(a.tools), form, sha, record);
  // --write-record で入れた最新版の仕様が形と違うときは、この実行が違いを見つけたので、出力にも違いありと書く。
  if (a.writeRecord && r.specVersion === r.latest && !r.match) r.latestSpecDiffers = true;
  console.log(JSON.stringify(r));
  process.exit(await decide(r, a.writeRecord));
}

// 中止の 2 行を標準エラーに出して、終了コードを返す。実行者は、この 2 行を中止の表示に写す。
function stop(reason, next, code = 1) {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  return code;
}

// --write-record は、最新版を入れた一時のフォルダの道具で呼ぶ形なので、道具の版が最新版であることを先に確かめる。
async function decide(r, writeRecord) {
  if (writeRecord && r.specVersion !== r.latest) {
    return stop(`@google/design.md の最新版 ${r.latest} を一時フォルダに入れられなかった(入っている版: ${r.specVersion ?? "なし"})。`, "npm がネットワークにつながることを確かめてから、もう一度実行する。");
  }
  if (!r.match && writeRecord) {
    // 最新版の仕様が形と違うときは、中止せず、違いを記録して終了コード 6 を返す。検査は形と同じ版の道具が行うので、最新版の仕様の違いは、書く DESIGN.md の検査の結果を変えない。
    try {
      await writeRecordFile(writeRecord, r);
    } catch (e) {
      return stop(`${writeRecord} を書けないか、書いた中身が形に合わない(${(e.reason ?? e.message).split("\n")[0]})。`, "ツールのフォルダに書けるかを確かめてから、もう一度実行する。");
    }
    return 6;
  }
  if (!r.match) {
    return stop(`ツールのフォルダの @google/design.md ${r.specVersion ?? "なし"} の仕様の sha256 ${r.sha256 ?? "なし"} が、DESIGN.md の形の元にした仕様(@google/design.md ${r.formVersion})の sha256 ${r.formSha256} と違う。`, "スキルのフォルダの references/DESIGN.mdの形.md を、design.md spec が出す仕様に合わせて直し、章「元にした Google の仕様の版」の値を書き換えてから、もう一度実行する。ツールのフォルダが壊れたおそれがあるときは、ツールのフォルダを消してから、もう一度実行し、@google/design.md を入れ直す。");
  }
  if (writeRecord) {
    try {
      await writeRecordFile(writeRecord, r);
    } catch (e) {
      return stop(`${writeRecord} を書けないか、書いた中身が形に合わない(${(e.reason ?? e.message).split("\n")[0]})。`, "ツールのフォルダに書けるかを確かめてから、もう一度実行する。");
    }
    return 0;
  }
  // 仕様は形と同じで、最新版の仕様をまだ確かめていないときは、最新版を一時フォルダに入れるかを聞く step へ進むので、中止と分ける。
  return r.latestCheckNeeded ? 5 : 0;
}

if (require.main === module) main();
module.exports = { parseForm, sha256Of, compare, installedVersion, specSha256, readRecord };
