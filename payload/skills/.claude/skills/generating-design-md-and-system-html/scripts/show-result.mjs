#!/usr/bin/env node
// 目的: 成果物の表示を作って標準出力に出す。spec は npm の新しい版の仕様の確かめの結果の表示を(npm の最新版が DESIGN.md の形を作った版と違うときだけ 1 行。最新版の仕様が形と違うときは、違うこととスキルの更新が要ることを書き、同じときは、同じことを書く。版が同じときは何も出さない)、result は step 6-4 の DESIGN.md とデザインシステムの HTML の作成の結果の 5 行(4 行目は、禁止語の確かめの行)を出す。表示の行の決まりは assets/手順の進め方/結果の表示.md
// 引数: spec --latest <npm の最新版> --form-version <DESIGN.md の形を作った版> --differs <true|false> か、result --status <書く|変更なし> --design "<DESIGN.md のパス>" --html "<デザインシステムの HTML のパス>" --excluded <入れなかった決まりの件数> [--banned-line "<step 5-4 の標準出力の「禁止語の確かめ:」で始まる行>"](パスは、チャットに出す形で渡す。--banned-line は、--status が「書く」のとき必須。「変更なし」のときは、DESIGN.md を書き換えず、禁止語の確かめを行っていないので、行は「禁止語の確かめ: 対象なし(DESIGN.md を書き換えなかった)」になる)
// 読むもの: result のときは、--design の DESIGN.md
// 書くもの: 標準出力に表示の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は表示を出した(spec で版が同じときは、何も出さずに 0)。2 は呼び出しの誤りか、DESIGN.md を読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { countRules } from './build-design-md.mjs';

function main(argv) {
  const stop = (reason, next) => { process.stderr.write(`理由: ${reason}\nユーザーが次にすること: ${next}\n`); return 2; };
  const [mode, ...rest] = argv;
  const a = {};
  for (let i = 0; i < rest.length; i += 2) { if (!rest[i]?.startsWith('--') || rest[i + 1] === undefined) return stop(`引数 ${rest[i]} を読めない。`, 'assets/手順の進め方/結果の表示.md の形で、もう一度実行する。'); a[rest[i].slice(2)] = rest[i + 1]; }
  if (mode === 'spec') {
    if (!a.latest || !a['form-version'] || !['true', 'false'].includes(a.differs)) return stop('spec の引数が足りない。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" spec --latest <最新版> --form-version <形の版> --differs <true|false> の形で、もう一度実行する。');
    if (a.latest !== a['form-version']) {
      if (a.differs === 'true') console.log(`npm の @google/design.md の新しい版 ${a.latest} は、仕様が DESIGN.md の形を作った版 ${a['form-version']} と違います。${a['form-version']} の道具で検査して進めます。新しい版の仕様に合わせるには、スキルの更新が要ります。`);
      else console.log(`npm に @google/design.md の新しい版 ${a.latest} がありますが、仕様は DESIGN.md の形を作った版 ${a['form-version']} と同じです。${a['form-version']} のまま進めます。`);
    }
    return 0;
  }
  if (mode !== 'result') return stop('表示のスクリプトの 1 つ目の引数が spec か result でない。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" spec か result の形で、もう一度実行する。');
  // 件数は、0 以上の整数だけを受け取る。
  if (!['書く', '変更なし'].includes(a.status) || !a.design || !a.html || !/^\d+$/.test(a.excluded ?? '')) return stop('--status(書く か 変更なし)、--design、--html、--excluded(件数)がそろっていない。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" result --status <書く|変更なし> --design "<DESIGN.md のパス>" --html "<HTML のパス>" --excluded <件数> の形で、もう一度実行する。');
  let text;
  try { text = fs.readFileSync(a.design, 'utf8'); } catch (e) { return stop(`${a.design} を読めない(${e.code ?? e.message})。`, 'DESIGN.md のパスを確かめてから、もう一度実行する。'); }
  // check-written-files.mjs が出す 3 つの形だけを受け取り、実行者が書き換えた行を止める。
  if (a.status === '書く' && !/^禁止語の確かめ: (?:通った|飛ばした\(.+\)|対象なし\(.+\))$/.test(a['banned-line'] ?? '')) return stop('--banned-line(check-written-files.mjs の標準出力の「禁止語の確かめ:」で始まる行)がないか、決めた形でない。', 'check-written-files.mjs の標準出力の「禁止語の確かめ:」で始まる行を、1 字も変えずに --banned-line に渡して、もう一度実行する。');
  const banned = a.status === '書く' ? a['banned-line'] : '禁止語の確かめ: 対象なし(DESIGN.md を書き換えなかった)';
  const head = a.status === '書く' ? `DESIGN.md を書きました。規則は ${countRules(text)} 件です。DESIGN.md: ${a.design}` : `DESIGN.md は、決定の記録から変わる箇所がなく、書き換えませんでした。DESIGN.md: ${a.design}`;
  console.log([head, `デザインシステムの HTML: ${a.html}`, `DESIGN.md に入れなかった決まり: ${a.excluded} 件`, banned, '次は、checking-ui-against-design-md で、この DESIGN.md と画面を突き合わせできます。'].join('\n'));
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
