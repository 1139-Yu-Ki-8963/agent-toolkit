#!/usr/bin/env node
// 目的: 見本を作るコマンドが実行する。架空の小さな貸出業務の文書、コード、テストを一時のフォルダに書き、このスキルのスクリプト(解析、番号の振り、番号でつなぐ、書き出し)を流して、見本の仕様管理票(spec.db、spec.sql、仕様管理票.html)を <見本のフォルダ>/仕様管理/ に書く。日時の欄と承認した人の名前には決まった文字列を入れ、何度流しても同じ中身にする
// 引数: "<見本のフォルダ>"
// 読むもの: このスキルの scripts/ のスクリプトと、scripts/tests/ledger-fixture.mjs が書く架空の見本、../references/承認の候補の一覧.schema.json、../references/組の一覧.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <見本のフォルダ>/仕様管理/spec.db、spec.sql、仕様管理票.html。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は見本を書き、確かめに合った。1 は見本を書けないか、見本が確かめに合わない。2 は引数の誤り。5 は node:sqlite を使えない
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkShape } from './shape-guard.mjs';
import { tmpDir, writeLoanSample } from './tests/ledger-fixture.mjs';

const [out, ...rest] = process.argv.slice(2);
if (!out || rest.length > 0) {
  console.error('引数が 1 個でない。node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。');
  process.exit(2);
}
const here = path.dirname(fileURLToPath(import.meta.url));
// 見本は日時を持たないので、日時の欄に、決まった文字列「見本の日時」を入れる
const run = (name, ...args) => spawnSync(process.execPath, [path.join(here, name), ...args], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_NOW: '見本の日時', SPEC_LEDGER_APPROVER: '見本の承認者' } });
const tmp = tmpDir('make-sample-');
try {
  const root = path.join(tmp, 'project');
  writeLoanSample(root);
  const work = path.join(tmp, 'work');
  const dest = path.join(path.resolve(out), '仕様管理');
  const steps = [
    ['parse-sources.mjs', work, '--docs', path.join(root, 'docs'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests')],
    ['assign-spec-numbers.mjs', work],
    ['link-by-number.mjs', work],
    ['answer-all', work],
    ['write-ledger.mjs', work, dest, '--overwrite'],
    ['check-written-ledger.mjs', dest],
  ];
  // 上流か下流のつながりがなく答えもない記載の候補に、すべて「却下する」と答える(見本では、つながりのない記載を ✕ のまま残す)。候補が 0 件になるまで、聞いて反映することをくり返す
  const answerAll = (w) => {
    for (let round = 0; round < 20; round++) {
      const asked = run('decide-ask-mode.mjs', w);
      if (asked.status !== 0) return asked;
      const list = JSON.parse(fs.readFileSync(path.join(w, '承認の候補の一覧.json'), 'utf8'));
      const listShape = checkShape('承認の候補の一覧', list);
      if (listShape.length > 0) return { status: 1, stdout: '', stderr: `承認の候補の一覧.json が形に合わない(${listShape.join('、')})` };
      if (list.聞き方 === 'なし') return asked;
      const dir = path.join(w, '答え');
      fs.mkdirSync(dir, { recursive: true });
      const nos = list.候補.map((c) => c.候補の番号);
      if (list.聞き方 === 'ユーザー確認') for (const n of nos) fs.writeFileSync(path.join(dir, `候補${n}.txt`), '却下する');
      else if (list.聞き方 === '番号付きの一覧') fs.writeFileSync(path.join(dir, '全件.txt'), `却下 ${nos.join(',')}`);
      else {
        const made = run('make-answer-html.mjs', w);
        if (made.status !== 0) return made;
        const groups = JSON.parse(fs.readFileSync(path.join(w, '組の一覧.json'), 'utf8'));
        const groupShape = checkShape('組の一覧', groups);
        if (groupShape.length > 0) return { status: 1, stdout: '', stderr: `組の一覧.json が形に合わない(${groupShape.join('、')})` };
        for (const g of groups.組の一覧) fs.writeFileSync(path.join(dir, `組${g.組の番号}.txt`), `却下 ${g.候補の番号.join(',')}`);
      }
      const applied = run('apply-answers.mjs', w);
      if (applied.status !== 0) return applied;
    }
    return { status: 1, stdout: '', stderr: '20 回聞いても、候補が 0 件にならない' };
  };
  for (const [name, ...args] of steps) {
    const r = name === 'answer-all' ? answerAll(args[0]) : run(name, ...args);
    // write-ledger.mjs の 3 は、今の中身と同じで書かなかった正常な終わり(同じフォルダに 2 回目を流したとき)
    if (r.status !== 0 && !(name === 'write-ledger.mjs' && r.status === 3)) {
      console.error(`見本を作る途中の ${name} が終了コード ${r.status} で終わった: ${(r.stderr || r.stdout).trim()}。直し方: 表示された理由を直してから、もう一度実行する`);
      // 途中のスクリプトの 5(node:sqlite を使えない)は、そのまま伝える。ほかは、見本を作れなかったことを 1 で伝える
      // 一時フォルダを消してから終わるように、終了コードだけを決めて抜ける
      process.exitCode = r.status === 5 ? 5 : 1;
      break;
    }
  }
  if (!process.exitCode) console.log(`見本を ${dest} に書いた`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
