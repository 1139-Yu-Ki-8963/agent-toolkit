#!/usr/bin/env node
// 目的: AI が決めたテストのファイルの案の JSON を、形、元のテストケースの JSON の ID、テストのファイルのパス、実行しない行、実行しない行の提案、部品、決まらない行で確かめる(step 3-1)
// 引数: "<e2e のフォルダ>" "<案の JSON>"(作業フォルダで実行する。案の JSON の形は、リファレンス references/書くファイルの形.md の「テストのファイルの案の JSON の形」の章が書く)
// 読むもの: 案の JSON、<e2e のフォルダ>/cases/<工程>/テストケースの場所.json が指す元のテストケースの JSON(欄「ID」と欄「前提条件」だけ)、戻ったときが false のときの <e2e のフォルダ>/cases/<工程>/突き合わせ.json(欄「テストケースの修正の提案」の欄「ID」と「根拠」だけ)、このスクリプトの 1 つ上の assets/e2e-layout.json
// 書くもの: なし(外れた箇所ごとに、箇所と直し方の行を標準エラーに出す。合格のときは標準出力に「合格: 」で始まる 1 行を出す。終了コード 1 と 2 のときは、標準エラーに「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 は合格。1 は外れた箇所がある(決まらない行があるときを含む)。2 は呼び出しの誤りか、読むファイルを読めない
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { layout, e2ePath } from './e2e-layout.mjs';
import { writable } from './check-triage-results.mjs';
import { caseIds, undecidedPersonIds, placeFile, matchFile, planFile, MATCH_KEYS, HELD_KEY, heldMap, notRunRow, readJson, NO_ROLE_MAP_REASON } from './test-cases.mjs';

// 表「テストケースの修正の提案」に、この根拠で始まる行を持つ ID は、実行しない行に入る。このスキルが追加する提案の根拠も、この 2 つに限る。
export const SKIP_REASONS = ['テストケースの手順を、この e2e の道具ではそのまま行えない', 'テストケースが画面の URL を決めていない'];
const OWNER_LINE = layout.projectHeader[1];
const NEXT_NG = '標準エラーの行が指す箇所を、テストケースの JSON と突き合わせとテストデータの計画で確かめ、テストのファイルの案を直してから、もう一度実行する。決まらない行は、その行のテストケースを designing-black-box-test-cases で直してから、もう一度依頼する。';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const ng = (errors, where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);
const text = (v) => typeof v === 'string' && v.trim() !== '';
// 工程の名前が区切りの字を持たず . で始まらないことを確かめ、cases/<工程>/ の外のファイルを読まないため。
export const stageOk = (v) => typeof v === 'string' && /^[^/\\.][^/\\]*$/.test(v);

