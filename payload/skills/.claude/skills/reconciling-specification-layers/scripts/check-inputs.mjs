#!/usr/bin/env node
// 目的: 入力のフォルダと spec.db を確かめ、文書の読み方を決める。node:sqlite を使えない版では、理由「node を 22.5 以上にする」を出して終了コード 2 で止まる。設計の文書、コード、テストのフォルダを読めないとき、spec.db を読めないか版がスキルの版(整数 2)と違うとき、理由と次にすることを出して終了コード 1 で止まる。文書の読み方は、spec.db の前の回の run の reading_config、既定の値の順に決める(既定の値は、文書のフォルダの下の 要件/、基本設計/、詳細設計/ と、テストのフォルダの下の unit/、integration/、e2e/、見出しの深さ 1、文書の番号の形 [A-Z]{1,4}-[0-9]{1,5})
// 引数: "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>"
// 読むもの: 3 つのフォルダ(読めるかだけ)、<仕様管理のフォルダ>/spec.db の db_meta と run
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(前の回の読み方を読むあいだだけ作り、終わる前に消す)。標準出力に JSON({"確定した入力": {"spec.db のパス", "仕様管理のフォルダ", "設計の文書のフォルダのパス", "コードのフォルダのパス", "テストのフォルダのパス", "設定の出どころ", "設定"}})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。標準出力の JSON は、欄「スキルの版」も持つ
// 終了コード: 0 は確かめた。1 はフォルダか spec.db に誤りがある。2 は node:sqlite を使えない、または引数の誤り
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LedgerError, SCHEMA_VERSION, guard, isMain, openLedger, readReadingConfig, requireSqlite } from './ledger-db.mjs';
import { parseArgs } from './parse-sources.mjs';

const READING_KEYS = ['版', '文書のフォルダ', 'テストのフォルダ', '見出しの深さ', '文書の番号の形'];

// 前の回の run の reading_config(今の回の追記を除いた読み方の欄)を、一時のファイルを経由して同じ確かめに通す。通らない回は飛ばす
function readPreviousRun(db) {
  for (const row of db.prepare('SELECT reading_config FROM run ORDER BY run_id DESC').all()) {
    let raw;
    try { raw = JSON.parse(row.reading_config); } catch { continue; }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const picked = Object.fromEntries(READING_KEYS.filter((k) => Object.hasOwn(raw, k)).map((k) => [k, raw[k]]));
    if (Object.keys(picked).length === 0) continue;
    const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'reading-'));
    try {
      const f = path.join(dir, 'reading.json');
      fs.writeFileSync(f, JSON.stringify(picked));
      return readReadingConfig(f);
    } catch { continue; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  return null;
}

// 文書の読み方を、前の回、既定の値の順に決める。step 2-3 と step 3-1 が同じ関数を呼ぶ
export function resolveReading(db) {
  const prev = db ? readPreviousRun(db) : null;
  if (prev) return { reading: prev, source: '前の回' };
  return { reading: readReadingConfig(null), source: '既定の値' };
}

// spec.db を開く。版がスキルの版と違うときは、版を言う理由で止める
export function openSpecDb(specDb) {
  let readable = false;
  try { readable = fs.statSync(specDb).isFile(); } catch { readable = false; }
  if (!readable) throw new LedgerError(1, `${specDb} を読めない`, 'generating-specification-ledger で spec.db を作ってから、もう一度実行する');
  try {
    return openLedger(specDb);
  } catch (e) {
    if (!(e instanceof LedgerError)) throw e;
    // 版の違いだけは、理由の文から 2 つの版を取り出して、「spec.db の版 X がスキルの版 Y と違う」と言う理由で止めるために、この文の形で探す
    const m = /版\(schema_version (.+?)\)が、スキルの版\((.+?)\)と違う/.exec(e.reason);
    if (m) throw new LedgerError(1, `spec.db の版 ${m[1]} がスキルの版 ${m[2]} と違う`, 'spec.db の版に合うスキルの版を入れてから、もう一度実行する');
    throw new LedgerError(1, `${specDb} を読めない(${e.reason})`, 'generating-specification-ledger で spec.db を作ってから、もう一度実行する');
  }
}

function main() {
  requireSqlite();
  const a = parseArgs(process.argv.slice(2), ['--docs', '--code', '--tests']);
  if (!a || a.pos.length !== 1 || !a.named['--docs'] || !a.named['--code'] || !a.named['--tests']) {
    console.error('理由: 入力を確かめるスクリプトの引数が、"<仕様管理のフォルダ>" と --docs、--code、--tests の組でない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/check-inputs.mjs" "<仕様管理のフォルダ>" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" の形で、もう一度実行する');
    process.exit(2);
  }
  const readable = (d) => { try { return fs.statSync(d).isDirectory() && (fs.readdirSync(d), true); } catch { return false; } };
  for (const [name, dir] of [['設計の文書', a.named['--docs']], ['コード', a.named['--code']], ['テスト', a.named['--tests']]]) {
    if (!readable(dir)) throw new LedgerError(1, `${name}のフォルダ ${dir} を読めない`, `${name}のフォルダのパスを確かめてから、もう一度実行する`);
  }
  const specDir = a.pos[0];
  const specDb = path.join(specDir, 'spec.db');
  const db = openSpecDb(specDb);
  let resolved;
  try { resolved = resolveReading(db); } finally { db.close(); }
  console.log(JSON.stringify({
    確定した入力: {
      'spec.db のパス': specDb,
      仕様管理のフォルダ: specDir,
      設計の文書のフォルダのパス: a.named['--docs'],
      コードのフォルダのパス: a.named['--code'],
      テストのフォルダのパス: a.named['--tests'],
      設定の出どころ: resolved.source,
      設定: resolved.reading,
      スキルの版: SCHEMA_VERSION,
    },
  }));
}
if (isMain(import.meta.url)) guard(main);
