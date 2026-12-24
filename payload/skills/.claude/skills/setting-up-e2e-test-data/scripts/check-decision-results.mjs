#!/usr/bin/env node
// 目的: SKILL.md の決める手順(調べた結果、要る利用者とデータの決定、起動済みの環境の使い方の答え、追加する利用者とデータの決定、テストデータの計画、準備のファイルの決定、準備の確かめの結果の決定、突き合わせの下書き、落ちた試しの点検の決定、突き合わせの決定)が書いた結果の JSON を、形、選択肢、根拠の行の引用、件数、結果の間の食い違いで確かめる
// 引数: <survey か needs か running か add か plan か prep か status か draft か inspect か matching> "<アプリのリポジトリのパス>" "<結果の JSON>" ["<元のテストケースの JSON>"](running は 4 つ目に、元の JSON の代わりに準備情報の下書き <一時フォルダのパス>/準備情報.json を渡す。needs と plan と draft と inspect と matching は元の JSON が要る。add と status は、テストケースの JSON を扱う呼び出し(setting-up-e2e-test-data)だけが元の JSON を渡す)
// 読むもの: 結果の JSON、結果の根拠が指すファイル、running は準備情報の下書き(起動済みの環境の URL)、<アプリのリポジトリのパス>/e2e の下のファイル(prep は、結果の欄「中身」にないファイルだけ。status は work/results/setup/report.json と work/results/prep/report.json と lib/users.mjs。inspect は info/準備情報.json。add は secrets/users.env と secrets/generated.env を check-users-env.mjs の関数 inspectSecrets で読み、値を出さない)、元のテストケースの JSON
// 書くもの: なし(外れた箇所を、直す箇所と直し方を添えて標準エラーに出し、外れたときは「理由: 」と「ユーザーが次にすること: 」で始まる 2 行も標準エラーに出す。running は、答えが「聞けない」のときにも、この 2 行を出す)
// 終了コード: 0 は合格。1 は外れた箇所があるか、結果が「決まらない」を持つか、running の答えが「聞けない」。2 は呼び出しの誤りか、読むファイルがない
// 結果の形は、このファイルの定数 SHAPES が決め、同じ形をリファレンス references/決めた結果の JSON の形.md が書く(テストが 2 つの選択肢の一致を確かめる)。形は、閉じた選択肢の欄、根拠(file、line、quote)の欄、文の欄のどれかだけを持つ。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectSecrets } from './check-users-env.mjs';
import { readJsonFile, casesTable, rowHaystack, validateCases } from './test-cases-json.mjs';

// 決める step が、値を決められないときに書く語。結果がこの語を 1 つでも持つと、確かめる step が中止する
export const UNDECIDED = '決まらない';
// 10 の結果の形を 1 か所で決め、SKILL.md の step と、このスクリプトのテストが同じ形を使うため。閉じた選択肢は、決められないときの語を持つ
export const SHAPES = {
  // 調べた結果は、閉じた選択肢の欄を持たない(工程と 2 つのパスと標準の文書の一覧と読まなかった範囲を、リポジトリのファイルで確かめる)
  survey: {},
  needs: { 所属なしの値: 'なし', 決めていない行の根拠の頭: 'テストケースが役割か所属を決めていない。' },
  add: {
    種類: ['データ', '既にある利用者', '追加した利用者'],
    手段: ['アプリの管理の画面', '初期データの仕組み', 'データベース', '追加できない', UNDECIDED],
    名前の形: '^E2E_[A-Z0-9_]+$',
  },
  running: { 答え: ['使う', '使わない', '聞く', '聞けない', UNDECIDED], 引用の要る答え: ['使う', '使わない'] },
  plan: { 作るデータなしの値: 'なし' },
  prep: {},
  status: {
    合格: ['はい', 'いいえ', UNDECIDED],
    確認の状態: ['できている', 'まだ', UNDECIDED],
    確認の行: ['アプリが応答する', 'ログインできる', 'DB の操作ができる'],
    委任: ['要る', '要らない', UNDECIDED],
    DBの群: '[準備] テスト用の DB の操作',
    データのテスト: ['手順の最初の画面に対象のデータが出る', '読む手段で対象のデータを読める'],
  },
  draft: { 種類: ['一致', '値を決めていない', 'できない', '不一致', UNDECIDED] },
  inspect: {
    答え: ['はい', 'いいえ', UNDECIDED],
    点: ['1 点目', '2 点目', '3 点目', '4 点目'],
    種類: ['なし', '不一致', 'できない', UNDECIDED],
    直しの種類: ['環境の不足', '試しの直し', '準備のファイルの直し', '提案'],
    役割の提案の根拠の頭: 'テストケースが役割か所属を決めていない。',
  },
  matching: {
    種類: ['一致', '値を決めていない', 'できない', '不一致'],
    扱い: '期待結果のまま書く',
    不具合の候補: ['はい', 'いいえ', UNDECIDED],
    つながり: ['合う', '合わない', 'なし', UNDECIDED],
  },
};
// ログインの setup と準備の確かめの report.json の、e2e/ からのパス。status が、決めた合否をこの 2 つの report.json と比べる
export const REPORTS = { setup: 'work/results/setup/report.json', prep: 'work/results/prep/report.json' };
// アプリの標準の文書の名前。リポジトリの直下にあるものは、すべて読む決まりなので、結果と一致するかを見る
export const STANDARD_DOCS = ['CLAUDE.md', 'AGENTS.md', 'README.md'];
const PASSWORD_MARK = '<パスワードの字>';

// 外れたときに標準エラーに出す中止の 2 行の中身(種類ごとの、確かめた結果の名前と、ユーザーが確かめるもの)。running は、答えの扱いが違うので別に出す
const ABORTS = {
  survey: ['調べた結果', 'テストケースの JSON か、アプリの標準の文書の置き場'],
  needs: ['要る利用者とデータの決定', '元のテストケースの JSON の行の前提条件'],
  add: ['追加する利用者とデータの決定', 'secrets/users.env の利用者か、元のテストケースの JSON の前提条件か、アプリの seed のファイル'],
  plan: ['テストデータの計画の結果', '元のテストケースの JSON の行か、アプリのコード'],
  prep: ['準備のファイルの決定', '準備のファイル'],
  status: ['準備の確かめの結果の決定', 'work/results/setup/ と work/results/prep/ の report.json と trace.md'],
  draft: ['突き合わせの下書き', '元のテストケースの JSON の行か、アプリのコード'],
  inspect: ['いま処理している落ちた試しの点検の決定', 'trace.md と試しのテストのファイルと、元のテストケースの JSON の行'],
  matching: ['突き合わせの決定', '元のテストケースの JSON の行か、テストベースの箇所'],
};
// 呼び出しの誤りも、中止の表示に写せるように「理由: 」「ユーザーが次にすること: 」の 2 行で出す
const usage = (m, fix) => { console.error(`理由: 呼び出しの誤り: ${m}。`); console.error(`ユーザーが次にすること: ${fix}。`); process.exit(2); };
const exists = (p) => fs.existsSync(p);

