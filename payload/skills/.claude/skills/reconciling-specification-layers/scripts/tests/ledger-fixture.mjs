#!/usr/bin/env node
// 目的: テストと見本が使う部品。架空の貸出業務の文書(tests/loan-sample/)から、番号でつながる記載の一覧、つながり、承認の記録、文書の読み方の設定を、仕様のトレーサビリティのフォルダに書く。仕様のトレーサビリティを作るスキルのスクリプトは使わず、共通の記載の切り出しだけを使う
// 引数: なし(import して makeLedger を使う)
// 読むもの: 引数で渡された文書のフォルダ
// 書くもの: makeLedger に渡した仕様のトレーサビリティのフォルダの 4 つの JSON
// 終了コード: 該当なし(import して使う部品)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { extractEntries } from '../extract-entries.mjs';

export const SAMPLE_DOCS = path.join(path.dirname(new URL(import.meta.url).pathname), 'loan-sample');
const sha = (s, n) => crypto.createHash('sha256').update(s).digest('hex').slice(0, n);

// 工程ごとの文書と番号の書き方。基準のフォルダは、文書のフォルダ
export function makeConfig(docsDir) {
  const ev = (対象, ファイル, 行, 引用) => ({ 対象, ファイル, 行, 引用 });
  return {
    版: '1',
    基準のフォルダ: docsDir,
    指紋の作り方の版: 'contentHash/v1',
    工程: [
      { 名前: '要件', 文書: ['要件'], 番号の書き方: '^(R-\\d+)', 上流の番号の書き方: 'なし', 仕様でない章の見出し: [], 根拠: [ev('番号の書き方', '要件/貸出業務.md', 7, '| R-01 |')] },
      { 名前: '基本設計', 文書: ['基本設計'], 番号の書き方: '^(B-\\d+)', 上流の番号の書き方: '(R-\\d+)', 仕様でない章の見出し: [], 根拠: [ev('番号の書き方', '基本設計/貸出.md', 7, '| B-01 |'), ev('上流の番号の書き方', '基本設計/貸出.md', 7, '根拠: R-01')] },
      { 名前: '詳細設計', 文書: ['詳細設計'], 番号の書き方: '^(P-\\d+)', 上流の番号の書き方: '(B-\\d+)', 仕様でない章の見出し: [], 根拠: [ev('番号の書き方', '詳細設計/貸出/貸出処理.md', 7, '| P-01 |'), ev('上流の番号の書き方', '詳細設計/貸出/貸出処理.md', 7, '根拠: B-01')] },
    ],
  };
}

const linkId = (up, down) => sha(`${up}\n${down}`, 16);
// 番号でつなぎ、人が承認した案(番号の無い記載の組)と、下流に無いの承認を足した、検査が合格する仕様のトレーサビリティを書く。opts.承認を足さない が true のときは、承認を足さない。opts.上流なしの承認 のキーの一覧は、そのキーを下流に持つ番号のつながりを外し、「上流に無い」の承認(承認した時点の指紋と一緒に)を足す
export function makeLedger(docsDir, ledgerDir, opts = {}) {
  const config = makeConfig(docsDir);
  const r = extractEntries(config);
  const by = new Map(r.記載.map((e) => [e.キー, e]));
  const text = (needle) => r.記載.find((e) => e.中身.includes(needle));
  const fpOf = (key) => by.get(key).中身の指紋;
  const links = [];
  const addLink = (up, down, 出どころ) => links.push({ 識別: linkId(up, down), 番号: `L${String(links.length + 1).padStart(3, '0')}`, 上流のキー: up, 下流のキー: down, 出どころ, 上流の指紋: fpOf(up), 下流の指紋: fpOf(down) });
  const refs = [['基本設計', /R-\d+/g], ['詳細設計', /B-\d+/g]];
  for (const [layer, re] of refs) {
    for (const e of r.記載.filter((x) => x.工程 === layer && x.文書の番号)) {
      for (const m of e.中身.matchAll(re)) if (by.has(m[0])) addLink(m[0], e.キー, '番号');
    }
  }
  const approvals = [];
  const noDown = [];
  const noUp = [];
  let n = 0;
  const today = '2026-12-18';
  const approve = (種類, up, down, 出どころ) => approvals.push({ 識別: sha(`${種類}\n${up}\n${down}`, 16), 番号: `A${String(++n).padStart(3, '0')}`, 種類, ...(出どころ ? { 出どころ } : {}), 上流のキー: up, 下流のキー: down, 上流の指紋: fpOf(up), 下流の指紋: down ? fpOf(down) : null, 決めた人: '鈴木', 決めた日: today });
  if (!opts.承認を足さない) {
    const pairs = [
      ['会員証をなくしたときは', '会員証の再発行は、窓口で'],
      ['延滞した会員には', '延滞した日数の分だけ、その会員の貸出を止める。'],
      ['会員証の再発行は、窓口で', '会員証の再発行の申込を受けたら'],
      ['延滞した日数の分だけ、その会員の貸出を止める。', '返却日が貸出期限より後のとき'],
    ];
    for (const [a, b] of pairs) {
      const up = text(a).キー;
      const down = text(b).キー;
      addLink(up, down, '人が承認した案');
      approve('つながり', up, down);
    }
    for (const key of [text('退会した会員').キー, 'B-03']) {
      noDown.push({ 識別: sha(`下流に無い\n${key}`, 16), 番号: `N${String(noDown.length + 1).padStart(3, '0')}`, 上流のキー: key, 上流の指紋: fpOf(key) });
      approve('下流に無い', key, null);
    }
  }
  // 上流に無いの承認: 上流とのつながりを持たない記載として人が承認した、という記録を足す
  for (const key of opts.上流なしの承認 ?? []) {
    for (let i = links.length - 1; i >= 0; i--) if (links[i].下流のキー === key) links.splice(i, 1);
    noUp.push({ 識別: sha(`上流に無い\n${key}`, 16), 番号: `U${String(noUp.length + 1).padStart(3, '0')}`, 下流のキー: key, 下流の指紋: fpOf(key) });
    approvals.push({ 識別: sha(`上流に無い\n${key}`, 16), 番号: `A${String(++n).padStart(3, '0')}`, 種類: '上流に無い', 上流のキー: null, 下流のキー: key, 上流の指紋: null, 下流の指紋: fpOf(key), 決めた人: '鈴木', 決めた日: today });
  }
  // 番号でつないだつながりも、承認の記録に出どころ「番号」の行を持つ(承認した時点の指紋と一緒に)。人が承認した行のあとに並べる
  for (const l of links.filter((x) => x.出どころ === '番号')) approve('つながり', l.上流のキー, l.下流のキー, '番号');
  const ledger = {
    版: '1',
    作った日時: '2026-12-18T10:00:00',
    指紋の作り方の版: 'contentHash/v1',
    基準のフォルダ: docsDir,
    記載: r.記載.map((e) => ({ ...e, 前の回と比べた状態: '新しく出た' })),
    なくなった記載: [],
    変わったかもしれない組: [],
    読めなかった資料: r.読めなかった資料,
  };
  fs.mkdirSync(ledgerDir, { recursive: true });
  const put = (name, v) => fs.writeFileSync(path.join(ledgerDir, name), JSON.stringify(v, null, 2) + '\n');
  put('記載の一覧.json', ledger);
  put('つながり.json', { 版: '1', つながり: links, 下流に無いと承認したもの: noDown, 上流に無いと承認したもの: noUp });
  put('承認の記録.json', { 版: '1', 承認: approvals });
  put('文書の読み方の設定.json', config);
  return { config, entries: r.記載, links, approvals };
}

