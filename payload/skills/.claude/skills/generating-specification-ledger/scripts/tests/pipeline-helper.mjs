#!/usr/bin/env node
// 目的: スキルのスクリプトのテストが使う部品。小さい見本(貸出業務)の文書、コード、テストを一時のフォルダに書き、スクリプトを子のプロセスで流して、作業中の spec.db を、解析、番号の振り、番号でつなぐのどこまで進めた状態にし、承認の候補が 0 件になるまで、同じ答えを書いて反映することをくり返す
// 引数: なし(import して使う。直接実行すると何もせず終了コード 0 で終わる)
// 読むもの: ../ のスクリプト
// 書くもの: 呼び出し側が渡したフォルダの下の見本のファイルと作業中の spec.db と、作業フォルダの 答え/ の下の答えの文のファイル(候補<番号>.txt、全件.txt、組<番号>.txt)。流すスクリプトが、作業フォルダにそれぞれの出力を書く
// 終了コード: 0 は正常
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { 直接か } from '../../../共通/scripts/shared/動作を選ぶ.mjs';
import { writeLoanSample } from './ledger-fixture.mjs';

export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const NOW = '2026-01-01T00:00:00.000Z';
// スクリプトを引数なしの環境で子のプロセスとして流す。日時と承認した人は決まった値にする
// 仕様台帳.mjs の動作は、もとの名前(<動作>.mjs)で呼べる
export const ACTIONS = ['assign-spec-numbers', 'check-link-proposals', 'link-by-number', 'find-unlinked-groups', 'decide-ask-mode', 'check-inputs', 'collect-proposals', 'apply-answers', 'write-ledger', 'parse-sources'];
export function runScript(name, args = [], env = {}) {
  const action = ACTIONS.find((a) => name === `${a}.mjs`);
  return spawnSync(process.execPath, [...(action ? [path.join(SCRIPTS, '仕様台帳.mjs'), action] : [path.join(SCRIPTS, name)]), ...args], { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, SPEC_LEDGER_NOW: NOW, SPEC_LEDGER_APPROVER: 'テストの承認者', ...env } });
}
export const inputArgs = (root) => ['--docs', path.join(root, 'docs'), '--code', path.join(root, 'src'), '--tests', path.join(root, 'tests')];
// 小さい見本を root に書き、作業フォルダ work を、stage(parse、assign、link)まで進める
export function prepare(root, work, stage = 'link') {
  writeLoanSample(root);
  const steps = [['parse-sources.mjs', [work, ...inputArgs(root)]], ['assign-spec-numbers.mjs', [work]], ['link-by-number.mjs', [work]]];
  const upto = { parse: 1, assign: 2, link: 3 }[stage];
  for (const [name, args] of steps.slice(0, upto)) {
    const r = runScript(name, args);
    if (r.status !== 0) throw new Error(`${name} が終了コード ${r.status}: ${r.stderr}`);
  }
}
// 承認の候補のすべてに、同じ答え(既定は「却下」)を出し、候補が 0 件になるまで、聞いて反映することをくり返す。聞き方(ユーザー確認、番号付きの一覧、組)ごとの答えの文を、スクリプトが読む形で書く。くり返した回数を返す
export function answerAll(work, word = '却下') {
  for (let round = 0; round < 20; round++) {
    const asked = runScript('decide-ask-mode.mjs', [work]);
    if (asked.status !== 0) throw new Error(`decide-ask-mode.mjs が終了コード ${asked.status}: ${asked.stderr}`);
    const list = JSON.parse(asked.stdout);
    if (list.聞き方 === 'なし') return round;
    const dir = path.join(work, '答え');
    fs.mkdirSync(dir, { recursive: true });
    // 聞き方が「組」のときは、標準出力が候補を持たないので、候補の一覧のファイルから読む
    const nos = JSON.parse(fs.readFileSync(path.join(work, '承認の候補の一覧.json'), 'utf8')).候補.map((c) => c.候補の番号);
    if (list.聞き方 === 'ユーザー確認') for (const n of nos) fs.writeFileSync(path.join(dir, `候補${n}.txt`), `${word}する`);
    else if (list.聞き方 === '番号付きの一覧') fs.writeFileSync(path.join(dir, '全件.txt'), `${word} ${Math.min(...nos)}-${Math.max(...nos)}`);
    else {
      const made = runScript('../../共通/scripts/shared/書き出す.mjs', answerHtmlArgs(work));
      if (made.status !== 0) throw new Error(`決まり/まとめ.sql/make-answer-html.sql が終了コード ${made.status}: ${made.stderr}`);
      for (const g of JSON.parse(fs.readFileSync(path.join(work, '組の一覧.json'), 'utf8')).組の一覧) fs.writeFileSync(path.join(dir, `組${g.組の番号}.txt`), `${word} ${g.候補の番号.join(',')}`);
    }
    const applied = runScript('apply-answers.mjs', [work]);
    if (applied.status !== 0) throw new Error(`apply-answers.mjs が終了コード ${applied.status}: ${applied.stdout}${applied.stderr}`);
  }
  throw new Error('20 回聞いても、候補が 0 件にならない');
}
// 承認の候補を組に分ける決まり(決まり/まとめ.sql/make-answer-html.sql)を、一時フォルダに対して流すときの引数
export const answerHtmlArgs = (work) => ['決まり/まとめ.sql/make-answer-html.sql', '--形', '一覧=../references/承認の候補の一覧.schema.json:1', `一覧=${path.join(work, '承認の候補の一覧.json')}`];
if (直接か(import.meta.url)) process.exit(0);
