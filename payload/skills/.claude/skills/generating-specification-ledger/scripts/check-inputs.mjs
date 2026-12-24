#!/usr/bin/env node
// 目的: 確定した入力を確かめ、読み方を決める。依頼の文の設定の値(引数 --setting のファイルの JSON)を受けたときは、形のファイル references/文書の読み方の設定.schema.json で確かめ、仕様管理のフォルダの 文書の読み方の設定.json の今の中身と比べて、ファイルがないときと中身が違うときは、一時フォルダに写しを書いて、書く一覧に出す(仕様管理のフォルダへは書かない)。node:sqlite を使えない版では、理由「node を 22.5 以上にする」を出して終了コード 5 で止まる。設計の文書、コード、テストのフォルダを読めないとき、設定の値か設定のファイルの形が違うとき、前の回の spec.db の版がスキルの版(整数 2)と違うときは、理由と次にすることを出して終了コード 1 で止まる。設定の形が違うときの次にすることは、「依頼の文の設定の値を直して、もう一度実行する」とする。既定の読み方は、設計の文書のフォルダの下の 要件/、基本設計/、詳細設計/ と、テストのフォルダの下の unit/、integration/、e2e/、見出しの深さ 1、文書の番号の形 [A-Z]{1,4}-[0-9]{1,5} とし、設定があるときは、欄ごとにその値で置き換える
// 引数: --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--ledger "<仕様管理のフォルダ>"] [--setting "<設定の値の JSON を書いたファイル>"] [--config "<文書の読み方の設定.json か「なし」>"] [--prev "<前の回の spec.db か「なし」>"]。--ledger を渡すと、そのフォルダの直下の 文書の読み方の設定.json と spec.db があるときだけ、設定と前の回として使う(直下だけを見て、下のフォルダは見ない。0 件のときは、設定は既定の値、前の回はなし)。--setting は --ledger と一緒に渡し、設定のファイルより先に使う。--config と --prev は、--ledger より先に使う [--tmp "<一時フォルダのパス>"](--setting のときは必須)
// 読むもの: 3 つのフォルダ(読めるかだけ)、仕様管理のフォルダの直下の 文書の読み方の設定.json と spec.db の有無、--setting のファイル(依頼の文の設定の値の JSON。--setting を受けたときだけ)、設定のファイル、前の回の spec.db の db_meta、../references/文書の読み方の設定.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: --setting の値が今の設定と違うときは <一時フォルダのパス>/文書の読み方の設定.json。標準出力に JSON({"読み方"})。止まるときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行。確かめの一時のファイルを環境変数 TMPDIR の下に作り、終わる前に消す
// 終了コード: 0 は確かめた。4 は確かめて、中身が違う 文書の読み方の設定.json が既にある(上書きするパスは、標準出力の欄「書く一覧」の「書く先」)。1 はフォルダか設定か前の回の spec.db に誤りがあるか、Ajv 一式を読めない。2 は引数の誤り。5 は node:sqlite を使えない
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LedgerError, guard, isMain, openLedger, readReadingConfig, requireSqlite } from './ledger-db.mjs';
import { parseArgs } from './parse-sources.mjs';
import { checkShape } from './shape-guard.mjs';

const FIX_SETTING = '依頼の文の設定の値を直して、もう一度実行する';
// 設定の値(JSON の文)を、形のファイルと、readReadingConfig の値の検査で確かめる。外れたときは、次にすることを「依頼の文の設定の値を直す」に置き換えた誤りを投げる(readReadingConfig は、設定のファイルを直すと言う文を持つので、その文を使わない)
function checkSetting(raw, where, tmpFile) {
  const bad = (reason) => new LedgerError(1, reason, FIX_SETTING);
  const shape = checkShape('文書の読み方の設定', raw);
  if (shape.length > 0) throw bad(`${where}が形に合わない(${shape.join('、')})`);
  fs.writeFileSync(tmpFile, JSON.stringify(raw));
  try { readReadingConfig(tmpFile); } catch (e) {
    // 使う人が知らない一時のファイルのパスを理由の文に出さないため、パスの部分を、設定の値の呼び方に置き換える
    if (e instanceof LedgerError) throw bad(e.reason.split(`文書の読み方の設定 ${tmpFile}`).join(where));
    throw e;
  }
}