// ここから下は、テストが使う道具
import { spawnSync } from 'node:child_process';
import os from 'node:os';

export const SCRIPTS = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
export const rmTmp = (p) => fs.rmSync(p, { recursive: true, force: true });
export const mkTmp = (name) => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `${name}-`));
export const runNode = (script, args, opts = {}) => spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], { encoding: 'utf8', ...opts });
export const rewrite = (p, fn) => fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8')));

// 一時フォルダに、設計の文書の写しと仕様のトレーサビリティを作る。仕様のトレーサビリティを作ったあとで、文書を mutateDocs で直し、仕様のトレーサビリティの JSON を mutateLedger で直す
export function prepare(tmp, { mutateDocs, mutateLedger, ledgerOpts } = {}) {
  const docs = path.join(tmp, '設計の文書');
  fs.cpSync(SAMPLE_DOCS, docs, { recursive: true });
  const ledger = path.join(tmp, '仕様のトレーサビリティ', '2026-12-18-100000');
  makeLedger(docs, ledger, ledgerOpts);
  if (mutateLedger) mutateLedger(ledger);
  if (mutateDocs) mutateDocs(docs);
  const q = path.join(tmp, '一時');
  fs.mkdirSync(q, { recursive: true });
  return { docs, ledger, q };
}

// 仕様のトレーサビリティの読み直しと突き合わせを流し、検査の素の JSON を返す。流したスクリプトが失敗したときは、標準エラーを持つ Error を投げる
export function inspect(tmp, opts) {
  const p = prepare(tmp, opts);
  for (const [s, a] of [['read-current-entries.mjs', [p.ledger, p.q]], ['check-layers.mjs', [p.ledger, p.q]]]) {
    const r = runNode(s, a, { cwd: tmp });
    if (r.status !== 0) throw new Error(`${s}: ${r.stderr}`);
  }
  return { ...p, raw: JSON.parse(fs.readFileSync(path.join(p.q, '検査の素.json'), 'utf8')) };
}

// prepare で作った仕様のトレーサビリティを、手で直したあとに、読み直しと突き合わせを流し、検査の素の JSON を返す
export function recheck(tmp, p) {
  for (const [s, a] of [['read-current-entries.mjs', [p.ledger, p.q]], ['check-layers.mjs', [p.ledger, p.q]]]) {
    const r = runNode(s, a, { cwd: tmp });
    if (r.status !== 0) throw new Error(`${s}: ${r.stderr}`);
  }
  return JSON.parse(fs.readFileSync(path.join(p.q, '検査の素.json'), 'utf8'));
}

// 仕様のトレーサビリティを作り直したときと同じ形に、記載の一覧.json の記載を、今の文書から切り出した記載に置き換える。つながりと承認の記録は、前のまま(承認し直すまで、前の指紋を持つ)
export function regenerateLedgerEntries(p) {
  const config = JSON.parse(fs.readFileSync(path.join(p.ledger, '文書の読み方の設定.json'), 'utf8'));
  const r = extractEntries(config);
  const file = path.join(p.ledger, '記載の一覧.json');
  const ledger = JSON.parse(fs.readFileSync(file, 'utf8'));
  ledger.記載 = r.記載.map((e) => ({ ...e, 前の回と比べた状態: '新しく出た' }));
  fs.writeFileSync(file, JSON.stringify(ledger, null, 2) + '\n');
  return r.記載;
}
