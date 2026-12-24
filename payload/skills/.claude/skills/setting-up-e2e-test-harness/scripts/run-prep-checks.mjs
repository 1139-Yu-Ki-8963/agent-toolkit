#!/usr/bin/env node
// 目的: このスキルの references/記録と準備の検査.md の章「準備の検査のコマンドと戻る phase」の最初の表の準備の検査のコマンドを、<e2e のフォルダ> で上から順にすべて実行し、検査ごとの終了コードと違反の行と戻る phase の文を JSON で出す。0 でない検査があっても、残りの検査を続ける
// 引数: "<e2e のフォルダ>"。テストのときだけ、環境変数 PREP_CHECKS_REFERENCE で読む表の md を、PREP_CHECKS_CHECKER で確かめのスクリプトを差し替える
// 読むもの: このスクリプトの 1 つ上の references/記録と準備の検査.md、準備の検査のコマンドが読むもの(<e2e のフォルダ> の下のファイル)
// 書くもの: 準備の検査のコマンドが書くもの(<e2e のフォルダ>/work/results/ の下と work/logs/ の下)。標準出力に JSON({checks: [{number, name, exitCode, returnPhase, commands: [{command, exitCode}], violations}], allPassed})
// 終了コード: 0 はすべての準備の検査が 0。5 は 0 でない準備の検査がある(中止しない。違反は JSON の checks に入れる)。2 は呼び出しの誤りか、表を読めないか、確かめのスクリプトが終了コード 2 で終わった(標準エラーに「理由: 」「ユーザーが次にすること: 」の 2 行)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const abort = (reason, next) => {
  console.error(`理由: ${reason}`);
  console.error(`ユーザーが次にすること: ${next}`);
  process.exit(2);
};
const [e2e, ...extra] = process.argv.slice(2);
if (!e2e || extra.length > 0) abort('run-prep-checks.mjs の引数が足りないか多い', '"<e2e のフォルダ>" だけを渡して、もう一度実行する。');
if (!fs.existsSync(e2e)) abort(`${e2e} がない`, 'アプリのリポジトリのパスを確かめてから、もう一度依頼する。');
const refPath = process.env.PREP_CHECKS_REFERENCE || path.join(here, '..', 'references', '記録と準備の検査.md');
const checker = process.env.PREP_CHECKS_CHECKER || path.join(here, 'check-e2e-setup.mjs');
const maskScript = path.join(here, 'read-masked.mjs');
let lines;
try {
  // 改行が CRLF でも LF でも、参照のファイルを行に分けるため
  lines = fs.readFileSync(refPath, 'utf8').split(/\r?\n/);
} catch {
  abort(`${refPath} を読めない`, 'スキルのフォルダに references/記録と準備の検査.md があるかを確かめ、なければ、スキルを入れ直してから、もう一度実行する。');
}

// 章の中の最初の表だけを読む(表の行のあとの、表でない行で終える)。
const start = lines.findIndex((l) => l.trim() === '## 準備の検査のコマンドと戻る phase');
if (start < 0) abort(`${refPath} に章「準備の検査のコマンドと戻る phase」がない`, 'スキルを入れ直してから、もう一度実行する。');
const rows = [];
for (let i = start + 1; i < lines.length; i++) {
  const l = lines[i];
  // 次の見出しの行で、表を探す範囲を終えるため
  if (/^#/.test(l)) break;
  if (rows.length > 0 && !l.startsWith('|')) break;
  // 表の行のうち、1 列目が番号の行だけを選び、見出しと区切りの行を外すため
  if (!/^\|\s*\d+\s*\|/.test(l)) continue;
  // セルの中の `\|` は縦線の文字なので、前に `\` のない `|` だけで区切る。
  const cells = l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
  // セルの中の ` で囲んだ字をコマンドとして取り出し、\| を縦線の字に戻すため
  const commands = [...cells[2].matchAll(/`([^`]+)`/g)].map((m) => m[1].replace(/\\\|/g, '|'));
  // 戻り先の欄の \| を縦線の字に戻すため
  rows.push({ number: Number(cells[0]), name: cells[1], commands, returnPhase: cells[3].replace(/\\\|/g, '|') });
}
if (rows.length === 0) abort(`${refPath} の章「準備の検査のコマンドと戻る phase」に最初の表の行がない`, 'スキルを入れ直してから、もう一度実行する。');

// シェルを通さずに実行するため、引用符で囲んだ語を 1 つの引数にまとめる。
const tokenize = (s) => {
  const out = [];
  let cur = '';
  let q = null;
  let has = false;
  for (const ch of s) {
    if (q) {
      if (ch === q) q = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      q = ch;
      has = true;
    // 引用符の外の空白を、引数の区切りと見分けるため
    } else if (/\s/.test(ch)) {
      if (has || cur) out.push(cur);
      cur = '';
      has = false;
    } else {
      cur += ch;
      has = true;
    }
  }
  if (has || cur) out.push(cur);
  return out;
};
const mask = (text) => {
  const r = spawnSync(process.execPath, [maskScript, '--stdin', '--secrets', e2e], { input: text, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : '(出力を伏せられなかったので、出さない)';
};

const checks = [];
for (const row of rows) {
  const done = { number: row.number, name: row.name, exitCode: 0, returnPhase: row.returnPhase, commands: [], violations: [] };
  for (const text of row.commands) {
    const toks = tokenize(text);
    const isCheck = toks[0] === '<確かめ>';
    let cmd;
    let args;
    if (isCheck) {
      cmd = process.execPath;
      args = [checker, e2e, ...toks.slice(1)];
    } else {
      cmd = toks[0] === 'node' ? process.execPath : toks[0];
      args = toks.slice(1);
    }
    // maxBuffer(64 * 1024 * 1024): e2e の実行の出力、伏せた report.json、DB の行は、Node の既定の 1 MB を超えうるので、上限を上げて受ける
    const r = spawnSync(cmd, args, { cwd: e2e, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const code = r.status ?? 1;
    const shown = text.replace('<確かめ>', `node "<SKILL.md があるフォルダ>/scripts/check-e2e-setup.mjs" "${e2e}"`);
    done.commands.push({ command: shown, exitCode: code });
    if (isCheck && code === 2) {
      // 確かめが実行できなかったときに、出力の中の最初の空でない行を理由にするため
      const first = `${r.stderr || ''}${r.stdout || ''}`.split(/\r?\n/).find((l) => l.trim()) || '出力なし';
      abort(`準備の検査のコマンドを実行できない(${first})`, '準備のファイルと lib/run-e2e.mjs があるかを確かめてから、もう一度依頼する。');
    }
    if (code !== 0) {
      if (done.exitCode === 0) done.exitCode = code;
      // 確かめの標準エラーの空でない行を、1 行ずつ違反にするため
      if (isCheck) done.violations.push(...(r.stderr || '').split(/\r?\n/).filter((l) => l.trim()));
      else {
        // e2e の出力はパスワードを持ちうるので、伏せてから、末尾の 20 行だけを違反の行にする。
        const out = r.error ? `${toks[0]} を実行できない(${r.error.code})` : mask(`${r.stdout || ''}${r.stderr || ''}`);
        // 伏せた出力の空でない行のうち、末尾の 20 行を違反に足すため
        done.violations.push(`${shown}: 終了コード ${code}`, ...out.split(/\r?\n/).filter((l) => l.trim()).slice(-20));
      }
    }
  }
  checks.push(done);
}
const allPassed = checks.every((c) => c.exitCode === 0);
console.log(JSON.stringify({ checks, allPassed }, null, 2));
process.exit(allPassed ? 0 : 5);