function main() {
  requireSqlite();
  const argv = process.argv.slice(2);
  const a = parseArgs(argv, ['--docs', '--code', '--tests', '--ledger', '--setting', '--config', '--prev', '--tmp']);
  if (!a || a.pos.length !== 0 || !a.named['--docs'] || !a.named['--code'] || !a.named['--tests']) {
    console.error('理由: 入力を確かめるスクリプトの引数が、--docs、--code、--tests の組でない');
    console.error('ユーザーが次にすること: node "<SKILL.md があるフォルダ>/scripts/check-inputs.mjs" --docs "<設計の文書のフォルダ>" --code "<コードのフォルダ>" --tests "<テストのフォルダ>" [--ledger "<仕様管理のフォルダ>"] [--setting "<設定の値を書いたファイル>"] [--config "<設定のパス>"] [--prev "<前の回の spec.db>"] [--tmp "<一時フォルダのパス>"] の形で、もう一度実行する');
    process.exit(2);
  }
  const readable = (d) => { try { return fs.statSync(d).isDirectory() && (fs.readdirSync(d), true); } catch { return false; } };
  for (const [name, dir] of [['設計の文書', a.named['--docs']], ['コード', a.named['--code']], ['テスト', a.named['--tests']]]) {
    if (!readable(dir)) throw new LedgerError(1, `${name}のフォルダ ${dir} を読めない`, `${name}のフォルダのパスを確かめてから、もう一度実行する`);
  }
  // 仕様管理のフォルダの直下に、設定と前の回の spec.db があるかを、ファイルの有無だけで決める
  const inLedger = (name) => { const f = a.named['--ledger'] ? path.join(a.named['--ledger'], name) : null; return f && fs.existsSync(f) ? f : null; };
  const setting = a.named['--setting'];
  if (setting !== undefined && !a.named['--ledger']) throw new LedgerError(2, '--setting を、仕様管理のフォルダ(--ledger)なしで受けた', 'node "<SKILL.md があるフォルダ>/scripts/check-inputs.mjs" ... --ledger "<仕様管理のフォルダ>" --setting "<設定の値を書いたファイル>" の形で、もう一度実行する');
  let cfg = a.named['--config'] && a.named['--config'] !== 'なし' ? a.named['--config'] : (a.named['--config'] ? null : inLedger('文書の読み方の設定.json'));
  let origin = cfg;
  let written = 'なし';
  const writeList = [];
  if (setting !== undefined && !a.named['--tmp']) throw new LedgerError(2, '--setting を、一時フォルダ(--tmp)なしで受けた', 'node "<SKILL.md があるフォルダ>/scripts/check-inputs.mjs" ... --tmp "<一時フォルダのパス>" --ledger "<仕様管理のフォルダ>" --setting "<設定の値を書いたファイル>" の形で、もう一度実行する');
  const prev = a.named['--prev'] && a.named['--prev'] !== 'なし' ? a.named['--prev'] : (a.named['--prev'] ? null : inLedger('spec.db'));
  const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-inputs-'));
  try {
    const tmpFile = path.join(work, '文書の読み方の設定.json');
    if (setting !== undefined) {
      // 依頼の文の設定の値は、仕様管理のフォルダへ書く前に、形と値を確かめる。今の中身と同じときは書かない
      let raw;
      try { raw = JSON.parse(fs.readFileSync(setting, 'utf8')); } catch (e) { throw new LedgerError(1, `依頼の文の設定の値を JSON として読めない(${String(e.message).split('\n')[0]})`, FIX_SETTING); }
      checkSetting(raw, '依頼の文の設定の値', tmpFile);
      cfg = path.join(a.named['--ledger'], '文書の読み方の設定.json');
      origin = '依頼の文の設定の値';
      const text = `${JSON.stringify(raw, null, 2)}\n`;
      if (fs.existsSync(cfg) && fs.readFileSync(cfg, 'utf8') === text) written = '変更なし';
      else {
        // 仕様管理のフォルダへは、SKILL.md の step がこの一時のファイルを読んで書く
        const copy = path.join(a.named['--tmp'], '文書の読み方の設定.json');
        fs.writeFileSync(copy, text);
        // 書いた直後のファイルを読み直して、形と値を確かめる
        checkSetting(JSON.parse(fs.readFileSync(copy, 'utf8')), '依頼の文の設定の値', tmpFile);
        writeList.push({ 一時フォルダのパス: copy, 書く先: cfg });
        cfg = copy;
        written = fs.existsSync(path.join(a.named['--ledger'], '文書の読み方の設定.json')) ? '上書き' : '新規';
      }
    } else if (cfg) {
      // 設定のファイルは、読む直前に、形のファイルで確かめる。使う人が直接書くファイルではないので、直すのは依頼の文の設定の値とする
      let raw;
      try { raw = JSON.parse(fs.readFileSync(cfg, 'utf8')); } catch (e) { throw new LedgerError(1, `文書の読み方の設定 ${cfg} を JSON として読めない(${String(e.message).split('\n')[0]})`, FIX_SETTING); }
      checkSetting(raw, `文書の読み方の設定 ${cfg}`, tmpFile);
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  const reading = readReadingConfig(cfg);
  if (prev) openLedger(prev).close();
  const docs = a.named['--docs'];
  const tests = a.named['--tests'];
  console.log(JSON.stringify({
    読み方: {
      工程ごとの文書のフォルダ: Object.fromEntries(Object.entries(reading.文書のフォルダ).map(([k, v]) => [k, path.join(docs, v)])),
      コードのフォルダ: a.named['--code'],
      工程ごとのテストのフォルダ: Object.fromEntries(Object.entries(reading.テストのフォルダ).map(([k, v]) => [k, path.join(tests, v)])),
      見出しの深さ: reading.見出しの深さ,
      文書の番号の形: reading.文書の番号の形,
      設定の出どころ: origin ?? '既定の値',
      設定のパス: cfg ?? 'なし',
      設定の書き込み: written,
      書く一覧: writeList,
      前の回の有無: prev !== null,
      '前の回の spec.db のパス': prev ?? 'なし',
    },
  }));
  // 既にあるファイルの上書きは、人の答えを待つので、呼び出し側が分かれる終了コードにする
  if (written === '上書き') process.exitCode = 4;
}
if (isMain(import.meta.url)) guard(main);
