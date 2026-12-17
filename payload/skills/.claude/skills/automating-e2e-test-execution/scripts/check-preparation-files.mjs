#!/usr/bin/env node
// 目的: e2e のフォルダに、テスト準備の一式のファイル(準備情報、テストデータの計画、突き合わせ、準備のファイル)があるかを確かめる(step 2-4)
// 引数: "<e2e のフォルダ>" <工程> "<テストケースの JSON のパス>"(作業フォルダで実行する。工程は、step 2-1 で決めた工程か字「読めない」)
// 読むもの: <e2e のフォルダ> の info/準備情報.json、cases/<工程>/テストケースの場所.json、cases/<工程>/テストデータの計画.json、cases/<工程>/突き合わせ.json、package.json、.npmrc、package-lock.json、e2e.config.ts、lib/services/ の下の .ts、lib/data.ts、lib/fixtures.ts、lib/auth.setup.e2e.ts、lib/users.mjs があるか(中身は読まない。node_modules はシンボリックリンクかだけを見る。secrets/ の下は見ない)
// 書くもの: なし(標準出力に「あったファイル: <あった数> 件(見たファイル <見た数> 件)」の 1 行を出す。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 はすべてのファイルがある。1 は工程が「読めない」か、足りないファイルがある(e2e のフォルダがないときを含む)。2 は呼び出しの誤り
import fs from 'node:fs';
import path from 'node:path';
import { e2ePath } from './e2e-layout.mjs';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const [e2e, stage, mdPath, ...extra] = process.argv.slice(2);
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを見ないため。
if (!e2e || !stage || !mdPath || extra.length > 0 || !/^[^/\\.][^/\\]*$/.test(stage)) {
  stop(2, 'テスト準備の一式のファイルを確かめるスクリプトの呼び出しが誤っている(引数が "<e2e のフォルダ>" と <工程> と "<テストケースの JSON のパス>" の 3 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/check-preparation-files.mjs" "<e2e のフォルダ>" <工程> "<テストケースの JSON のパス>" の形で、もう一度実行する。');
}
// step 2-1 は、テストケースの JSON の欄「工程」から工程を作れないときに、工程を字「読めない」にする。
if (stage === '読めない') {
  stop(1, `${mdPath} を読めないか、欄「工程」が決まった値(単体、結合、総合)でない。`, 'designing-black-box-test-cases でテストケースの JSON を作って承認し、setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する。');
}

const v = { 工程: stage };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
// lib/services/ は、サービスごとのファイルを下のフォルダに分けることがあるので、下のすべてのフォルダから .ts を探す。
const hasTs = (dir) => {
  try { return fs.readdirSync(dir, { recursive: true }).some((f) => String(f).endsWith('.ts') && isFile(path.join(dir, String(f)))); } catch { return false; }
};
// node_modules が環境の node_modules へのリンクのときは、版の固定がリンク先にあるので、package-lock.json を見ない。末尾の / を外して、リンクそのものを見る。
const linked = (() => { try { return fs.lstatSync(e2ePath(e2e, 'node_modules/**').replace(/[\\/]+$/, '')).isSymbolicLink(); } catch { return false; } })();

const checks = [
  ['info/準備情報.json'],
  ['cases/<工程>/テストケースの場所.json'],
  ['cases/<工程>/テストデータの計画.json'],
  ['cases/<工程>/突き合わせ.json'],
  ['package.json'],
  ['.npmrc'],
  ...(linked ? [] : [['package-lock.json']]),
  ['e2e.config.ts'],
  ['lib/services/**', 'lib/services/ の下の .ts', hasTs],
  ['lib/data.ts'],
  ['lib/fixtures.ts'],
  ['lib/auth.setup.e2e.ts'],
  ['lib/users.mjs'],
];
const missing = [];
for (const [pattern, label, test = isFile] of checks) {
  if (!test(e2ePath(e2e, pattern, v))) missing.push(label ?? pattern.replace('<工程>', stage));
}
console.log(`あったファイル: ${checks.length - missing.length} 件(見たファイル ${checks.length} 件)`);
if (missing.length > 0) {
  stop(1, `テスト準備の一式に、足りないファイル ${missing.join('、')} がある。`, `setting-up-e2e-test-data でテスト準備をしてから(足りないファイルが \`cases/${stage}/\` の外にあるときは、先に setting-up-e2e-test-harness で E2E テストを実行する仕組みを作ってから)、もう一度依頼する。`);
}
process.exit(0);
