#!/usr/bin/env node
// 目的: SKILL.md の最後の phase が雛形の 1 文だけの step を 1 つ持ち、final-output-values.js を実行する step(SKILL.md か assets/手順の進め方/流れ.md の step)の標準出力(道ごとの最終出力の見分け方の値)を、全スキル共通の決まりの「5. 最終出力の確認とユーザーへの完了の報告」の章のコマンドの形に入れた check-final-outputs.mjs が、DB、ブラウザ側、API の道と作る範囲が短いときの e2e/ で終了コード 0 になり、作らない最終出力の「なし」が確かめを空にしないことを確かめる。step は、番号でなく、本文が実行するスクリプトと phase の並びで見つける。
// 引数: なし
// 読むもの: ../../SKILL.md の最終出力の表と最後の phase、../../SKILL.md と ../../assets/手順の進め方/流れ.md の final-output-values.js を実行する step、../../references/全スキル共通の決まり.md の 5 章、../final-output-values.js の標準出力
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import '../../../共通/scripts/tests/テストの準備.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const skillDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const md = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
const flowMd = fs.readFileSync(path.join(skillDir, 'assets', '手順の進め方', '流れ.md'), 'utf8');
const common = fs.readFileSync(path.join(skillDir, 'references', '全スキル共通の決まり.md'), 'utf8');
const SENTENCE = 'リファレンス `references/全スキル共通の決まり.md` の「5. 最終出力の確認とユーザーへの完了の報告」の章を行う。';
// そのあとに続く、全スキルで同じ 3 行
const AFTER = ['章の確かめのコマンドの終了コードを次のとおりに扱う。', '終了コード 0 → 次の行、ほか → 中止(理由と次にすることは、章のとおり)。', '章のとおりに、ユーザーへの完了の報告を出す。'];