// 案の形と中身を確かめ、外れた箇所の行を errors に追加する。ids は元のテストケースの JSON の ID、proposals は突き合わせの提案の行、
// noPerson は利用者か事前のデータが仮の番号の行の ID(proposals と noPerson は、戻ったときが true のときは使わない)。
export function checkPlan(r, ids, proposals, noPerson, errors, planHeld = new Map()) {
  const stage = r.工程;
  const arr = (name) => {
    if (Array.isArray(r[name])) return r[name];
    ng(errors, name, `欄「${name}」が配列でない`, `欄「${name}」を配列にする(0 件のときは [])`);
    return [];
  };
  const files = arr('テストのファイル'), parts = arr('部品'), skips = arr('実行しない行'), props = arr('実行しない行の提案'), unknown = arr('決まらない');
  // 案の欄「保留にした行」(あってもなくてもよい)。ID と理由の組。
  const heldList = r[HELD_KEY] === undefined ? [] : arr(HELD_KEY);
  const back = r.戻ったとき;
  if (back !== true && back !== false) ng(errors, '戻ったとき', '欄「戻ったとき」が true か false でない', 'step 3-15 から戻って書くときは true、ほかのときは false にする');

  skips.forEach((id, k) => {
    if (!ids.includes(id)) ng(errors, `実行しない行[${k}](${id})`, `ID「${id}」が元のテストケースの JSON の列「ID」にない`, 'ID を、元のテストケースの JSON の列「ID」の値にする');
  });
  heldList.forEach((h, k) => {
    const where = `${HELD_KEY}[${k}](${h?.ID ?? 'ID なし'})`;
    if (!ids.includes(h?.ID)) ng(errors, where, `ID「${h?.ID}」が元のテストケースの JSON の列「ID」にない`, 'ID を、元のテストケースの JSON の列「ID」の値にする');
    else if (!skips.includes(h.ID)) ng(errors, where, `ID「${h.ID}」が実行しない行にない`, 'その ID を実行しない行に入れ、テストのファイルを案から外す');
    if (!text(h?.理由)) ng(errors, where, '理由が空でない文字でない', '理由を書く(当たる利用者のいない呼び名の行は「呼び名の対応が無い」で始める)');
  });
  const seen = new Set();
  files.forEach((f, k) => {
    const where = `テストのファイル[${k}](${f?.ID ?? 'ID なし'})`;
    if (!ids.includes(f?.ID)) ng(errors, where, `ID「${f?.ID}」が元のテストケースの JSON の列「ID」にない`, 'ID を、元のテストケースの JSON の列「ID」の値にする');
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
    if (text(p?.根拠) && !SKIP_REASONS.some((s) => p.根拠.startsWith(s))) ng(errors, where, `根拠が「${SKIP_REASONS.join('」か「')}」で始まらない`, `根拠を「${SKIP_REASONS.join('」か「')}」で始め、そのあとに理由を括弧で添える`);
  });

  parts.forEach((p, k) => {
    const where = `部品[${k}](${p?.パス ?? 'パスなし'})`;
    if (!text(p?.パス) || !writable(p.パス, true, { 工程: stage })) ng(errors, where, `パス「${p?.パス}」が、持ち主がプロジェクトで、このスキルが作るか書き換える置き場にない`, 'パスを、このスキルが改造してよいプロジェクトの部品の、e2e のフォルダからのパスにする');
    // 全文の頭の 5 行を改行の種類によらず取り出し、持ち主の行を探すため
    const head = typeof p?.全文 === 'string' ? p.全文.split(/\r?\n/).slice(0, 5).map((l) => l.trim()) : [];
    if (!head.includes(OWNER_LINE)) ng(errors, where, `全文の頭の 5 行に、持ち主の行「${OWNER_LINE}」がない`, '頭の持ち主の行を残して改造した全文にする');
    // 何を調べて書いたかが、改行を持たない 1 行かを確かめるため
    if (!text(p?.何を調べて書いたか) || /\r?\n/.test(p.何を調べて書いたか.trim())) ng(errors, where, '何を調べて書いたかが空でない 1 行でない', '何を調べて書いたかを 1 行で書く');
  });

  if (back === false) {
    for (const id of ids) {
      const n = (files.some((f) => f?.ID === id) ? 1 : 0) + (skips.includes(id) ? 1 : 0);
      if (n === 0) ng(errors, `元のテストケースの JSON の行(${id})`, 'テストのファイルにも実行しない行にもない', 'その行のテストのファイルを追加するか、実行しない行に入れる');
      else if (n > 1) ng(errors, `元のテストケースの JSON の行(${id})`, 'テストのファイルと実行しない行の両方にある', 'どちらか 1 つにする');
    }
    if (parts.length > 0) ng(errors, '部品', '戻ったときが false なのに、部品が 0 件でない', '部品を [] にする(部品は step 3-15 から戻ったときだけ持つ)');
    // 実行しない行かどうかは、notRunRow の 1 つの関数で決める。計画の今の欄「保留にした行」と、案の欄「保留にした行」と、提案の根拠と、仮の番号の行の 4 つを材料にする。
    const planObj = { [HELD_KEY]: [...planHeld].map(([ID, 理由]) => ({ ID, 理由 })).concat(heldList.filter((h) => text(h?.ID) && text(h?.理由)).map((h) => ({ ID: h.ID, 理由: h.理由 }))) };
    const existing = new Map();
    for (const id of noPerson) existing.set(id, 'person');
    for (const row of proposals) if (ids.includes(row.ID) && SKIP_REASONS.some((s) => row.根拠.startsWith(s)) && !existing.has(row.ID)) existing.set(row.ID, row.根拠);
    for (const id of ids) {
      if (skips.includes(id) || !notRunRow(id, planObj, existing).実行しない) continue;
      if (heldMap(planObj).has(id)) ng(errors, `保留にした行(${id})`, '欄「保留にした行」にあるのに、実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す');
      else if (existing.get(id) === 'person') ng(errors, `元のテストケースの JSON の行(${id})`, '前提条件の「だれ:」の呼び名か「データ:」が仮の番号を持つのに、実行しない行にない', 'その ID を実行しない行に入れ、テストのファイルを案から外す');
      else ng(errors, `突き合わせの提案(${id})`, `表「テストケースの修正の提案」の根拠が「${SKIP_REASONS.find((s) => existing.get(id).startsWith(s))}」で始まる行を持つのに、実行しない行にない`, 'その ID を実行しない行に入れ、テストのファイルを案から外す');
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
    // 工程がないと元のテストケースの JSON を探せないので、ほかの欄を確かめずに外れとする。
    ng(errors, '工程', '欄「工程」が、区切りの字を持たない文字の値でない', '欄「工程」に、確定した依頼の工程を書く');
  } else {
    let ids;
    try { ids = caseIds(dir, r.工程); } catch (e) { stop(2, `${placeFile(dir, r.工程)} か、それが指す元のテストケースの JSON を読めない(${e.message})。`, 'e2e のフォルダと案の JSON の工程を確かめてから、もう一度実行する。'); }
    let proposals = [];
    let noPerson = [];
    let planHeld = new Map();
    if (r.戻ったとき === false) {
      noPerson = undecidedPersonIds(dir, r.工程);
      // テストデータの計画.json の今の欄「保留にした行」(ファイルがないか読めないときは空)。理由が「呼び名の対応が無い」で始まる行は、この実行が決め直すので入れない
      try { planHeld = new Map([...heldMap(readJson(planFile(dir, r.工程)))].filter(([, why]) => !why.startsWith(NO_ROLE_MAP_REASON))); } catch { planHeld = new Map(); }
      const place2 = matchFile(dir, r.工程);
      let j;
      try { j = JSON.parse(fs.readFileSync(place2, 'utf8')); } catch (e) { stop(2, `${place2} を JSON として読めない(${e.code ?? e.message})。`, 'setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する。'); }
      if (!Array.isArray(j?.[MATCH_KEYS.proposals])) stop(2, `${place2} に、欄「${MATCH_KEYS.proposals}」の配列がない。`, 'setting-up-e2e-test-data でテスト準備をしてから、もう一度依頼する。');
      proposals = j[MATCH_KEYS.proposals].map((p) => ({ ID: String(p?.ID ?? ''), 根拠: String(p?.根拠 ?? '') }));
    }
    checkPlan(r, ids, proposals, noPerson, errors, planHeld);
  }
  for (const e of errors) console.error(e);
  if (errors.length > 0) stop(1, `テストのファイルの案が確かめに合わない(${errors.join('、')})。`, NEXT_NG);
  console.log(`合格: テストのファイル ${r.テストのファイル.length} 件、部品 ${r.部品.length} 件、実行しない行 ${r.実行しない行.length} 件、実行しない行の提案 ${r.実行しない行の提案.length} 件(${json})`);
  return 0;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
