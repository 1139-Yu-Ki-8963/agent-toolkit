#!/usr/bin/env node
// 目的: 直す指摘の選択.json(承認の記録。追記だけで残す)を読み書きする部品。形は共通の確かめ(check-shape.mjs)で確かめ、承認の fix と skip の 1 件は、番号に加えて、一覧の指摘の指紋と規則の番号を持ち、指紋と規則で一覧の指摘を指す。番号と指紋と規則が一覧にあることは、つながりの一覧(references/直す指摘の選択.つながり.json)で check-links.mjs に確かめさせ、3 つが同じ 1 件を指すことは identityProblems で確かめる(linkProblems)。同じ指紋と規則の指摘が一覧に 2 件以上あるときは、番号がその中の 1 件を指すときだけ、その指摘とする。一覧の版(一覧のバイトの sha256 の 16 進 64 桁)が今の一覧と合い、欄「選んだもの」を持つ承認のうち、最後の 1 件だけを使う。記録は、スクリプトだけが書く。欄「選んだもの」がない承認(前の HTML が保存した形)と、指紋と規則を持たない件がある承認(前の形)は、消さずに残し、使わない。使える承認がないときの理由は、unusedReason が 1 行で返す。make-fix-request.mjs と compare-findings.mjs が読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: 直す指摘の選択.json、checkApproval が受け取る一覧の JSON、references/直す指摘の選択.schema.json、linkProblems が受け取る名前の references/ のつながりの一覧(直す指摘の選択.つながり.json、直した行.つながり.json)
// 書くもの: appendApprovals が書く直す指摘の選択.json、linkProblems の一時フォルダ(確かめる JSON と 指摘の識別.json を置き、終わる前に消す)
// 終了コード: なし(読めないときは Error を投げる)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as checkShape } from './check-shape.mjs';
import { run as checkLinks } from './check-links.mjs';
import { identitiesOf, identityProblems } from './list-sarif.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SELECTION = '直す指摘の選択.json';
export const SHAPE_FILE = path.join(HERE, '..', 'references', '直す指摘の選択.schema.json');

// 形に合うファイルを読む。外れたときは、外れの行を持つ Error を投げる
function readChecked(file) {
  const r = checkShape(SHAPE_FILE, file);
  if (r.code !== 0) {
    const e = new Error(`${file} が直す指摘の選択の形に合わない(${r.lines.join(' / ')})`);
    e.lines = r.lines;
    throw e;
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// 記録を読む。ファイルがないときは、承認 0 件とする
export function readSelection(file) {
  return fs.existsSync(file) ? readChecked(file) : { 承認: [] };
}

const sameList = (a, version, name) => a.一覧の版 === version && a.一覧 === name;
// 承認のすべての件が、一覧の指摘を指す指紋と規則を持つか。持たない件がある承認は、前の形とする
const hasIdentity = (a) => [...a.fix, ...a.skip].every((x) => x.fingerprint !== undefined && x.ruleId !== undefined);

// data の配列 arrays の件が、一覧の指摘を指すかを確かめ、外れの行の配列を返す。check-links.mjs は、先の欄の名前が指摘ごとに違う指紋を 1 つの場所として読めないので、番号と指紋と規則を写した 指摘の識別.json を先のファイルにする。確かめを実行できないときは Error を投げる
export function linkProblems(listName, data, arrays, identities) {
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'check-identity-'));
  try {
    fs.writeFileSync(path.join(tmp, '指摘の識別.json'), JSON.stringify({ 指摘: identities }));
    const file = path.join(tmp, '確かめる.json');
    fs.writeFileSync(file, JSON.stringify(data));
    const r = checkLinks(path.join(HERE, '..', 'references', listName), file, tmp);
    if (r.code === 2) throw new Error(`つながりの確かめを実行できない(${r.lines.join(' / ')})`);
    return [...r.lines, ...arrays.flatMap((k) => identityProblems(data[k], identities, `/${k}`))];
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// スクリプトが書き(欄「選んだもの」を持ち)、すべての件が指紋と規則を持ち、一覧の版と一覧の名前が今の一覧と合う承認のうち、最後の 1 件を返す。ないときは null
export function pickApproval(sel, version, name) {
  return sel.承認.filter((a) => a.選んだもの !== undefined && hasIdentity(a) && sameList(a, version, name)).at(-1) ?? null;
}

// 承認があるのに使える承認がないときの、使わない理由の 1 行を返す。承認が 0 件のときは null
export function unusedReason(sel, version, name, file) {
  if (sel.承認.length === 0) return null;
  // 今の一覧への承認のうち、最も新しいものの理由を出す
  const last = sel.承認.filter((a) => sameList(a, version, name)).at(-1);
  const why = last && last.選んだもの === undefined ? '前の HTML が保存した形で、欄「選んだもの」がない' : last ? '前の形で、直す指摘と直さない指摘の、指紋と規則の番号を持たない' : `一覧の名前か一覧の版が、今の一覧 ${name}(版 ${version.slice(0, 12)})と合わない`;
  return `前の承認は使わない: ${file} の承認は、${why}。`;
}

// 承認を記録の末尾に追記する。今の一覧で使う承認(最後の 1 件)と同じ中身のときは追記しない。もっと前の承認と同じ中身のときは、選び直した答えを最後の 1 件にするために追記する。追記した件数を返す
export function appendApprovals(file, approvals) {
  const sel = readSelection(file);
  let added = 0;
  for (const a of approvals) {
    if (JSON.stringify(pickApproval(sel, a.一覧の版, a.一覧)) === JSON.stringify(a)) continue;
    sel.承認.push(a);
    added++;
  }
  if (added === 0) return 0;
  fs.writeFileSync(file, `${JSON.stringify(sel, null, 2)}\n`);
  readChecked(file);
  return added;
}

// 承認 1 件の fix と skip の件が、一覧の同じ 1 件を指すかを確かめ、外れの行の配列を返す
export const approvalLinks = (approval, sarif) => linkProblems('直す指摘の選択.つながり.json', { fix: approval.fix, skip: approval.skip }, ['fix', 'skip'], identitiesOf(sarif));

// 承認 1 件を確かめる。fix と skip の件が、一覧(listFile)の指摘を指す。案の番号が案の数の中にある。手で直す指摘が fix になく、値が要る指摘だけが value を持つ
export function checkApproval(approval, listFile) {
  const sarif = JSON.parse(fs.readFileSync(listFile, 'utf8'));
  const lines = approvalLinks(approval, sarif);
  const byNumber = new Map(sarif.runs[0].results.map((x) => [x.properties.number, x]));
  approval.fix.forEach((f, i) => {
    const res = byNumber.get(f.number);
    if (!res) return;
    const need = res.properties['値が要る'];
    if (need === '手') lines.push(`/fix/${i}: 指摘 ${f.number} は、値の決まらない箇所を手で直す指摘なので、直す指摘にできない。直し方: fix から除く`);
    else if (need === '値' && f.value === undefined) lines.push(`/fix/${i}/value: 指摘 ${f.number} は値が要るのに value がない。直し方: 値を指定する`);
    else if (!need && f.value !== undefined) lines.push(`/fix/${i}/value: 指摘 ${f.number} は値が要らないのに value がある。直し方: value を除く`);
    if (f.plan === undefined) return;
    const options = Array.isArray(res.properties.fix_after) ? res.properties.fix_after.length : 0;
    if (f.plan > options) lines.push(`/fix/${i}/plan: 案の番号 ${f.plan} が、指摘 ${f.number} の案の数 ${options} を超える。直し方: 案の番号を直す`);
  });
  return { code: lines.length ? 1 : 0, lines };
}