// SKILL.md と流れ.md の step を、見出しの番号と本文の組に分けるため。コードブロックの中の見出しは数えない。
function steps(text) {
  const out = [];
  let cur = null;
  let fence = false;
  for (const line of text.split('\n')) {
    // コードの囲みの中の「#」の行を、見出しと数えないため
    if (/^(```|````)/.test(line)) fence = !fence;
    if (!fence && /^#{2,3} /.test(line)) {
      cur = null;
      // step の番号と、やり方の種類を取り出すため
      const m = line.match(/^### step (\d+-\d+) .*\[(.+)\]$/);
      if (m) { cur = { no: m[1], kind: m[2], body: [] }; out.push(cur); }
      continue;
    }
    if (cur && line.trim()) cur.body.push(line);
  }
  return out;
}
const all = steps(md);
// step の番号の並びで、SKILL.md と流れ.md の step を 1 つの並びにする
const order = (s) => s.no.split('-').map(Number);
// SKILL.md と流れ.md に分かれた step を、実行の順に並べるため
const both = [...all, ...steps(flowMd)].sort((a, b) => order(a)[0] - order(b)[0] || order(a)[1] - order(b)[1]);
const decide = both.find((s) => s.body.some((l) => l.includes('決まり/まとめ.sql/final-output-values.sql')));
const last = all.at(-1);

// 全スキル共通の決まりの 5 章のコマンドから、二重引用符で囲んだ引数を取り出し、最後の「<山かっこの名前>=<値>」の形の引数を除いた 3 つを返す。
function commandHead() {
  const ch = common.slice(common.indexOf('## 5. '));
  // SKILL.md が書いたコマンドを、書かれたとおりに実行するため
  const body = ch.match(/`(node "<SKILL\.md があるフォルダ>(?:\/\.\.\/共通)?\/scripts\/shared\/確かめる\.mjs"[^`]+)`/)[1];
  const args = [...body.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  assert.equal(args.at(-1), '埋:<山かっこの名前>:=<値>', '5 章のコマンドの最後の引数が「埋:<山かっこの名前>:=<値>」である');
  return args.slice(0, -1);
}

// final-output-values.js を実行する step のコマンドの引数を、一時フォルダとツールのフォルダで埋めて実行し、標準出力の「名前=値」の行を返す。
function valuesOf(toolsDir, input) {
  // SKILL.md が書いたコマンドの引数を、書かれたとおりに渡すため
  const cmd = decide.body.join('\n').match(/`node "<SKILL\.md があるフォルダ>(?:\/\.\.\/共通)?\/scripts\/shared\/書き出す\.mjs"( "<SKILL\.md があるフォルダ>\/scripts\/決まり\/まとめ\.sql\/final-output-values\.sql"[^`]*)`/);
  assert.ok(cmd, 'final-output-values.js を実行するコマンドがある');
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fov-in-skill-'));
  try {
    fs.writeFileSync(path.join(tmp, 'confirmed-input.json'), JSON.stringify(input));
    const args = [...cmd[1].matchAll(/"([^"]*)"| ([^ "]+)/g)].map(([, quoted, bare]) => (quoted ?? bare).replace(/<([^<>]+)>/g, (m, name) => {
      if (name === 'SKILL.md があるフォルダ') return skillDir;
      if (name === '一時フォルダのパス') return tmp;
      if (name === 'ツールのフォルダのパス') return toolsDir;
      return assert.fail(`山かっこ <${name}> の値を、このテストが持たない`);
    }));
    const r = spawnSync(process.execPath, [path.join(skillDir, 'scripts', '../../共通/scripts/shared', '書き出す.mjs'), ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, `final-output-values.js: ${r.stderr}`);
    return r.stdout.split('\n').filter(Boolean);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// 5 章のコマンドの山かっこを埋め、final-output-values.js の出力を追加して実行し、終了コードと標準エラーを返す。
function run(work, toolsDir, input) {
  // 山かっこの空欄を、テストの値で埋めるため
  const fill = (s) => s.replace(/<([^<>]+)>/g, (m, name) => {
    if (name === 'SKILL.md があるフォルダ') return skillDir;
    if (name === '作業フォルダ') return work;
    return assert.fail(`山かっこ <${name}> の値を、このテストが持たない`);
  });
  const args = commandHead().map(fill).concat(valuesOf(toolsDir, input).map((p) => `埋:${p.replace('=', ':=')}`));
  assert.ok(args[0].endsWith('/../共通/scripts/shared/確かめる.mjs'), 'コマンドが共有の 確かめる.mjs を呼ぶ');
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return { status: r.status, stderr: `${r.stdout}${r.stderr}` };
}

// 道ごとの確定した入力(一時フォルダの confirmed-input.json の中身)。
function inputOf(route, extra = {}) {
  return {
    '点検の道': route,
    '書く先のパス': route === 'DB' ? 'e2e/work/worst-case' : route === 'API' ? 'なし' : 'src',
    'ふだんのデータのファイルのパス': route === 'ブラウザ側' ? 'src/members.js' : 'なし',
    'プロジェクトの有無': 'プロジェクトがある',
    'レポートの置き場': 'e2e/reports',
    '部品の名前': '会員の一覧',
    '準備の一式のフォルダ': route === 'DB' ? 'e2e' : 'なし',
    '作る範囲': 'すべての流れ',
    ...extra,
  };
}

// 道ごとに、その道が作る最終出力だけを持つ作業フォルダを作る。
function makeWork(root, { toolDir, files }) {
  const work = fs.mkdtempSync(path.join(root, 'work-'));
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true });
    fs.writeFileSync(path.join(work, f), 'x\n');
  }
  if (toolDir) {
    fs.mkdirSync(path.join(toolDir, '.tools', 'node_modules'), { recursive: true });
    for (const f of ['.gitignore', 'package.json', 'package-lock.json']) fs.writeFileSync(path.join(toolDir, '.tools', f), 'x\n');
  }
  return work;
}


test('最後の phase は、雛形の 1 文と、全スキルで同じ 3 行だけを持つ [固定] の step を 1 つ持ち、最終出力の見分け方の値を受け取る', () => {
  const lastPhase = md.slice(md.lastIndexOf('\n## phase '));
  assert.equal((lastPhase.match(/^### step /gm) || []).length, 1, '最後の phase の step は 1 つ');
  assert.equal(last.kind, '固定', '最後の step は [固定]');
  assert.deepEqual(last.body, [SENTENCE, ...AFTER]);
  assert.ok(decide, 'final-output-values.js を実行する step がある');
  // 表「受け渡す値」をなくしたので、値を出す step の文が値の名前を「」で囲んで持ち、その step が最後の step より前にあることを確かめる
  assert.ok(decide.body.some((l) => l.includes('を「最終出力の見分け方の値」にする')), 'final-output-values.js を実行する step が、標準出力を「最終出力の見分け方の値」にする');
  assert.ok(both.indexOf(decide) < both.indexOf(both.find((s) => s.no === last.no)), '最終出力の見分け方の値を出す step が、最後の step より前にある');
});

test('final-output-values.js の値を入れたコマンドが、道ごとの e2e/ で終了コード 0 になる', () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fov-in-skill-'));
  try {
    const toolDir = path.join(root, 'skill');
    const toolsDir = path.join(toolDir, '.tools');

    // DB の道: 点検用のデータと切り替えの組み込みは作らず、レポートとアダプタと記録と準備情報を持つ。
    const dbFiles = ['e2e/reports/会員の一覧.崩れのレポート.html', 'e2e/screens/会員の一覧/adapter.ts', 'e2e/screens/会員の一覧/adapter-notes.json', 'e2e/screens/会員の一覧/adjust.json', 'e2e/info/準備情報.json'];
    const dbRun = run(makeWork(root, { toolDir, files: dbFiles }), toolsDir, inputOf('DB'));
    assert.equal(dbRun.status, 0, `DB の道: ${dbRun.stderr}`);

    // ブラウザ側の道: 点検用のデータと切り替えの組み込みとレポートを持ち、アダプタと記録は作らない。
    const bwWork = makeWork(root, { toolDir, files: ['src/members.worst-case.js', 'src/worst-case-switch.js', 'e2e/reports/会員の一覧.崩れのレポート.html'] });
    const bwRun = run(bwWork, toolsDir, inputOf('ブラウザ側'));
    assert.equal(bwRun.status, 0, `ブラウザ側の道: ${bwRun.stderr}`);

    // API の道: レポートだけを持つ。
    const apiRun = run(makeWork(root, { toolDir, files: ['e2e/reports/会員の一覧.崩れのレポート.html'] }), toolsDir, inputOf('API'));
    assert.equal(apiRun.status, 0, `API の道: ${apiRun.stderr}`);

    // 作る範囲が「点検用のデータと切り替えだけ」のときは、確定した入力のレポートの置き場が「なし」で、レポートがなくても 0 になる。
    const shortWork = makeWork(root, { toolDir, files: ['src/members.worst-case.js', 'src/worst-case-switch.js'] });
    const shortRun = run(shortWork, toolsDir, inputOf('ブラウザ側', { 'レポートの置き場': 'なし', '作る範囲': '点検用のデータと切り替えだけ' }));
    assert.equal(shortRun.status, 0, `作る範囲が点検用のデータと切り替えだけ: ${shortRun.stderr}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('「なし」を入れても、作る行の確かめは空にならない', () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'fov-in-skill-'));
  try {
    const toolDir = path.join(root, 'skill');
    const toolsDir = path.join(toolDir, '.tools');
    // ツールのフォルダがない(0 件でもよいか「いいえ」の行)と、DB の道でも 1 で外れる。
    const noTool = makeWork(root, { toolDir: null, files: ['e2e/reports/会員の一覧.崩れのレポート.html'] });
    assert.equal(run(noTool, toolsDir, inputOf('DB')).status, 1, 'ツールのフォルダがないとき');
    // ツールのフォルダの直下に、表にないファイルがあるときも 1 で外れる。
    const extra = makeWork(root, { toolDir, files: ['e2e/reports/会員の一覧.崩れのレポート.html'] });
    fs.writeFileSync(path.join(toolsDir, '余分.txt'), 'x\n');
    assert.equal(run(extra, toolsDir, inputOf('DB')).status, 1, 'ツールのフォルダの直下に表にないファイルがあるとき');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('final-output-values.js の 3 つの道の出力が、最終出力の表の山かっこの名前のすべてに値を決める', () => {
  const table = md.slice(md.indexOf('### 最終出力'), md.indexOf('## できないこと'));
  const names = new Set();
  for (const l of table.split('\n')) {
    // 表の値の中の「\|」で、列を分けないため
    const cells = l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
    if (cells.length === 4 && (cells[1] === 'ファイル' || cells[1] === 'フォルダ')) {
      // 見分け方の列の、山かっこの名前をすべて集めるため
      const tick = cells[2].match(/`([^`]+)`/);
      for (const m of tick[1].matchAll(/<([^<>]+)>/g)) names.add(m[1]);
    }
  }
  assert.ok(names.size >= 6, '最終出力の表の山かっこの名前を取れる');
  for (const route of ['ブラウザ側', 'API', 'DB']) {
    const given = new Set(valuesOf('/x/skill/.tools', inputOf(route)).map((l) => l.slice(0, l.indexOf('='))));
    for (const n of names) assert.ok(given.has(n), `道「${route}」の出力が「${n}」の値を決める`);
  }
});