// 元のテストケースの JSON の ID を上から集める。字を探す対象の text は、行ごとの前提条件の 1 文と、JSON の欄の字をつないだ字にする
export function caseIds(obj) {
  return casesTable(obj).rows.map((r) => r[0]);
}
export function caseText(obj) {
  return casesTable(obj).rows.map((r) => rowHaystack(r)).join('\n');
}

// 外れた箇所の 1 行を追加する。where は直す箇所(結果の JSON の欄か行)、what は外れた中身、fix は直し方
const ng = (errors, where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);

// 根拠 { file, line, quote } の行が、quote の文字を持つかを確かめる。伏せた字を含む引用は、伏せた字で分けた部分がすべて行にあればよい
function checkEvidence(ev, baseDir, where, errors) {
  if (!ev || typeof ev !== 'object' || !ev.file || !Number.isInteger(ev.line) || !ev.quote) {
    ng(errors, where, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(整数)と、その行にある字 quote の 3 つにする');
    return;
  }
  const full = path.resolve(baseDir, ev.file);
  if (!exists(full)) { ng(errors, where, `根拠のファイル ${ev.file} がない`, `file を、${baseDir} からのパスで、あるファイルにする`); return; }
  // 改行を LF と CRLF の両方で区切り、根拠の行の番号が指す 1 行を取り出すため
  const text = fs.readFileSync(full, 'utf8').split(/\r?\n/)[ev.line - 1];
  if (text === undefined) { ng(errors, where, `${ev.file} に ${ev.line} 行目がない`, `line を、${ev.file} の行の数以下にする`); return; }
  const parts = ev.quote.split(PASSWORD_MARK).filter((s) => s !== '');
  if (!parts.every((s) => text.includes(s))) ng(errors, where, `${ev.file} の ${ev.line} 行目が、引用「${ev.quote}」を持たない`, `quote を、${ev.file} の ${ev.line} 行目にある字にするか、line を、引用がある行にする`);
}

const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// 起動済みの環境の使い方の答えを、閉じた選択肢と、「使う」「使わない」の引用で確かめる
function checkRunning(r, errors) {
  const S = SHAPES.running;
  const choices = S.答え.filter((k) => k !== UNDECIDED);
  for (const k of Object.keys(r)) if (!['答え', '引用'].includes(k)) ng(errors, k, `決まっていない欄 ${k} がある`, `欄 ${k} を消し、欄「答え」と欄「引用」だけにする`);
  if (!S.答え.includes(r.答え)) { ng(errors, '答え', `答えが ${choices.join('、')} のどれでもない`, `答えを、${choices.join('、')} のどれか 1 つにする`); return; }
  const needQuote = S.引用の要る答え.includes(r.答え);
  if (needQuote && !(typeof r.引用 === 'string' && r.引用.trim().length >= 2)) ng(errors, '引用', `答えが「${r.答え}」なのに、引用がない`, '引用に、依頼の文か会話の、その答えを書いた文の字そのまま(2 字以上)を書く');
  if (!needQuote && r.引用 !== undefined) ng(errors, '引用', `答えが「${r.答え}」なのに、引用がある`, '引用を消す(引用は、答えが「使う」か「使わない」のときだけ書く)');
}

function checkSurvey(r, repo, errors) {
  if (typeof r.工程 !== 'string' || r.工程 === '') ng(errors, '工程', '工程が空', '工程を、元の JSON の工程にする');
  if (!path.isAbsolute(String(r['元の JSON の絶対パス'])) || !exists(r['元の JSON の絶対パス'])) ng(errors, '元の JSON の絶対パス', '元の JSON の絶対パスが、絶対パスでないか、ファイルがない', '元の JSON の絶対パスを、依頼のテストケースの JSON の、あるファイルの絶対パスにする');
  const place = path.join(repo, 'e2e', 'cases', String(r.工程), 'テストケースの場所.json');
  if (r.場所のファイルのパス !== place) ng(errors, '場所のファイルのパス', `場所のファイルのパスが ${place} でない`, `場所のファイルのパスを ${place} にする`);
  if (!Array.isArray(r.標準の文書)) { ng(errors, '標準の文書', '標準の文書が配列でない', '標準の文書を、読んだファイルの名前の配列にする'); return; }
  for (const d of r.標準の文書) if (!STANDARD_DOCS.includes(d)) ng(errors, '標準の文書', `標準の文書 ${d} が ${STANDARD_DOCS.join('、')} のどれでもない`, `${d} を消し、${STANDARD_DOCS.join('、')} のうち、リポジトリの直下にあるファイルだけを並べる`);
  const present = STANDARD_DOCS.filter((d) => exists(path.join(repo, d)));
  // 結果と実際の標準の文書の名前を、並びの違いを除いて比べるために並べ替える
  if (!sameList([...r.標準の文書].sort(), [...present].sort())) ng(errors, '標準の文書', `標準の文書が、リポジトリの直下にあるファイル(${present.join('、') || 'なし'})と同じでない`, `標準の文書を、${present.join('、') || '空の配列'} にする`);
  if (!Array.isArray(r.読まなかった範囲)) ng(errors, '読まなかった範囲', '読まなかった範囲が配列でない', '読まなかった範囲を、配列(なければ空の配列)にする');
}

// 字が元の JSON にあるかを見る。伏せた字を含む字は、伏せた字で分けた部分がすべて元の JSON の字にあればよい
const inCases = (casesText, t) => typeof t === 'string' && t !== '' && t.split(PASSWORD_MARK).filter((x) => x !== '').every((x) => casesText.includes(x));
const idList = (errors, where, v, ids) => {
  if (!Array.isArray(v) || v.length === 0) { ng(errors, where, '欄「ID」が空の配列か配列でない', '欄「ID」を、その組を使う行の ID の配列にする'); return; }
  for (const x of v) if (!ids.includes(x)) ng(errors, where, `ID ${x} が元の JSON の ID にない`, `ID を、元の JSON の ID(${ids.join('、')})のどれかにする`);
};

function checkNeeds(r, ids, casesText, errors) {
  for (const k of ['利用者', 'データ', '役割か所属を決めていない行']) if (!Array.isArray(r[k])) ng(errors, k, `欄「${k}」が配列でない`, `欄「${k}」を、配列(なければ空の配列)にする`);
  if (errors.length > 0) return;
  r.利用者.forEach((u, i) => {
    const where = `利用者[${i}]`;
    if (!inCases(casesText, u.呼び名)) ng(errors, where, `呼び名「${u.呼び名}」が元の JSON にない`, '呼び名を、元の JSON の前提条件の「だれ:」の呼び名の字のままにする');
    if (typeof u.役割 !== 'string' || u.役割 === '' || !String(u.呼び名).includes(u.役割)) ng(errors, where, `役割「${u.役割}」が呼び名の中の語でない`, '役割を、呼び名の中の語にする(「A か B」の呼び名は、つないだ語の 1 つずつ)');
    if (u.所属 !== SHAPES.needs.所属なしの値 && (typeof u.所属 !== 'string' || u.所属 === '' || !String(u.呼び名).includes(u.所属))) ng(errors, where, `所属「${u.所属}」が呼び名の中の語でも「なし」でもない`, '所属を、呼び名の中の語か「なし」にする');
    idList(errors, where, u.ID, ids);
    if (typeof u.作らない !== 'boolean') ng(errors, where, '欄「作らない」が真偽でない', '欄「作らない」を true か false にする');
    // 呼び名の中の「仮-数字」の有無を見分け、欄「作らない」の真偽と合うかを比べるため
    else if (/仮-[0-9]+/.test(String(u.呼び名)) !== u.作らない) ng(errors, where, '仮-番号を持つ呼び名だけが「作らない」が true でない', '仮-番号を持つ呼び名は true、ほかは false にする');
  });
  r.データ.forEach((d, i) => {
    const where = `データ[${i}]`;
    if (!inCases(casesText, d.文)) ng(errors, where, `文「${d.文}」が元の JSON にない`, '文を、元の JSON の前提条件の「データ:」の文の字のままにする');
    idList(errors, where, d.ID, ids);
    if (typeof d.作らない !== 'boolean') ng(errors, where, '欄「作らない」が真偽でない', '欄「作らない」を true か false にする');
    // 文の中の「仮-数字」の有無を見分け、欄「作らない」の真偽と合うかを比べるため
    else if (/仮-[0-9]+/.test(String(d.文)) !== d.作らない) ng(errors, where, '仮-番号を持つ文だけが「作らない」が true でない', '仮-番号を持つ文は true、ほかは false にする');
  });
  r.役割か所属を決めていない行.forEach((x, i) => {
    const where = `役割か所属を決めていない行[${i}]`;
    if (!ids.includes(x.ID)) ng(errors, where, `ID ${x.ID} が元の JSON の ID にない`, '元の JSON の行の ID にする');
    if (!inCases(casesText, x.元の文)) ng(errors, where, '元の文が、元の JSON のその行の欄「実施する利用者」の「役割」の字でない', '元の文を、元の JSON のその行の「役割」の字のままにする');
    if (typeof x.直す案 !== 'string' || x.直す案 === '') ng(errors, where, '直す案が空', '直す案を書く');
    if (!String(x.根拠).startsWith(SHAPES.needs.決めていない行の根拠の頭)) ng(errors, where, `根拠が「${SHAPES.needs.決めていない行の根拠の頭}」で始まらない`, `根拠を「${SHAPES.needs.決めていない行の根拠の頭}」で始める`);
  });
}

// 追加する利用者とデータの決定を、secrets の 2 つのファイルの利用者と、元の JSON の呼び名と、根拠の引用で確かめる。ids は元の JSON を渡したときだけ元の JSON の ID、渡さないときは null
function checkAdd(r, repo, ids, casesText, casesPath, errors) {
  const S = SHAPES.add;
  for (const k of ['追加する利用者', '追加しない役割', '追加するもの']) if (!Array.isArray(r[k])) ng(errors, k, `欄「${k}」が配列でない`, `欄「${k}」を、配列(なければ空の配列)にする`);
  if (errors.length > 0) return;
  // 利用者の名前と呼び名は、secrets の 2 つのファイルを読んで決めるので、結果の JSON の写しでなく、ファイルから確かめる
  const found = inspectSecrets(path.join(repo, 'e2e'), ids === null ? undefined : casesPath);
  const known = new Set([...found.users, ...found.generated]);
  const missing = found.missingRoles ?? [];
  const undecided = found.undecidedRoles ?? [];
  if (ids === null && r.追加する利用者.length > 0) ng(errors, '追加する利用者', '元の JSON を渡していないのに、追加する利用者がある', '追加する利用者を空の配列にする');
  const seen = new Set();
  r.追加する利用者.forEach((u, i) => {
    const where = `追加する利用者[${i}]`;
    // 追加する利用者の名前が、定義の「名前の形」の字の並びに合うかを見分けるため
    if (typeof u.名前 !== 'string' || !new RegExp(S.名前の形).test(u.名前)) ng(errors, where, `名前「${u.名前}」が E2E_ で始まる英大文字と数字と _ の字でない`, '名前を、E2E_<役割を表す短い英語の大文字> にする');
    else {
      if (seen.has(u.名前)) ng(errors, where, `名前 ${u.名前} が、ほかの追加する利用者と同じ`, '名前を、互いに違う字にする');
      if (known.has(u.名前)) ng(errors, where, `名前 ${u.名前} が、secrets/users.env か secrets/generated.env の利用者と同じ`, '名前を、secrets の 2 つのファイルにない字にする');
      seen.add(u.名前);
    }
    if (typeof u.呼び名 !== 'string' || u.呼び名 === '') ng(errors, where, '呼び名が空', '呼び名を、テストケースの JSON の呼び名にする');
    else if (ids !== null && !missing.includes(u.呼び名)) ng(errors, where, `呼び名「${u.呼び名}」が、secrets のファイルに利用者のいない役割(${missing.join('、') || 'なし'})にない`, '呼び名を、利用者のいない役割にするか、この行を消す');
    if (undecided.includes(u.呼び名)) ng(errors, where, `呼び名「${u.呼び名}」は、テストケースが利用者を決めていない(仮-番号を持つ)呼び名`, 'この行を消す');
  });
  r.追加しない役割.forEach((x, i) => {
    const where = `追加しない役割[${i}]`;
    if (!text(x.呼び名)) ng(errors, where, '呼び名が空', '呼び名を、追加しない役割の呼び名にする');
    if (!text(x.理由)) ng(errors, where, '理由が空か「なし」', '理由に、追加しない理由(アカウント.addMethod が「追加できない: 」で始まるか、テストケースがパスワードを字のまま書く呼び名)を書く');
  });
  const covered = new Set([...r.追加する利用者.map((u) => u.呼び名), ...r.追加しない役割.map((x) => x.呼び名)]);
  if (ids !== null) for (const role of missing) if (!covered.has(role)) ng(errors, '追加する利用者', `利用者のいない役割「${role}」が、追加する利用者にも追加しない役割にもない`, `「${role}」を、名前との組で追加する利用者に入れるか、理由を添えて追加しない役割に入れる`);
  const kinds = S.種類;
  const ways = S.手段.filter((k) => k !== UNDECIDED);
  r.追加するもの.forEach((x, i) => {
    const where = `追加するもの[${i}]`;
    if (!kinds.includes(x.種類)) { ng(errors, where, `種類が ${kinds.join('か')} でない`, `種類を ${kinds.join('か')} にする`); return; }
    if (!S.手段.includes(x.手段)) { ng(errors, where, `手段が ${ways.join('、')} のどれでもない`, `手段を ${ways.join('、')} のどれかにする`); return; }
    if (x.種類 === 'データ') {
      if (ids === null) ng(errors, where, '元の JSON を渡していないのに、要るデータの件がある', 'この行を消す(元の JSON を渡さない呼び出しは、テストケースの要るデータを持たない)');
      else {
        if (!inCases(casesText, x.中身)) ng(errors, where, `中身「${x.中身}」が元の JSON にない`, '中身を、元の JSON の前提条件の「データ:」の文の字のままにする');
        idList(errors, where, x.ID, ids);
      }
    } else {
      // 利用者の件の ID は、準備の確かめの違反と環境の不足を見る step か、落ちた試しの点検の結果を見る step から戻ったときの環境の不足の行の ID か、空の配列
      if (!Array.isArray(x.ID) || (ids !== null && x.ID.some((v) => !ids.includes(v))) || (ids === null && x.ID.length > 0)) ng(errors, where, '欄「ID」が、元の JSON の ID の配列か空の配列でない', '欄「ID」を、その利用者を使う行の ID の配列か空の配列にする');
      if (x.種類 === '既にある利用者') {
        if (!found.users.includes(x.中身)) ng(errors, where, `既にある利用者 ${x.中身} が、secrets/users.env の利用者にない`, '中身を、secrets/users.env の利用者の <名前> にする');
        if (x.手段 !== '初期データの仕組み' && x.手段 !== '追加できない') ng(errors, where, `既にある利用者を、パスワードを書く手段「${x.手段}」で追加する`, '手段を「初期データの仕組み」(seed のファイルをそのまま流す)か「追加できない」にする');
      } else if (!found.generated.includes(x.中身)) ng(errors, where, `追加した利用者 ${x.中身} が、secrets/generated.env の利用者にない`, '中身を、secrets/generated.env の利用者の <名前> にする');
    }
    if (x.手段 === '追加できない') { if (!text(x.理由)) ng(errors, where, '手段が「追加できない」なのに、理由が空か「なし」', '理由に、3 つの手段のどれでも追加できない理由を書く'); return; }
    if (!text(x.コマンド)) ng(errors, where, 'コマンドが空か「なし」', 'コマンドに、追加する手段で実行するコマンドを書く');
    checkEvidence(x.根拠, repo, `${where} の根拠`, errors);
  });
}

function checkPlan(r, repo, ids, errors) {
  if (!Array.isArray(r.行)) { ng(errors, '行', '行が配列でない', '行を、元の JSON の行の順に 1 件ずつ並べた配列にする'); return; }
  if (!sameList(r.行.map((x) => x.ID), ids)) ng(errors, '行の ID', '行の ID が、元の JSON の ID と、件数か並びで違う', `行を、元の JSON の ID(${ids.join('、')})の順に 1 件ずつ並べる`);
  for (const x of r.行) {
    const where = `行 ${x.ID}`;
    for (const k of ['作るデータ', '作るとき', '消すとき', '消し方', '読むデータ', 'fixture']) if (typeof x[k] !== 'string' || x[k] === '') ng(errors, where, `列「${k}」が空`, `列「${k}」に、値か「なし」を書く`);
    if (x.作るデータ === SHAPES.plan.作るデータなしの値) {
      for (const k of ['作るとき', '消すとき', '消し方', 'fixture']) if (x[k] !== 'なし') ng(errors, where, `作るデータが「なし」なのに、列「${k}」が「なし」でない`, `列「${k}」を「なし」の 2 字だけにするか、作るデータを書く`);
    } else checkEvidence(x.根拠, repo, `${where} の根拠`, errors);
  }
  // 欄「保留にした行」は、あってもなくてもよい。あるときは、ID と理由の組で、ID は元の JSON の行の ID
  if (r.保留にした行 !== undefined) {
    if (!Array.isArray(r.保留にした行)) { ng(errors, '保留にした行', '保留にした行が配列でない', '保留にした行を、ID と理由の組の配列にするか、欄を消す'); return; }
    const seen = new Set();
    r.保留にした行.forEach((x, i) => {
      const where = `保留にした行[${i}]`;
      if (!ids.includes(x?.ID)) ng(errors, where, `ID「${x?.ID}」が元の JSON の ID にない`, 'ID を、元の JSON の行の ID にする');
      else if (seen.has(x.ID)) ng(errors, where, `ID ${x.ID} が重複している`, '同じ ID の組を 1 つにする');
      seen.add(x?.ID);
      if (!text(x?.理由)) ng(errors, where, '理由が空か「なし」', '理由に、その行を保留にした理由(追加できない利用者かデータ、直しても通らない準備の確かめ、呼び名の対応が無い)を書く');
    });
  }
}

// 準備のファイルは、決めたあとに書くので、決めた中身(欄「中身」)があるファイルはその中身を、ないファイルは e2e/ の今の中身を読む
function checkPrep(r, repo, errors) {
  const e2e = path.join(repo, 'e2e');
  const decided = r.中身 && typeof r.中身 === 'object' && !Array.isArray(r.中身) ? r.中身 : null;
  if (!decided) ng(errors, '中身', '中身が、パスごとの全文のオブジェクトでない', '中身を、決めたファイルの e2e/ からのパスごとに、書く全文を値にしたオブジェクトにする');
  const textOf = (rel) => (decided && typeof decided[rel] === 'string' ? decided[rel] : exists(path.join(e2e, rel)) ? fs.readFileSync(path.join(e2e, rel), 'utf8') : undefined);
  if (!Array.isArray(r.決めたファイル) || r.決めたファイル.length === 0) ng(errors, '決めたファイル', '決めたファイルが空', '決めたファイルを、e2e/ からのパスの配列にする');
  else for (const f of r.決めたファイル) if (textOf(f) === undefined) ng(errors, '決めたファイル', `決めたファイル ${f} の中身が、欄「中身」にも e2e/ にもない`, `${f} の決めた全文を欄「中身」に入れる`);
  if (typeof r.addedInTest !== 'boolean') ng(errors, 'addedInTest', 'addedInTest が真偽でない', 'addedInTest を、lib/users.mjs の ADDED_IN_TEST と同じ true か false にする');
  const loc = r.locale;
  if (!loc || !loc.value) ng(errors, 'locale', 'locale の値がない', 'locale の value に、e2e.config.ts の web の locale の値を書く');
  else {
    const text = textOf(String(loc.file));
    // 改行を LF と CRLF の両方で区切り、locale の根拠の行を取り出すため
    const line = text === undefined || !Number.isInteger(loc.line) ? undefined : text.split(/\r?\n/)[loc.line - 1];
    if (!loc.file || !loc.quote || !Number.isInteger(loc.line)) ng(errors, 'locale の根拠', '根拠が { file, line, quote } の形でない', 'locale の file、line(整数)、quote を書く');
    else if (text === undefined) ng(errors, 'locale の根拠', `${loc.file} の中身が、欄「中身」にも e2e/ にもない`, 'file を、決めたファイルのパスにする');
    else if (line === undefined || !loc.quote.split(PASSWORD_MARK).filter((x) => x !== '').every((x) => line.includes(x))) ng(errors, 'locale の根拠', `${loc.file} の ${loc.line} 行目が、引用「${loc.quote}」を持たない`, 'quote を、その行にある字にするか、line を、引用がある行にする');
    if (loc.quote && !loc.quote.includes(loc.value)) ng(errors, 'locale', 'locale の引用が、値を持たない', 'quote を、value を含む行の字にする');
  }
  const users = textOf('lib/users.mjs');
  if (users !== undefined && typeof r.addedInTest === 'boolean') {
    // lib/users.mjs の ADDED_IN_TEST の定義の行から、true か false の値を取り出すため
    const m = users.match(/const ADDED_IN_TEST = (true|false);/);
    if (!m) ng(errors, 'lib/users.mjs', 'lib/users.mjs に「const ADDED_IN_TEST = true か false;」の行がない', 'lib/users.mjs に、その行を書く');
    else if ((m[1] === 'true') !== r.addedInTest) ng(errors, 'addedInTest', `addedInTest が lib/users.mjs の ADDED_IN_TEST(${m[1]})と違う`, `addedInTest を ${m[1]} にするか、lib/users.mjs の ADDED_IN_TEST を直す`);
  }
}

function checkDraft(r, repo, ids, errors) {
  if (!Array.isArray(r.行)) { ng(errors, '行', '行が配列でない', '行を、元の JSON の行の順に 1 件ずつ並べた配列にする'); return; }
  if (!sameList(r.行.map((x) => x.ID), ids)) ng(errors, '行の ID', '行の ID が、元の JSON の ID と、件数か並びで違う', `行を、元の JSON の ID(${ids.join('、')})の順に 1 件ずつ並べる`);
  const kinds = SHAPES.draft.種類.filter((k) => k !== UNDECIDED);
  for (const x of r.行) {
    const where = `行 ${x.ID}`;
    if (!SHAPES.draft.種類.includes(x.種類)) { ng(errors, where, `種類が ${kinds.join('、')} のどれでもない`, `種類を ${kinds.join('、')} のどれかにする`); continue; }
    if (typeof x.試しを書く !== 'boolean') ng(errors, where, '試しを書くが真偽でない', '試しを書くを true か false にする');
    if (x.種類 === '値を決めていない' && x.試しを書く === true) ng(errors, where, '値を決めていない行に試しを書く', '試しを書くを false にする');
    if (x.種類 === '不一致' || x.種類 === 'できない') {
      if (typeof x.アプリの実際 !== 'string' || x.アプリの実際 === '' || x.アプリの実際 === 'なし') ng(errors, where, `種類が ${x.種類} なのに、アプリの実際が空か「なし」`, 'アプリの実際に、アプリが実際にする振る舞いを書く');
      checkEvidence(x.根拠, repo, `${where} の根拠`, errors);
    }
  }
}

// report.json の選んだテストを読む(check-e2e-setup.mjs の results と同じ形: run.results の selected のもの)。ないか読めないときは空の配列
function reportTests(file) {
  try { return (JSON.parse(fs.readFileSync(file, 'utf8')).run?.results ?? []).filter((x) => x.selected && Array.isArray(x.titlePath)); } catch { return []; }
}
const lastTitle = (x) => x.titlePath[x.titlePath.length - 1];
const allPassed = (xs) => xs.length > 0 && xs.every((x) => x.status === 'passed');
const isEvidence = (v) => v && typeof v === 'object' && !Array.isArray(v);
const text = (v) => typeof v === 'string' && v !== '' && v !== 'なし';

// 準備の確かめの結果の決定を、2 つの report.json と、結果の欄の間の食い違いで確かめる。ids は元の JSON を渡したときだけ元の JSON の ID、渡さないときは null
function checkStatus(r, repo, ids, errors) {
  const S = SHAPES.status;
  for (const k of ['利用者', '要るデータの行', '環境の不足', '準備の確かめの違反']) if (!Array.isArray(r[k])) ng(errors, k, `欄「${k}」が配列でない`, `欄「${k}」を、配列(なければ空の配列)にする`);
  if (errors.length > 0) return;
  const tests = [...reportTests(path.join(repo, 'e2e', REPORTS.setup)), ...reportTests(path.join(repo, 'e2e', REPORTS.prep))];
  // ADDED_IN_TEST が true のアプリは、ログインの setup が users.env の利用者だけでログインするので、generated の利用者(E2E_ で始まる名前)を欄「利用者」に持たない
  let inTest = false;
  // lib/users.mjs が ADDED_IN_TEST を true と定義しているかを見分けるため
  try { inTest = /const ADDED_IN_TEST = true;/.test(fs.readFileSync(path.join(repo, 'e2e', 'lib', 'users.mjs'), 'utf8')); } catch { inTest = false; }
  r.利用者.forEach((u, i) => {
    const where = `利用者[${i}]`;
    // 利用者の名前が、英大文字と数字と _ の字だけでできているかを見分けるため
    if (typeof u.名前 !== 'string' || !/^[A-Z0-9_]+$/.test(u.名前)) { ng(errors, where, `名前「${u.名前}」が英大文字と数字と _ の字でない`, '名前を、利用者の <名前> にする'); return; }
    if (inTest && u.名前.startsWith('E2E_')) ng(errors, where, `lib/users.mjs の ADDED_IN_TEST が true なのに、テストの中で作る利用者 ${u.名前} を持つ`, `${u.名前} を欄「利用者」から消す(ログインの setup は、users.env の利用者だけでログインする)`);
    // 利用者の名前を小文字にして _ を - に置き換え、ログインの setup のテストの題名にするため
    const title = `${u.名前.toLowerCase().replace(/_/g, '-')} でログインする`;
    if (u.テスト !== title) ng(errors, where, `テストが「${title}」でない`, `テストを「${title}」にする`);
    if (!S.合格.includes(u.合格)) { ng(errors, where, '合格が「はい」か「いいえ」でない', '合格を「はい」か「いいえ」にする'); return; }
    const passed = allPassed(tests.filter((x) => lastTitle(x) === title));
    if ((u.合格 === 'はい') !== passed) ng(errors, where, `合格「${u.合格}」が、report.json の「${title}」の結果(${passed ? 'すべて合格' : '合格していないかテストがない'})と違う`, `合格を「${passed ? 'はい' : 'いいえ'}」にする`);
  });
  if (ids === null && r.要るデータの行.length > 0) ng(errors, '要るデータの行', '元の JSON を渡していないのに、要るデータの行がある', '要るデータの行を空の配列にする');
  r.要るデータの行.forEach((d, i) => {
    const where = `要るデータの行[${i}]`;
    if (ids !== null && !ids.includes(d.ID)) ng(errors, where, `ID ${d.ID} が元の JSON の ID にない`, '元の JSON の行の ID にする');
    if (typeof d.群 !== 'string' || !d.群.startsWith('[準備] ') || !d.群.endsWith(`-${d.ID}`)) { ng(errors, where, '群が「[準備] <工程>-<ID>」の形でない', `群を「[準備] <工程>-${d.ID}」にする`); return; }
    if (!S.合格.includes(d.合格)) { ng(errors, where, '合格が「はい」か「いいえ」でない', '合格を「はい」か「いいえ」にする'); return; }
    const mine = tests.filter((x) => x.titlePath[0] === d.群);
    const passed = allPassed(mine) && mine.some((x) => S.データのテスト.includes(lastTitle(x)));
    if ((d.合格 === 'はい') !== passed) ng(errors, where, `合格「${d.合格}」が、report.json の群「${d.群}」の結果と違う`, `合格を「${passed ? 'はい' : 'いいえ'}」にする(「はい」は、群のテストがすべて合格し、${S.データのテスト.join('か')}のテストを持つとき)`);
  });
  const dbTests = tests.filter((x) => x.titlePath[0] === S.DBの群);
  const dbPassed = dbTests.length >= 5 && allPassed(dbTests);
  if (!S.合格.includes(r['DB の操作'])) ng(errors, 'DB の操作', 'DB の操作が「はい」か「いいえ」でない', 'DB の操作を「はい」か「いいえ」にする');
  else if ((r['DB の操作'] === 'はい') !== dbPassed) ng(errors, 'DB の操作', `DB の操作「${r['DB の操作']}」が、report.json の群「${S.DBの群}」の結果と違う`, `DB の操作を「${dbPassed ? 'はい' : 'いいえ'}」にする(「はい」は、群の 5 つ以上のテストがすべて合格したとき)`);
  const c = r.確認の方法;
  if (!c || typeof c !== 'object') ng(errors, '確認の方法', '確認の方法がオブジェクトでない', `確認の方法を、${S.確認の行.join('、')}ごとの状態にする`);
  else {
    for (const k of S.確認の行) if (!S.確認の状態.includes(c[k])) ng(errors, `確認の方法.${k}`, '状態が「できている」か「まだ」でない', '状態を「できている」か「まだ」にする');
    const login = r.利用者.length > 0 && r.利用者.every((u) => u.合格 === 'はい');
    if (S.確認の状態.includes(c.ログインできる) && (c.ログインできる === 'できている') !== login) ng(errors, '確認の方法.ログインできる', 'ログインできるの状態が、欄「利用者」の合格と食い違う', `ログインできるを「${login ? 'できている' : 'まだ'}」にする(「できている」は、利用者が 1 件以上あり、すべての合格が「はい」のとき)`);
    if (S.確認の状態.includes(c['DB の操作ができる']) && (c['DB の操作ができる'] === 'できている') !== (r['DB の操作'] === 'はい')) ng(errors, '確認の方法.DB の操作ができる', 'DB の操作ができるの状態が、欄「DB の操作」と食い違う', `DB の操作ができるを「${r['DB の操作'] === 'はい' ? 'できている' : 'まだ'}」にする`);
  }
  if (!S.委任.includes(r.利用者の追加の仕方の委任が要るか)) ng(errors, '利用者の追加の仕方の委任が要るか', '値が「要る」か「要らない」でない', '値を「要る」か「要らない」にする');
  else if (r.利用者の追加の仕方の委任が要るか === '要る' && !r.利用者.some((u) => String(u.名前).startsWith('E2E_') && u.合格 === 'いいえ')) ng(errors, '利用者の追加の仕方の委任が要るか', '「要る」なのに、名前が E2E_ で始まる利用者のログインが落ちていない', '値を「要らない」にするか、落ちた E2E_ の利用者の合格を「いいえ」にする');
  r.環境の不足.forEach((x, i) => {
    const where = `環境の不足[${i}]`;
    const names = r.利用者.map((u) => u.名前);
    if (typeof x.ID !== 'string' || x.ID === '' || (ids !== null ? !ids.includes(x.ID) && !names.includes(x.ID) : !names.includes(x.ID))) ng(errors, where, `ID ${x.ID} が、元の JSON の ID でも利用者の名前でもない`, 'ID を、テストケースの ID(元の JSON を渡さないときは、欄「利用者」の名前)にする');
    if (!text(x.理由)) ng(errors, where, '理由が空か「なし」', '理由に、ない利用者かデータを書く');
    checkEvidence(x.根拠, repo, `${where} の根拠`, errors);
  });
  r.準備の確かめの違反.forEach((x, i) => {
    const where = `準備の確かめの違反[${i}]`;
    if (typeof x.ファイル !== 'string' || x.ファイル === '' || path.isAbsolute(x.ファイル)) ng(errors, where, 'ファイルが、e2e/ からのパスでない', 'ファイルを、直す準備のファイルの e2e/ からのパスにする');
    if (!text(x.理由)) ng(errors, where, '理由が空か「なし」', '理由に、落ちた理由を書く');
    if (x.根拠 !== 'なし') checkEvidence(x.根拠, repo, `${where} の根拠`, errors);
  });
  const failed = r.利用者.some((u) => u.合格 === 'いいえ') || r.要るデータの行.some((d) => d.合格 === 'いいえ') || r['DB の操作'] === 'いいえ';
  if (failed && r.環境の不足.length === 0 && r.準備の確かめの違反.length === 0 && r.利用者の追加の仕方の委任が要るか !== '要る') ng(errors, '準備の確かめの違反', '合格が「いいえ」のテストがあるのに、環境の不足も準備の確かめの違反もなく、委任も「要らない」', '落ちたテストを、環境の不足か準備の確かめの違反に入れるか、委任を「要る」にする');
}

// 落ちた試しの点検の決定を、元の JSON、準備情報の DB の種類、trace.md の根拠と、欄の間の食い違いで確かめる
function checkInspect(r, repo, ids, casesText, errors) {
  const S = SHAPES.inspect;
  if (!ids.includes(r.ID)) ng(errors, 'ID', `ID ${r.ID} が元の JSON の ID にない`, '元の JSON の行の ID にする');
  for (const k of ['直しの種類', '試しの直し', '準備のファイルの直し', '提案']) if (!Array.isArray(r[k])) ng(errors, k, `欄「${k}」が配列でない`, `欄「${k}」を、配列(なければ空の配列)にする`);
  if (!S.答え.includes(r.環境の不足)) ng(errors, '環境の不足', '環境の不足が「はい」か「いいえ」でない', '環境の不足を「はい」か「いいえ」にする');
  if (!S.種類.includes(r.種類)) ng(errors, '種類', `種類が ${S.種類.filter((k) => k !== UNDECIDED).join('、')} のどれでもない`, `種類を ${S.種類.filter((k) => k !== UNDECIDED).join('、')} のどれかにする`);
  if (errors.length > 0) return;
  for (const k of r.直しの種類) if (!S.直しの種類.includes(k)) ng(errors, '直しの種類', `直しの種類「${k}」が ${S.直しの種類.join('、')} のどれでもない`, '直しの種類を、決まった 4 つの語から選ぶ');
  if (new Set(r.直しの種類).size !== r.直しの種類.length) ng(errors, '直しの種類', '直しの種類に、同じ語が 2 つ以上ある', '同じ語を 1 つにする');
  for (const [k, list] of [['試しの直し', r.試しの直し], ['準備のファイルの直し', r.準備のファイルの直し], ['提案', r.提案]]) if (r.直しの種類.includes(k) !== (list.length > 0)) ng(errors, k, `直しの種類の「${k}」と、欄「${k}」の件数が食い違う`, `欄「${k}」に 1 件以上あるときだけ、直しの種類に「${k}」を入れる`);
  if (r.環境の不足 === 'はい') {
    if (r.点検 !== 'なし') ng(errors, '点検', '環境の不足なのに、点検の答えがある', '点検を「なし」にする');
    if (r.直しの種類.length !== 1 || r.直しの種類[0] !== '環境の不足') ng(errors, '直しの種類', '環境の不足なのに、直しの種類が ["環境の不足"] でない', '直しの種類を ["環境の不足"] にする');
    if (!text(r.理由)) ng(errors, '理由', '環境の不足なのに、理由が空か「なし」', '理由に、ない利用者かデータを書く');
    if (r.種類 !== 'なし') ng(errors, '種類', '環境の不足なのに、種類が「なし」でない', '種類を「なし」にする');
  } else {
    if (r.直しの種類.includes('環境の不足')) ng(errors, '直しの種類', '環境の不足が「いいえ」なのに、直しの種類が「環境の不足」を持つ', '直しの種類から「環境の不足」を消すか、環境の不足を「はい」にする');
    if (r.理由 !== 'なし') ng(errors, '理由', '環境の不足が「いいえ」なのに、理由が「なし」でない', '理由を「なし」にする');
    const p = r.点検;
    if (!p || typeof p !== 'object' || !S.点.every((k) => S.答え.includes(p[k]))) ng(errors, '点検', `点検が、${S.点.join('、')}ごとの「はい」か「いいえ」でない`, `点検を、${S.点.join('、')}の名前ごとに「はい」か「いいえ」で書く`);
    else if (S.点.some((k) => p[k] === 'いいえ')) {
      if (!r.直しの種類.some((k) => k !== '環境の不足')) ng(errors, '直しの種類', '外れた点があるのに、試しの直しも準備のファイルの直しも提案もない', '外れた点の直しを、直しの種類と、その欄に入れる');
      if (r.種類 !== 'なし') ng(errors, '種類', '外れた点があるのに、種類が「なし」でない', '種類を「なし」にする(不一致かできないは、4 点とも通ったときだけ)');
      if (r.提案.length > 0 && p['1 点目'] !== 'いいえ' && p['2 点目'] !== 'いいえ') ng(errors, '提案', '1 点目も 2 点目も外れていないのに、提案がある', '提案を消すか、外れた点を直す');
      if (p['1 点目'] !== 'いいえ' && r.提案.some((x) => String(x.根拠).startsWith(S.役割の提案の根拠の頭))) ng(errors, '提案', `1 点目が外れていないのに、根拠が「${S.役割の提案の根拠の頭}」で始まる提案がある`, '1 点目を「いいえ」にするか、その提案を消す');
    } else {
      if (r.種類 !== '不一致' && r.種類 !== 'できない') ng(errors, '種類', '4 点とも通ったのに、種類が「不一致」か「できない」でない', '種類を「不一致」か「できない」にする');
      if (!text(r.アプリの実際)) ng(errors, 'アプリの実際', '4 点とも通ったのに、アプリの実際が空か「なし」', 'アプリの実際に、アプリが実際にする振る舞いを書く');
      if (r.直しの種類.length > 0) ng(errors, '直しの種類', '4 点とも通ったのに、直しがある', '直しの種類と、その欄を空にする');
    }
  }
  if (r.種類 === 'なし' && r.アプリの実際 !== 'なし') ng(errors, 'アプリの実際', '種類が「なし」なのに、アプリの実際が「なし」でない', 'アプリの実際を「なし」にする');
  // 試しの直しのパスが、cases/<工程>/試し-<ID>.e2e.ts の形かを見分けるため
  for (const f of r.試しの直し) if (typeof f !== 'string' || !/^cases\/[^/]+\/試し-[^/]+\.e2e\.ts$/.test(f)) ng(errors, '試しの直し', `パス「${f}」が cases/<工程>/試し-<ID>.e2e.ts の形でない`, 'パスを、e2e/ からの試しのファイルのパスにする');
  let dbKind;
  try { dbKind = JSON.parse(fs.readFileSync(path.join(repo, 'e2e', 'info', '準備情報.json'), 'utf8'))?.データ?.db?.kind; } catch { dbKind = undefined; }
  for (const f of r.準備のファイルの直し) {
    if (typeof f !== 'string' || !(f.startsWith('lib/') || f === 'info/準備情報.json')) ng(errors, '準備のファイルの直し', `パス「${f}」が lib/ の下のファイルでも info/準備情報.json でもない`, 'パスを、e2e/ からの準備のファイルのパスにする');
    else if (f === 'lib/data.ts' && dbKind !== undefined && dbKind !== 'project') ng(errors, '準備のファイルの直し', `準備情報の データ.db.kind が ${dbKind} なのに、lib/data.ts を直す`, '直しを lib/services/app-data.ts に入れる(lib/data.ts は write-db-crud.mjs が作り直す)');
  }
  r.提案.forEach((x, i) => {
    const where = `提案[${i}]`;
    if (!inCases(casesText, x.元の文)) ng(errors, where, '元の文が元の JSON にない', '元の文を、元の JSON の字のままにする');
    if (!text(x.直す案)) ng(errors, where, '直す案が空', '直す案を書く');
    if (!text(x.根拠)) ng(errors, where, '根拠が空', '根拠を書く');
  });
  checkEvidence(isEvidence(r.根拠) ? r.根拠 : null, repo, '根拠', errors);
}

// 突き合わせの決定を、元の JSON の ID と字、列の閉じた選択肢、つながりが合わない行と値を決めていない行の提案で確かめる
function checkMatching(r, ids, casesText, errors) {
  const S = SHAPES.matching;
  for (const k of ['行', '提案']) if (!Array.isArray(r[k])) ng(errors, k, `欄「${k}」が配列でない`, `欄「${k}」を、配列(なければ空の配列)にする`);
  if (errors.length > 0) return;
  if (!sameList(r.行.map((x) => x.ID), ids)) ng(errors, '行の ID', '行の ID が、元の JSON の ID と、件数か並びで違う', `行を、元の JSON の ID(${ids.join('、')})の順に 1 件ずつ並べる`);
  const proposed = new Set(r.提案.map((x) => x.ID));
  const pick = (list) => list.filter((k) => k !== UNDECIDED);
  for (const x of r.行) {
    const where = `行 ${x.ID}`;
    const kinds = typeof x.種類 === 'string' ? x.種類.split('、') : [];
    if (kinds.length === 0 || !kinds.every((k) => S.種類.includes(k)) || new Set(kinds).size !== kinds.length) ng(errors, where, `種類が、${S.種類.join('、')} を「、」で並べた値でない`, `種類を、${S.種類.join('、')} から選んで「、」で並べる`);
    if (x.扱い !== S.扱い) ng(errors, where, `扱いが「${S.扱い}」でない`, `扱いを「${S.扱い}」にする`);
    if (!S.不具合の候補.includes(x.不具合の候補)) ng(errors, where, `不具合の候補が ${pick(S.不具合の候補).join('か')} でない`, '不具合の候補を、判定の結果の多数か、判定していない行は「いいえ」にする');
    if (!S.つながり.includes(x.つながり)) ng(errors, where, `つながりが ${pick(S.つながり).join('、')} のどれでもない`, 'つながりを、判定の結果の多数か、つながる前の行が「なし」の行は「なし」にする');
    if (!text(x.根拠)) ng(errors, where, '根拠が空か「なし」', '根拠に、設計書のファイルと行か、判定者の根拠か、試しのテストの名前を書く');
    if ((kinds.includes('不一致') || kinds.includes('できない')) && !text(x.アプリの実際)) ng(errors, where, '種類が不一致かできないなのに、アプリの実際が空か「なし」', 'アプリの実際に、アプリが実際にする振る舞いを書く');
    if (x.つながり === '合わない' && !proposed.has(x.ID)) ng(errors, where, 'つながりが「合わない」なのに、同じ ID の提案がない', '提案に、前提条件の「データ:」の文を元の文にした同じ ID の行を追加する');
    if (kinds.includes('値を決めていない') && !proposed.has(x.ID)) ng(errors, where, '種類が「値を決めていない」なのに、同じ ID の提案がない', '提案に、値を決めていない文を元の文にした同じ ID の行を追加する');
  }
  r.提案.forEach((x, i) => {
    const where = `提案[${i}]`;
    if (!ids.includes(x.ID)) ng(errors, where, `ID ${x.ID} が元の JSON の ID にない`, '元の JSON の行の ID にする');
    if (!inCases(casesText, x.元の文)) ng(errors, where, '元の文が元の JSON にない', '元の文を、元の JSON のその行のセルの中の字のままにする(パスワードの字は <パスワードの字> に置き換える)');
    if (!text(x.直す案)) ng(errors, where, '直す案が空', '直す案を書く');
    if (!text(x.根拠)) ng(errors, where, '根拠が空', '根拠に、設計書のファイルと行か、判定者の根拠を書く');
    if (x.承認 !== undefined && x.承認 !== '未承認') ng(errors, where, '承認が「未承認」でも欄の省略でもない', '欄「承認」を消すか「未承認」にする(前の承認は、突き合わせの中身を書く step のスクリプトが前の写しから書き込む)');
  });
}

// 結果の中で、値が「決まらない」の箇所を集める(欄の名前の道筋を where に持つ)
function findUndecided(v, where, out) {
  if (v === UNDECIDED) out.push(where);
  else if (Array.isArray(v)) v.forEach((x, i) => findUndecided(x, `${where}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) findUndecided(x, where ? `${where}.${k}` : k, out);
}

export function check(kind, repo, result, ids, casesText = '', casesPath = undefined) {
  const errors = [];
  const undecided = [];
  findUndecided(result, '', undecided);
  if (undecided.length > 0) {
    for (const w of undecided) ng(errors, w, `値が「${UNDECIDED}」で、決めていない`, '決めるのに要る材料(テストケースの JSON、アプリのコード、アプリの文書)を追加して、決める step からやり直す');
    return errors;
  }
  if (kind === 'survey') checkSurvey(result, repo, errors);
  else if (kind === 'needs') checkNeeds(result, ids, casesText, errors);
  else if (kind === 'running') checkRunning(result, errors);
  else if (kind === 'add') checkAdd(result, repo, ids, casesText, casesPath, errors);
  else if (kind === 'plan') checkPlan(result, repo, ids, errors);
  else if (kind === 'prep') checkPrep(result, repo, errors);
  else if (kind === 'status') checkStatus(result, repo, ids, errors);
  else if (kind === 'inspect') checkInspect(result, repo, ids, casesText, errors);
  else if (kind === 'matching') checkMatching(result, ids, casesText, errors);
  else checkDraft(result, repo, ids, errors);
  return errors;
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [kind, repo, jsonPath, casesPath] = process.argv.slice(2);
  if (!Object.keys(SHAPES).includes(kind) || !repo || !jsonPath) usage('引数が足りないか、結果の種類が違う', 'node check-decision-results.mjs <survey か needs か running か add か plan か prep か status か draft か inspect か matching> "<アプリのリポジトリのパス>" "<結果の JSON>" ["<元の JSON>"] の形で実行し直す');
  let result;
  try { result = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (e) { usage(`結果の JSON を読めない: ${jsonPath}(${e.message})`, '結果の JSON を、リファレンス「決めた結果の JSON の形」の形で書き直して、パスを渡し直す'); }
  let ids = null;
  let casesText = '';
  if (kind === 'needs' || kind === 'plan' || kind === 'draft' || kind === 'inspect' || kind === 'matching' || ((kind === 'status' || kind === 'add') && casesPath)) {
    if (!casesPath) usage(`${kind} は元のテストケースの JSON が要る`, '4 つ目の引数に元の JSON のパスを渡して実行し直す');
    let cases;
    try { cases = readJsonFile(casesPath); } catch (e) { usage(`元の JSON を読めない: ${casesPath}(${e.message})`, '元の JSON のパスを直して実行し直す'); }
    const bad = validateCases(cases);
    if (bad.length > 0) usage(`元の JSON が、check-test-cases-json.js の決めた形でない: ${casesPath}(${bad[0]})`, 'designing-black-box-test-cases で、決まった形のテストケースの JSON に作り直してから実行し直す');
    casesText = caseText(cases);
    ids = caseIds(cases);
  }
  // running の 4 つ目の引数は、準備情報の下書き(起動済みの環境の URL を、中止の理由に書くため)
  let runningUrl = null;
  if (kind === 'running') {
    if (!casesPath) usage('running は準備情報の下書きが要る', '4 つ目の引数に <一時フォルダのパス>/準備情報.json を渡して実行し直す');
    try { runningUrl = JSON.parse(fs.readFileSync(casesPath, 'utf8'))?.categories?.環境?.shape?.runningUrl?.value ?? 'なし'; } catch { usage(`準備情報の下書きを読めない: ${casesPath}`, '準備情報の下書きのパスを直して実行し直す'); }
  }
  const errors = check(kind, path.resolve(repo), result, ids, casesText, casesPath);
  for (const m of errors) console.error(m);
  if (kind === 'running' && (errors.length > 0 || result.答え === '聞けない')) {
    // 中止の表示に写す 2 行を出す。答えが「聞けない」のときは、起動済みの環境を使わずに止まる
    if (errors.length > 0) console.error(`理由: 起動済みの環境の使い方の答えが確かめに合わない(${errors.join('、')})。`);
    else console.error(`理由: 起動済みの環境 ${runningUrl} をテストに使ってよいかを許す文がなく、ユーザーに聞けないので使わずに止まった。`);
    console.error('ユーザーが次にすること: 依頼の文に、その環境をテストに使ってよいかを書いて、もう一度依頼する。');
    process.exit(1);
  }
  if (errors.length > 0) {
    // 中止の表示に写す 2 行を出す。行の中身は、SKILL.md の決める step の中止の文
    const [what, next] = ABORTS[kind];
    console.error(`理由: ${what}が確かめに合わない(${errors.join('、')})。`);
    console.error(`ユーザーが次にすること: 標準エラーの行が指す、${next}を確かめてから、もう一度実行する。`);
    process.exit(1);
  }
  process.exit(0);
}
