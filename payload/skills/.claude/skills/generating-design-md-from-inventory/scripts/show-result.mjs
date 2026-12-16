#!/usr/bin/env node
// 目的: 成果物の表示を作って標準出力に出す。spec は step 3-7 の npm の新しい版の仕様の確かめの結果の表示を(npm の最新版が DESIGN.md の形を作った版と違うときだけ 1 行。最新版の仕様が形と違うときは、違うこととスキルの更新が要ることを書き、同じときは、同じことを書く。版が同じときは何も出さない)、result は step 6-9 の DESIGN.md の作成の結果の 3 行(--record を渡したときは、決定の記録の 1 行を追加した 4 行)を出す。表示の行の決まりは assets/進め役/結果の表示.md
// 引数: spec "<一時フォルダのパス>" か、result --status <書く|変更なし> --design "<DESIGN.md のパス>" --draft "<DESIGN.md の下書きのパス>" --excluded "<DESIGN.mdに入れなかった決まり.md のパス>" [--record "<決定の記録のパス>"](パスは、チャットに出す形で渡す)
// 読むもの: spec のときは、<一時フォルダのパス>/進め役の値.json の「仕様の版の確かめの結果」の latest と formVersion と latestSpecDiffers、「最新版の仕様の確かめの結果」の match。result のときは、--draft と --excluded のファイル(--excluded のファイルがないときは、入れなかった決まりを 0 件とする)
// 書くもの: 標準出力に表示の行。中止のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行
// 終了コード: 0 は表示を出した(spec で版が同じときは、何も出さずに 0)。2 は呼び出しの誤りか、値のファイルか下書きを読めない
import fs from 'node:fs';
import path from 'node:path';

const stop = (reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(2); };
const [mode, ...rest] = process.argv.slice(2);

if (mode === 'spec') {
  if (!rest[0]) stop('表示のスクリプトに、一時フォルダのパスが渡されていない。', 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" spec "<一時フォルダのパス>" の形で、もう一度実行する。');
  let r;
  try { r = JSON.parse(fs.readFileSync(path.join(rest[0], '進め役の値.json'), 'utf8'))['仕様の版の確かめの結果']; } catch { r = null; }
  if (!r || !r.latest || !r.formVersion) stop(`${rest[0]}/進め役の値.json に、仕様の版の確かめの結果の latest と formVersion がない。`, '進め役の next.mjs を step 3-3 から実行してから、もう一度実行する。');
  if (r.latest !== r.formVersion) {
    let other = null;
    try { other = JSON.parse(fs.readFileSync(path.join(rest[0], "進め役の値.json"), "utf8"))["最新版の仕様の確かめの結果"] ?? null; } catch { other = null; }
    // 最新版の仕様が形と違うことは、step 3-6 が見つけた(match が偽)か、前の実行の記録から step 3-3 が知った(latestSpecDiffers が真)。
    const differs = r.latestSpecDiffers === true || (other !== null && other.match === false);
    if (differs) console.log(`npm の @google/design.md の新しい版 ${r.latest} は、仕様が DESIGN.md の形を作った版 ${r.formVersion} と違います。${r.formVersion} の道具で検査して進めます。新しい版の仕様に合わせるには、スキルの更新が要ります。`);
    else console.log(`npm に @google/design.md の新しい版 ${r.latest} がありますが、仕様は DESIGN.md の形を作った版 ${r.formVersion} と同じです。${r.formVersion} のまま進めます。`);
  }
  process.exit(0);
}

const usage = 'node "<SKILL.md があるフォルダ>/scripts/show-result.mjs" result --status <書く|変更なし> --design "<DESIGN.md のパス>" --draft "<下書きのパス>" --excluded "<入れなかった決まりのパス>" の形で、もう一度実行する。';
if (mode !== 'result') stop('表示のスクリプトの 1 つ目の引数が spec か result でない。', usage);
const a = {};
for (let i = 0; i < rest.length; i += 2) {
  const k = rest[i].replace(/^--/, '');
  if (!['status', 'design', 'draft', 'excluded', 'record'].includes(k) || rest[i + 1] === undefined) stop(`引数 ${rest[i]} を読めない。`, usage);
  a[k] = rest[i + 1];
}
if (!['書く', '変更なし'].includes(a.status) || !a.design || !a.draft || !a.excluded) stop('--status、--design、--draft、--excluded のどれかがないか、--status が「書く」か「変更なし」でない。', usage);
let draft;
try { draft = fs.readFileSync(a.draft, 'utf8'); } catch { stop(`${a.draft} を読めない。`, 'DESIGN.md の下書きのパスを確かめてから、もう一度実行する。'); }
// 規則の件数は、8 つの頭の語の規則の見出しのうち、消した規則の見出しを除いた数とする。
const rules = draft.split(/\r?\n/).filter((l) => /^### (Colors|Typography|Layout|Elevation|Shapes|Components|Motion|Accessibility)-\d{2,}: /.test(l) && !l.includes('(消した規則)')).length;
// 入れなかった決まりの件数は、雛形の「**<番号>. 」で始まる行の数とする。
const excluded = fs.existsSync(a.excluded) ? fs.readFileSync(a.excluded, 'utf8').split(/\r?\n/).filter((l) => /^\*\*\d+\. /.test(l)).length : 0;
const out = [
  a.status === '書く' ? `DESIGN.md を書きました。規則は ${rules} 件です。DESIGN.md: ${a.design}` : `DESIGN.md は、ルールの文書から変わる箇所がなく、書き換えませんでした。DESIGN.md: ${a.design}`,
  `DESIGN.md に入れなかった決まり: ${excluded} 件(${excluded > 0 ? a.excluded : 'なし'})`,
  ...(a.record ? [`決定の記録: ${a.record}`] : []),
  '次は、checking-ui-against-design-md で、この DESIGN.md と画面を照合できます。',
];
console.log(out.join('\n'));
