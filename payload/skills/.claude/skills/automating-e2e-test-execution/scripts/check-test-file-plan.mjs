#!/usr/bin/env node
// 目的: AI が決めたテストのファイルの案の JSON を、形、元の md の ID、テストのファイルのパス、実行しない行、実行しない行の提案、部品、決まらない行で確かめる(step 3-1)
// 引数: "<e2e のフォルダ>" "<案の JSON>"(作業フォルダで実行する。案の JSON の形は、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章が書く)
// 読むもの: 案の JSON、<e2e のフォルダ>/cases/<工程>/テストケースの場所.txt が指す元の md(最初の表の列「ID」だけ)、戻ったときが false のときの <e2e のフォルダ>/cases/<工程>/突き合わせ.md(表「テストケースの修正の提案」の列「ID」と「根拠」だけ)、このスクリプトの 1 つ上の assets/e2e-layout.json
// 書くもの: なし(外れた箇所ごとに、箇所と直し方の行を標準エラーに出す。合格のときは標準出力に「合格: 」で始まる 1 行を出す。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 は合格。1 は外れた箇所がある(決まらない行があるときを含む)。2 は呼び出しの誤りか、読むファイルを読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { layout, e2ePath } from './e2e-layout.mjs';
import { mdIds, writable } from './check-triage-results.mjs';

// 表「テストケースの修正の提案」に、この根拠で始まる行を持つ ID は、実行しない行に入る。
export const SKIP_REASONS = ['テストケースの手順を、この e2e の道具ではそのまま行えない', 'テストケースが画面の URL を決めていない', 'テストケースが値を決めていない'];
// このスキルが追加する提案は、手順か画面の URL の提案だけで、値の提案は setting-up-e2e-test-data が書く。
export const PROPOSAL_REASONS = SKIP_REASONS.slice(0, 2);
const OWNER_LINE = layout.projectHeader[1];
const NEXT_NG = '標準エラーの行が指す箇所を、テストケースの md と突き合わせとテストデータの計画で確かめ、テストのファイルの案を直してから、もう一度実行する。決まらない行は、その行のテストケースを designing-black-box-test-cases で直してから、もう一度依頼する。';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const ng = (errors, where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);
const text = (v) => typeof v === 'string' && v.trim() !== '';
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読まないため。
export const stageOk = (v) => typeof v === 'string' && /^[^/\\.][^/\\]*$/.test(v);

