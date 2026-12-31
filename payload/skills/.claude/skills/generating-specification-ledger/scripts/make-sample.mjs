#!/usr/bin/env node
// 目的: 見本を作るコマンドが実行する。架空の貸出業務の文書、コード、テスト(7 機能)を一時のフォルダに書き、このスキルのスクリプト(解析、番号の振り、番号でつなぐ、承認の反映、書き出し)を流して、見本の仕様管理票(spec.db、spec.sql、仕様管理票.html)を <見本のフォルダ>/仕様管理/ に、総合テストをまだ書いていないプロジェクトの仕様管理票.html を <見本のフォルダ>/総合テストが対象外/ に、チャットへの表示の見本(.txt)を <見本のフォルダ> の直下に書く。日時の欄と承認した人の名前には決まった文字列を入れ、何度流しても同じ中身にする
// 引数: "<見本のフォルダ>"
// 読むもの: このスキルの scripts/ のスクリプトと、scripts/tests/sample-project.mjs が書く架空の見本、../references/承認の候補の一覧.schema.json、../references/組の一覧.schema.json、../.tools/node_modules(Ajv 一式。環境変数 SKILL_DATA_CHECK_TOOLS があるときはそのフォルダの node_modules)
// 書くもの: <見本のフォルダ>/仕様管理/spec.db、spec.sql、仕様管理票.html、<見本のフォルダ>/総合テストが対象外/仕様管理票.html、<見本のフォルダ>/仕様管理票を作りました.txt、承認の候補を組に分けました.txt。環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は見本を書き、確かめに合った。1 は見本を書けないか、見本が確かめに合わない。2 は引数の誤り。5 は node:sqlite を使えない
import スキル from '../../共通/scripts/スキル.js';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkShape } from '../../共通/scripts/台帳の部品.mjs';
import { put, tmpDir } from './tests/ledger-fixture.mjs';
import { NOT_WRITTEN, UNDECIDED, writeSampleProject } from './tests/sample-project.mjs';
import { openWork } from '../../共通/scripts/台帳の部品.mjs';
import { execFileSync } from 'node:child_process';
import { answerHtmlArgs } from './tests/pipeline-helper.mjs';

const [out, ...rest] = process.argv.slice(2);
if (!out || rest.length > 0) {
  console.error('引数が 1 個でない。node scripts/make-sample.mjs "<見本のフォルダ>" の形で実行してください。');
  process.exit(2);
}
const here = path.dirname(fileURLToPath(import.meta.url));
// 見本は日時を持たないので、日時の欄に、決まった文字列「見本の日時」を入れる
const run = (name, ...args) => spawnSync(process.execPath, [...(name.includes('shared/') ? [path.join(here, name)] : [path.join(here, '仕様台帳.mjs'), name.replace(/\.mjs$/, '')]), ...args], { encoding: 'utf8', env: { ...process.env, SPEC_LEDGER_NOW: '見本の日時', SPEC_LEDGER_APPROVER: '見本の承認者' } });
const tmp = tmpDir('make-sample-');
// 見本の答え。「基本設計に書かない」と承認する要件と、「今は決めない」と答える要件の「下流なし」のほかは、却下する(つながりのない記載を ✕ のまま残す)
const choose = (w, candidate) => {
  const db = openWork(w);
  const row = db.prepare('SELECT p.kind AS kind, p.col AS col, r.doc_no AS doc_no FROM pending p LEFT JOIN requirement r ON r.spec_no = p.up_no WHERE p.pending_id = ?').get(candidate.元.pending_id);
  db.close();
  if (row?.kind === '下流なしの案' && row.col === '基本設計' && row.doc_no === NOT_WRITTEN) return '承認';
  if (row?.kind === '下流なしの案' && row.col === '基本設計' && row.doc_no === UNDECIDED) return '今は決めない';
  return '却下';
};
// 上流か下流のつながりがなく答えもない記載の候補が、0 件になるまで、聞いて反映することをくり返す
const answerAll = (w, shown) => {
  for (let round = 0; round < 20; round++) {
    const asked = run('decide-ask-mode.mjs', w);
    if (asked.status !== 0) return asked;
    const list = JSON.parse(fs.readFileSync(path.join(w, '承認の候補の一覧.json'), 'utf8'));
    const listShape = checkShape('承認の候補の一覧', list);
    if (listShape.length > 0) return { status: 1, stdout: '', stderr: `承認の候補の一覧.json が形に合わない(${listShape.join('、')})` };
    if (list.聞き方 === 'なし') return asked;
    const answers = new Map(list.候補.map((c) => [c.候補の番号, choose(w, c)]));
    // 1 つの文に、承認、却下、今は決めないの番号を並べる
    const answerText = (nos) => ['承認', '却下', '今は決めない'].map((a) => [a, nos.filter((n) => answers.get(n) === a)]).filter(([, ns]) => ns.length).map(([a, ns]) => `${a} ${ns.join(',')}`).join(' ');
    const dir = path.join(w, '答え');
    fs.mkdirSync(dir, { recursive: true });
    const nos = [...answers.keys()];
    if (list.聞き方 === 'ユーザー確認') for (const n of nos) fs.writeFileSync(path.join(dir, `候補${n}.txt`), { 承認: '承認する', 却下: '却下する', 今は決めない: '今は決めない' }[answers.get(n)]);
    else if (list.聞き方 === '番号付きの一覧') fs.writeFileSync(path.join(dir, '全件.txt'), answerText(nos));
    else {
      const made = run('../../共通/scripts/shared/書き出す.mjs', ...answerHtmlArgs(w));
      if (made.status !== 0) return made;
      // チャットの見本には、最初に出した表示を使う。一時フォルダのパスは、決まった文字列にする
      shown.ask ??= made.stdout.split(w).join('<一時フォルダのパス>');
      const groups = JSON.parse(fs.readFileSync(path.join(w, '組の一覧.json'), 'utf8'));
      const groupShape = checkShape('組の一覧', groups);
      if (groupShape.length > 0) return { status: 1, stdout: '', stderr: `組の一覧.json が形に合わない(${groupShape.join('、')})` };
      for (const g of groups.組の一覧) fs.writeFileSync(path.join(dir, `組${g.組の番号}.txt`), answerText(g.候補の番号));
    }
    const applied = run('apply-answers.mjs', w);
    if (applied.status !== 0) return applied;
  }
  return { status: 1, stdout: '', stderr: '20 回聞いても、候補が 0 件にならない' };
};
// 架空のプロジェクト 1 つの仕様管理票を dest に書く。失敗したら、終了コードを決めて false を返す
const build = (label, dest, options, shown) => {
  const root = path.join(tmp, label, 'project');
  writeSampleProject(root, options);
  const work = path.join(tmp, label, 'work');
  const steps = [
    ['parse-sources.mjs', work, '--docs', path.join(root, 'docs'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests')],
    ['assign-spec-numbers.mjs', work],
    ['link-by-number.mjs', work],
    ['answer-all', work],
    ['write-ledger.mjs', work, dest, '--overwrite'],
    ['write-ledger.mjs', '--verify', dest],
  ];
  for (const [name, ...args] of steps) {
    const r = name === 'answer-all' ? answerAll(args[0], shown) : run(name, ...args);
    // write-ledger.mjs の 3 は、今の中身と同じで書かなかった正常な終わり(同じフォルダに 2 回目を流したとき)
    if (r.status !== 0 && !(name === 'write-ledger.mjs' && r.status === 3)) {
      console.error(`見本を作る途中の ${name} が終了コード ${r.status} で終わった: ${(r.stderr || r.stdout).trim()}。直し方: 表示された理由を直してから、もう一度実行する`);
      // 途中のスクリプトの 5(node:sqlite を使えない)は、そのまま伝える。ほかは、見本を作れなかったことを 1 で伝える
      // 一時フォルダを消してから終わるように、終了コードだけを決めて抜ける
      process.exitCode = r.status === 5 ? 5 : 1;
      return false;
    }
  }
  return true;
};
try {
  const base = path.resolve(out);
  const dest = path.join(base, '仕様管理');
  const shown = {};
  if (build('main', dest, {}, shown)) {
    // 総合テストをまだ書いていないプロジェクトは、仕様管理票.html だけを見本にする
    const other = path.join(tmp, 'other-out');
    if (build('other', other, { withE2e: false }, {})) {
      put(base, '総合テストが対象外/仕様管理票.html', fs.readFileSync(path.join(other, '仕様管理票.html'), 'utf8'));
      const html = fs.readFileSync(path.join(dest, '仕様管理票.html'), 'utf8');
      const [, needs, total] = /要確認 ([0-9]+) 件\(仕様 ([0-9]+) 件\)/.exec(html);
      put(base, '仕様管理票を作りました.txt', execFileSync(process.execPath, [fileURLToPath(new URL('../../共通/scripts/shared/書き出す.mjs', import.meta.url)), '決まり/表示の結果.sql', '先:=<作業フォルダ>/仕様管理', `要確認:=${needs}`, `仕様:=${total}`], { encoding: 'utf8' }));
      if (shown.ask) put(base, '承認の候補を組に分けました.txt', shown.ask);
      console.log(`見本を ${dest} に書いた`);
    }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