// 突き合わせの見出し「テストケースの修正の提案」の下の最初の表から、行ごとの ID と根拠を集める。見出しか表か列がないときは null。
// セルの中の縦棒は \| と書かれるので、前に \ のない縦棒だけで区切る。
export function proposalRows(mdText) {
  const lines = mdText.split(/\r?\n/);
  const h = lines.findIndex((l) => /^#+\s*テストケースの修正の提案\s*$/.test(l.trim()));
  if (h < 0) return null;
  let head = h + 1;
  while (head < lines.length && !lines[head].trim().startsWith('|') && !/^#/.test(lines[head])) head++;
  if (head >= lines.length || !lines[head].trim().startsWith('|')) return null;
  const cells = (l) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
  const cols = cells(lines[head]);
  const ci = cols.indexOf('ID'), ri = cols.indexOf('根拠');
  if (ci < 0 || ri < 0) return null;
  const rows = [];
  for (let i = head + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    const c = cells(lines[i]);
    rows.push({ ID: c[ci] ?? '', 根拠: c[ri] ?? '' });
  }
  return rows;
}

// 案の形と中身を確かめ、外れた箇所の行を errors に追加する。ids は元の md の ID、proposals は突き合わせの提案の行(戻ったときが true のときは使わない)。
export function checkPlan(r, ids, proposals, errors) {
  const stage = r.工程;
  const arr = (name) => {
    if (Array.isArray(r[name])) return r[name];
    ng(errors, name, `欄「${name}」が配列でない`, `欄「${name}」を配列にする(0 件のときは [])`);
    return [];
  };
  const files = arr('テストのファイル'), parts = arr('部品'), skips = arr('実行しない行'), props = arr('実行しない行の提案'), unknown = arr('決まらない');
  const back = r.戻ったとき;
  if (back !== true && back !== false) ng(errors, '戻ったとき', '欄「戻ったとき」が true か false でない', 'step 3-15 から戻って書くときは true、ほかのときは false にする');

  skips.forEach((id, k) => {
    if (!ids.includes(id)) ng(errors, `実行しない行[${k}](${id})`, `ID「${id}」が元の md の列「ID」にない`, 'ID を、元の md の列「ID」の値にする');
  });
  const seen = new Set();
  files.forEach((f, k) => {
    const where = `テストのファイル[${k}](${f?.ID ?? 'ID なし'})`;
    if (!ids.includes(f?.ID)) ng(errors, where, `ID「${f?.ID}」が元の md の列「ID」にない`, 'ID を、元の md の列「ID」の値にする');
    else if (skips.includes(f.ID)) ng(errors, where, `ID「${f.ID}」が実行しない行にある`, 'その行のテストのファイルを案から外すか、実行しない行から外す');
    if (seen.has(f?.ID)) ng(errors, where, `ID「${f?.ID}」のテストのファイルが 2 件以上ある`, '同じ ID のテストのファイルを 1 件にまとめる');
    seen.add(f?.ID);
    const want = text(f?.ID) ? e2ePath('', 'cases/<工程>/<工程>-<ID>.e2e.ts', { 工程: stage, ID: f.ID }) : null;
    if (!want || f?.パス !== want) ng(errors, where, `パス「${f?.パス}」が cases/${stage}/${stage}-<ID>.e2e.ts の形でない`, `パスを「${want ?? `cases/${stage}/${stage}-<ID>.e2e.ts`}」にする`);
    if (!text(f?.全文)) ng(errors, where, '全文が空でない文字でない', 'テストのファイルの全文を、リファレンス references/書くファイルの形.md の「テストのファイルの雛形」の章の形で書く');
  });

  props.forEach((p, k) => {
    const where = `実行しない行の提案[${k}](${p?.ID ?? 'ID なし'})`;
    if (!skips.includes(p?.ID)) ng(errors, where, `ID「${p?.ID}」が実行しない行にない`, 'その ID を実行しない行に追加するか、提案を外す');
    for (const x of ['元の文', '直す案', '根拠']) if (!text(p?.[x])) ng(errors, where, `${x}が空でない文字でない`, `${x}を書く`);
    if (text(p?.根拠) && !PROPOSAL_REASONS.some((s) => p.根拠.startsWith(s))) ng(errors, where, `根拠が「${PROPOSAL_REASONS.join('」か「')}」で始まらない`, `根拠を「${PROPOSAL_REASONS.join('」か「')}」で始め、そのあとに理由を括弧で添える`);
  });

  parts.forEach((p, k) => {
    const where = `部品[${k}](${p?.パス ?? 'パスなし'})`;
    if (!text(p?.パス) || !writable(p.パス, true, { 工程: stage })) ng(errors, where, `パス「${p?.パス}」が、持ち主がプロジェクトで、このスキルが作るか書き換える置き場にない`, 'パスを、このスキルが改造してよいプロジェクトの部品の、e2e のフォルダからのパスにする');
    const head = typeof p?.全文 === 'string' ? p.全文.split(/\r?\n/).slice(0, 5).map((l) => l.trim()) : [];
    if (!head.includes(OWNER_LINE)) ng(errors, where, `全文の頭の 5 行に、持ち主の行「${OWNER_LINE}」がない`, '頭の持ち主の行を残して改造した全文にする');
    if (!text(p?.何を調べて書いたか) || /\r?\n/.test(p.何を調べて書いたか.trim())) ng(errors, where, '何を調べて書いたかが空でない 1 行でない', '何を調べて書いたかを 1 行で書く');
  });

  if (back === false) {
    for (const id of ids) {
      const n = (files.some((f) => f?.ID === id) ? 1 : 0) + (skips.includes(id) ? 1 : 0);
      if (n === 0) ng(errors, `元の md の行(${id})`, 'テストのファイルにも実行しない行にもない', 'その行のテストのファイルを追加するか、実行しない行に入れる');
      else if (n > 1) ng(errors, `元の md の行(${id})`, 'テストのファイルと実行しない行の両方にある', 'どちらか 1 つにする');
    }
    if (parts.length > 0) ng(errors, '部品', '戻ったときが false なのに、部品が 0 件でない', '部品を [] にする(部品は step 3-15 から戻ったときだけ持つ)');
    for (const row of proposals) {
      if (ids.includes(row.ID) && SKIP_REASONS.some((s) => row.根拠.startsWith(s)) && !skips.includes(row.ID)) {
        ng(errors, `突き合わせの提案(${row.ID})`, `表「テストケースの修正の提案」の根拠が「${SKIP_REASONS.find((s) => row.根拠.startsWith(s))}」で始まる行を持つのに、実行しない行にない`, 'その ID を実行しない行に入れ、テストのファイルを案から外す');
      }
    }
  }

  unknown.forEach((u, k) => errors.push(`決まらない: ${u?.ID ?? `[${k}]`}(${u?.理由 ?? '理由なし'})(直し方: その行のテストケースを designing-black-box-test-cases で直してから、もう一度依頼する)`));
}

export function main(argv) {
  const [dir, json] = argv;
  if (argv.length !== 2 || !text(dir) || !text(json)) stop(2, 'テストのファイルの案を確かめるスクリプトの呼び出しが誤っている(引数が "<e2e のフォルダ>" と "<案の JSON>" の 2 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/check-test-file-plan.mjs" "<e2e のフォルダ>" "<案の JSON>" の形で、作業フォルダで、もう一度実行する。');
  let r;
  try { r = JSON.parse(fs.readFileSync(json, 'utf8')); } catch (e) { stop(2, `${json} を JSON として読めない(${e.code ?? e.message})。`, 'step 3-1 で、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章の形の JSON を書き直してから、もう一度実行する。'); }
  if (!r || typeof r !== 'object' || Array.isArray(r)) stop(2, `${json} が JSON のオブジェクトでない。`, 'step 3-1 で、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章の形の JSON を書き直してから、もう一度実行する。');
  const errors = [];
  if (!stageOk(r.工程)) {
    // 工程がないと元の md を探せないので、ほかの欄を確かめずに外れとする。
    ng(errors, '工程', '欄「工程」が、区切りの字を持たない文字の値でない', '欄「工程」に、確定した依頼の工程を書く');
  } else {
    const place = e2ePath(dir, 'cases/<工程>/テストケースの場所.txt', { 工程: r.工程 });
    let md;
    try { md = fs.readFileSync(fs.readFileSync(place, 'utf8').split(/\r?\n/)[0].trim(), 'utf8'); } catch (e) { stop(2, `${place} か、それが指す元の md を読めない(${e.code ?? e.message})。`, 'e2e のフォルダと案の JSON の工程を確かめてから、もう一度実行する。'); }
    const ids = mdIds(md)?.filter((x) => x !== '');
    if (!ids) stop(2, '元の md の最初の表に列「ID」がない。', '元の md を確かめてから、もう一度依頼する。');
    let proposals = [];
    if (r.戻ったとき === false) {
      const place2 = e2ePath(dir, 'cases/<工程>/突き合わせ.md', { 工程: r.工程 });
      let t;
      try { t = fs.readFileSync(place2, 'utf8'); } catch (e) { stop(2, `${place2} を読めない(${e.code ?? e.message})。`, 'setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する。'); }
      proposals = proposalRows(t);
      if (!proposals) stop(2, `${place2} に、見出し「テストケースの修正の提案」の下の、列「ID」と「根拠」を持つ表がない。`, 'setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する。');
    }
    checkPlan(r, ids, proposals, errors);
  }
  for (const e of errors) console.error(e);
  if (errors.length > 0) stop(1, `テストのファイルの案が確かめに合わない(${errors.join('、')})。`, NEXT_NG);
  console.log(`合格: テストのファイル ${r.テストのファイル.length} 件、部品 ${r.部品.length} 件、実行しない行 ${r.実行しない行.length} 件、実行しない行の提案 ${r.実行しない行の提案.length} 件(${json})`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
