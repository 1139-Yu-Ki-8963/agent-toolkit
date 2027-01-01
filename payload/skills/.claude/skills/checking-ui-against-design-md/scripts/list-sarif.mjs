#!/usr/bin/env node
// 目的: 指摘の一覧.json(調べ直しの結果.json)の SARIF 2.1.0 の形と、このスキルの中で使う指摘 1 件の形(まとめた指摘)を行き来させる部品。指摘の識別コードは、作り方ごとに名前を分ける(ファイルと引用からは fileQuote/v1、URL と写真の中の場所かセレクタからは screenPlace/v1、ファイルと行の番号からは fileLine/v1)。推し量ったファイルの画面の指摘の識別コードは、ファイルを入れず、URL と写真の中の場所かセレクタから作る。結果から指摘の識別コードを取り出し(fingerprintIn)、前の版の一覧とも比べられるように識別コードの先頭にある作り方の名前を除く(fingerprintHash)、番号と識別コードと規則の並びを作る(identitiesOf)、番号と識別コードと規則が同じ 1 件を指すかを確かめる(linkProblems)、まとめた指摘から SARIF の結果 1 件を作る(resultFromFinding)、SARIF の結果から表示用の指摘を作る(listView)、前の回との比較と直さない記録との突き合わせなどから表示の名前を決める(displayOf)、一覧の版を出す(listVersion)。ほかのスクリプトが読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: 該当なし(部品)
import スキル from '../../共通/scripts/スキル.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fileQuote } from '../../共通/scripts/fingerprint.mjs';
import { judgeSync, runShape as checkShape, 字を替える } from '../../共通/scripts/shared/確かめる.mjs';

export const OTHER = '直さないと決めた箇所への、別の決まりの指摘';
export const NEW_FIXED = '新しく出た(直しで書き換えた行)';
export const NEW_OTHER = '新しく出た(書き換えていない行)';

// 改行と空白の並びの違いだけで別の引用としないため、1 つの空白にそろえる。
export const squash = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
// Windows の区切り(\)のパスも、/ の区切りにそろえて出すため。
const slash = (p) => String(p).split(path.sep).join('/');
const asArray = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

// 一覧の JSON のバイトの sha256(16 進 64 桁)。直す指摘の選択の「一覧の版」
export const listVersion = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// 今日の日付(ローカルの YYYY-MM-DD)。テストのときだけ、環境変数 CHECKING_UI_AGAINST_DESIGN_MD_TODAY で決める
export function today(env = process.env, d = new Date()) {
  if (env.CHECKING_UI_AGAINST_DESIGN_MD_TODAY) return env.CHECKING_UI_AGAINST_DESIGN_MD_TODAY;
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// プロジェクトのフォルダの下のファイルは相対パス、外のファイルは絶対パスにそろえる
export function relUri(file, root) {
  const f = slash(file ?? '');
  if (!f || !root || !path.posix.isAbsolute(f)) return f;
  const r = path.posix.relative(slash(root), f);
  return r.startsWith('..') || path.posix.isAbsolute(r) ? f : r;
}

// 画面の指摘で、引用がないときの指紋と snippet に使う文
export function screenQuote(f) {
  return `${f.url} の ${squash(f.photo_area) || squash(f.selector)}`;
}

// 指紋の名前。作り方が違う指紋を、同じ名前で書かないため、作り方ごとに分ける
export const FINGERPRINT_NAMES = ['fileQuote/v1', 'screenPlace/v1', 'fileLine/v1'];
// 指紋の、名前のあとの 32 桁。前の版の一覧と記録は、どの作り方の指紋も fileQuote/v1 の名前で持つので、前の回と比べるときは、この部分だけを比べる
export const fingerprintHash = (fp) => String(fp).slice(String(fp).lastIndexOf(':') + 1);
const named = (name, fp) => `${name}:${fingerprintHash(fp)}`;
// SARIF の結果 1 件の指紋
export const fingerprintIn = (res) => FINGERPRINT_NAMES.map((n) => res.partialFingerprints?.[n]).find((v) => v !== undefined);

// 一覧の指摘ごとの、番号と指紋と規則。承認と直した行が、別のファイルの指摘を指すときの識別に使う
export const identitiesOf = (sarif) => sarif.runs[0].results.map((r) => ({ number: r.properties.number, fingerprint: fingerprintIn(r), ruleId: r.ruleId }));

// まとめた指摘 1 件の指紋。ファイルと引用が決まれば、その 2 つから作る(fileQuote/v1)。引用がない画面の指摘と、推し量ったファイルの画面の指摘は、「<url> の <photo_area か selector>」から作る(screenPlace/v1)。ほかの引用のない指摘は、行の番号から作る(fileLine/v1)
export function fingerprintOf(f) {
  // 推し量ったファイルは、回ごとに変わるので、ファイルが決まらない画面の指摘として、指紋に入れない
  const guessed = f.file_guessed === true;
  if (f.file && !guessed && squash(f.quote) !== '') return fileQuote(f.file, f.quote);
  if ('url' in f) return named('screenPlace/v1', fileQuote(guessed ? '' : f.file || '', screenQuote(f)));
  return named('fileLine/v1', fileQuote(f.file || '', `${f.line ?? 0}`));
}

// まとめた指摘 1 件から、SARIF の結果 1 件を作る(前の回との比較などの欄は、突き合わせるスクリプトが足す)
export function resultFromFinding(f, root) {
  const file = relUri(f.file, root);
  const r = { ruleId: f.rule_id, level: f.weight === '直す' ? 'error' : 'warning', message: { text: f.problem } };
  if (file) {
    // 引用がない指摘は、snippet が引用の代わりの文なので、行を持たない
    const hasLine = Number.isInteger(f.line) && f.line >= 1 && squash(f.quote) !== '';
    const snippet = squash(f.quote) !== '' ? String(f.quote) : f.kind === 'insert' && f.insert_after ? String(f.insert_after) : 'url' in f ? screenQuote(f) : `${file}`;
    const region = { snippet: { text: snippet } };
    if (hasLine) {
      region.startLine = f.line;
      const end = Number.isInteger(f.line_end) && f.line_end >= f.line ? f.line_end : f.line;
      region.endLine = end;
    }
    const artifactLocation = { uri: file };
    if (!path.posix.isAbsolute(file)) artifactLocation.uriBaseId = '%SRCROOT%';
    r.locations = [{ physicalLocation: { artifactLocation, region } }];
  }
  const print = fingerprintOf({ ...f, file });
  r.partialFingerprints = { [print.slice(0, print.lastIndexOf(':'))]: print };
  const p = {
    number: f.number,
    重さ: f.weight,
    single: f.single === true,
    occurrence: f.occurrence,
    kind: f.kind,
    ...(f.kind === 'replace' && String(f.fix_before ?? '') !== '' ? { fix_before: f.fix_before } : {}),
    ...(f.kind === 'insert' && String(f.insert_after ?? '') !== '' ? { insert_after: f.insert_after } : {}),
    fix_after: f.fix_after,
    fix_reason: String(f.fix_reason ?? '') !== '' ? f.fix_reason : '直し方の理由が、レビュアーの返り値に書かれていない',
    decision_needed: f.decision_needed === true,
    checked_by: Array.isArray(f.checked_by) && f.checked_by.length > 0 ? f.checked_by : ['code'],
  };
  if (f.needs_value) p['値が要る'] = f.needs_value;
  if (Array.isArray(f.limit_basis) && f.limit_basis.length > 0) p['上限の根拠'] = f.limit_basis.map((e) => ({ file: e.file, line: e.line, quote: e.quote }));
  // 直したあとの見た目と、変更の組の 2 件目からの変更は、レビュアーが返したときだけ持つ。
  if (f.after_look !== undefined) p.after_look = f.after_look;
  if (Array.isArray(f.other_changes) && f.other_changes.some((g) => g.length > 0)) p.other_changes = f.other_changes.map((g) => g.map((c) => ({ file: c.file, before: c.before, occurrence: c.occurrence ?? 1, after: c.after })));
  // 1 人だけが「当たる」とし、もう 1 人が「当たらない」とした指摘は、両方の理由を持つ。
  if (f.split === true) p['照合する人で分かれた'] = { 当たる: f.split_yes, 当たらない: f.split_no };
  if (Array.isArray(f.same_place_numbers) && f.same_place_numbers.length > 0) p.same_place_numbers = f.same_place_numbers;
  if (Array.isArray(f.related_rules) && f.related_rules.length > 0) p.related_rules = [...new Set(f.related_rules.map((x) => x.rule_id))];
  if ('url' in f) {
    const s = { url: f.url, width: asArray(f.width), photo: asArray(f.photo), file_guessed: f.file_guessed === true };
    if (squash(f.selector) !== '') s.selector = f.selector;
    if (squash(f.photo_area) !== '') s.photo_area = f.photo_area;
    p.画面 = s;
  }
  r.properties = p;
  return r;
}

// まとめた指摘の規則(主の規則とまとめた規則)から、tool.driver.rules の 1 件の元を作る。規則の文は、rule_viewpoint(「<番号>: <規則の文>」)から取る
export function ruleOf(id, text, line, weight) {
  return { id, fullDescription: { text }, properties: { rule_line: line, 重さ: weight } };
}
export function rulesOfFinding(f) {
  // 規則の文だけを出すため、頭の「<番号>: 」を除く。
  const text = (viewpoint, id) => String(viewpoint ?? '').replace(new RegExp(`^${id}:\\s*`), '') || String(viewpoint ?? id);
  const out = [ruleOf(f.rule_id, text(f.rule_viewpoint, f.rule_id), f.rule_line, f.weight)];
  for (const r of f.related_rules ?? []) out.push(ruleOf(r.rule_id, text(r.rule_viewpoint, r.rule_id), r.rule_line, r.weight));
  return out;
}

// 前の回との比較、直さない記録との照合、それぞれの値から、表示の名前と添える文を決める(一覧の形のファイルの description の「表示の決め方」)
// 表示の名前、添える文、選べる表示の名前は、決まり まとめ.sql/表示の決め方.sql が決める。同じ事実の指摘は、1 回だけ流す
const judgeDisplay = (中身) => judgeSync({ rules: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'references', 'まとめ.sql/表示の決め方.sql'), inputs: { 指摘: { 中身 } } }).出す物;
const shown = new Map();
export function displayOf(p) {
  // NUL は SQL の字の終わりになるので、決まりのどの字にも当たらない字に替える
  const word = (v) => (typeof v === 'string' ? v.replaceAll('\0', '\uE000') : '');
  const facts = { 照合: word(p['直さない記録との照合']), 回: word(p['前の回との比較']), 書換: p['直しで書き換えた行'] === true, 外: p['範囲の外'] === true, 消: p['規則が消えた'] === true, 直: p['直した記録にある'] === true };
  const key = JSON.stringify(facts);
  if (!shown.has(key)) shown.set(key, judgeDisplay(facts).表示);
  return { ...shown.get(key) };
}

// 画面の選択に出せる(直すか直さないかを選べる)表示の名前
export const SELECTABLE_LABELS = new Set(judgeDisplay({}).選べる);

// 引用が snippet の代わりの文かを見分ける(引用のない指摘の snippet は、まとめた指摘に戻すときに空の引用へ戻す)
function realQuote(p, text, file) {
  if (p.kind === 'insert') return '';
  if (p.画面 && text.startsWith(`${p.画面.url} の `)) return '';
  if (!p.画面 && text === file) return '';
  return text;
}

// SARIF の結果 1 件から、このスキルの中で使う指摘 1 件を作る
export function findingView(res, rules, records = []) {
  const p = res.properties;
  const loc = Array.isArray(res.locations) && res.locations[0] ? res.locations[0].physicalLocation : null;
  const region = loc?.region ?? {};
  const file = loc ? loc.artifactLocation.uri : '';
  const line = Number.isInteger(region.startLine) ? region.startLine : 0;
  const rule = (id) => rules.get(id) ?? { text: '', line: 0, weight: '' };
  const main = rule(res.ruleId);
  const fp = fingerprintIn(res);
  const disp = displayOf(p);
  const f = {
    number: p.number,
    weight: p.重さ,
    single: p.single,
    rule_id: res.ruleId,
    rule_line: main.line,
    rule_viewpoint: `${res.ruleId}: ${main.text}`,
    rule_quote: main.text,
    file,
    line,
    line_end: Number.isInteger(region.endLine) ? region.endLine : line,
    quote: loc && region.snippet ? realQuote(p, region.snippet.text, file) : '',
    occurrence: p.occurrence,
    problem: res.message.text,
    fix_before: typeof p.fix_before === 'string' ? p.fix_before : '',
    insert_after: typeof p.insert_after === 'string' ? p.insert_after : '',
    fix_after: p.fix_after,
    fix_reason: p.fix_reason,
    decision_needed: p.decision_needed,
    kind: p.kind,
    checked_by: p.checked_by,
    fingerprint: fp,
    comparison: p['前の回との比較'],
    display: disp.label,
    note: disp.note,
  };
  if (p.勧める案 !== undefined) { f.recommended = p.勧める案; f.recommend_reason = p.勧める理由 ?? ''; }
  if (p.after_look !== undefined) f.after_look = p.after_look;
  if (p.other_changes) f.other_changes = p.other_changes;
  if (p['値が要る']) f.needs_value = p['値が要る'];
  if (p['上限の根拠']) f.limit_basis = p['上限の根拠'];
  if (p['照合する人で分かれた']) { f.split = true; f.split_yes = p['照合する人で分かれた'].当たる; f.split_no = p['照合する人で分かれた'].当たらない; }
  if (p.same_place_numbers) f.same_place_numbers = p.same_place_numbers;
  if (p.related_rules) f.related_rules = p.related_rules.map((id) => ({ rule_id: id, rule_line: rule(id).line, rule_viewpoint: `${id}: ${rule(id).text}`, rule_quote: rule(id).text, weight: rule(id).weight }));
  if (p.画面) {
    f.url = p.画面.url;
    f.width = p.画面.width;
    f.photo = p.画面.photo;
    f.selector = p.画面.selector ?? '';
    f.file_guessed = p.画面.file_guessed;
    if (p.画面.photo_area) f.photo_area = p.画面.photo_area;
  }
  f.status = disp.label === NEW_FIXED || disp.label === NEW_OTHER ? '新しく出た' : disp.label;
  f.fixed_line = disp.label === NEW_FIXED;
  f.not_found_again = p['前の回との比較'] === 'なくなった' && disp.label === '残っている';
  if (p['前の回の番号'] !== undefined) f.previous_number = p['前の回の番号'];
  const hit = records.filter((r) => fingerprintHash(r.指紋) === fingerprintHash(fp));
  if (disp.label === OTHER || disp.label === '直さないと決めた') {
    const row = hit[0];
    if (row) { f.not_fix_rule = row.規則; f.not_fix_reason = row.理由; }
  }
  return f;
}

export function rulesMapOf(sarif) {
  return new Map(sarif.runs[0].tool.driver.rules.map((r) => [r.id, { text: r.fullDescription.text, line: r.properties.rule_line, weight: r.properties.重さ }]));
}

// SARIF の一覧から、表示用の指摘の配列を作る(結果の並びのまま)。records は、直さないと決めた箇所の一覧の記録(指紋、規則、理由を持つ)
export function listView(sarif, records = []) {
  const rules = rulesMapOf(sarif);
  return sarif.runs[0].results.map((r) => findingView(r, rules, records));
}

// SARIF の基準の URI は末尾が / でなければならないので、/ をちょうど 1 つにする。
export const fileUriOf = (dir) => pathToFileURL(`${slash(dir).replace(/\/+$/, '')}/`).href;

// references/まとめ.sql/一覧を書く.sql が使う事実(書き出す.mjs の --事実)。相対のパス(相対)、プロジェクトのフォルダの URI(根URI)、表示用の指摘の配列(表示用)、直さないと決めた箇所の記録(記録の路、記録の誤り文、当たらなくなった記録を除いた 残す記録)を返す。読めない入力は、決まりが見つけるので、ここでは空として扱う
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---- 直さないと決めた箇所の一覧.json の読み書き ----
export const NOT_FIX_SHAPE_FILE = path.join(HERE, '..', 'references', '直さないと決めた箇所の一覧.schema.json');

export const emptyRecords = () => ({ 記録: [], 場所の決まらない記録: [] });

// NUL と片方だけのサロゲートは SQL を通すと変わるので、texts にない私用領域の字に替えた値(sent)と、戻った字を元に戻す restore を返す
export function keepChars(value, texts) {
  const { 替える, 戻す } = 字を替える(texts);
  const sent = 替える(value);
  return { sent, restore: 戻す };
}

// 形の確かめの結果から、断るかと文を references/まとめ.sql/形に合わないときの文.sql に決めさせる。断るときは Error を投げる(行を持つ が真のときは、外れの行を持つ)。空を許すときは、ないか空のファイルかを返す
function judgeShape(種, file, r, { 本 = null, 空を許す = false, 行を持つ = true } = {}) {
  const { sent: material, restore } = keepChars({ 種, 道: String(file), 本, 空を許す, 結果: r?.code ?? null, 行: r?.lines ?? [] }, [String(file), 本 ?? '', ...(r?.lines ?? [])]);
  const { 問題: [p], 出す物 } = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/形に合わないときの文.sql'), inputs: { 物: { 中身: material } } });
  if (p) {
    const e = new Error(restore(p.理由));
    if (行を持つ) e.lines = r.lines;
    throw e;
  }
  return 出す物.空;
}

// 一覧を読む。ファイルがないときと空のときは 0 件とする。形に合わないときは、外れの行を持つ Error を投げる
export function readRecords(file, shape = NOT_FIX_SHAPE_FILE) {
  const 本 = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (judgeShape('直さないと決めた箇所の一覧', file, 本 === null ? null : checkShape(shape, file), { 本, 空を許す: true })) return emptyRecords();
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export const allRecords = (rec) => [...rec.記録, ...rec.場所の決まらない記録];

// compare に渡す一時ファイルの中だけで使う指紋。compare は fileQuote/v1 の名前だけを読み、前の版の一覧と記録は、どの作り方の指紋も fileQuote/v1 の名前で持つので、名前をそろえる
export const comparePrint = (fp) => `fileQuote/v1:${fingerprintHash(fp)}`;

// fingerprint.mjs の compare の 3 つ目の引数に渡す一時ファイルを書く(記録の配列に、2 種類の記録を並べる)
export function compareInput(rec, file) {
  fs.writeFileSync(file, JSON.stringify({ 記録: allRecords(rec).map((r) => ({ 指紋: comparePrint(r.指紋), 理由: r.理由, 決めた日: r.決めた日 })) }));
  return file;
}

// 今の回の指摘に指紋が当たらなかった記録(candidates)のうち、場所がなくなっているものを返す。場所の決まらない記録(画面の場所)は、レビュアーが確かめるので、消さない。どれを返すかは、references/まとめ.sql/当たらなくなった記録.sql が決める
const units = (s) => Buffer.from(s, 'utf16le').toString('hex').replace(/..../g, ',$&');
export function goneRecords(rec, candidates, { root, checked, readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } } }) {
  const rows = rec.記録.map((r) => {
    const rel = relUri(r.ファイル, root);
    const text = readText(path.isAbsolute(rel) ? rel : path.join(root, rel));
    return { 指: units(fingerprintHash(r.指紋)), 本: text === null ? null : units(squash(text)), 引: units(squash(r.引用)), 見: checked.has(rel) };
  });
  const hashes = candidates.map((c) => units(fingerprintHash(c.指紋)));
  const { 位置 } = judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/当たらなくなった記録.sql'), inputs: { 記録: { 中身: rows }, 候補: { 中身: hashes } } }).出す物;
  return 位置.map((i) => rec.記録[i]);
}

// 指紋の一覧に当たる記録を、一覧から除いた新しい中身を返す
export function withoutFingerprints(rec, fingerprints) {
  const gone = new Set(fingerprints);
  return { 記録: rec.記録.filter((r) => !gone.has(r.指紋)), 場所の決まらない記録: rec.場所の決まらない記録.filter((r) => !gone.has(r.指紋)) };
}

// 一覧を書く。書いたあとに、共通の確かめで読み直す。外れたときは Error を投げる
export function writeRecords(file, rec, shape = NOT_FIX_SHAPE_FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(rec, null, 2)}\n`);
  judgeShape('直さないと決めた箇所の一覧', file, checkShape(shape, file), { 行を持つ: false });
}

// ---- 直す指摘の選択.json(承認の記録)の読み書き ----
export const SELECTION = '直す指摘の選択.json';
export const SELECTION_SHAPE_FILE = path.join(HERE, '..', 'references', '直す指摘の選択.schema.json');

// 形に合うファイルを読む。外れたときは、外れの行を持つ Error を投げる
function readChecked(file) {
  judgeShape('直す指摘の選択', file, checkShape(SELECTION_SHAPE_FILE, file));
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// 記録を読む。ファイルがないときは、承認 0 件とする
export function readSelection(file) {
  return fs.existsSync(file) ? readChecked(file) : { 承認: [] };
}

// items({配列の名前: 件の配列})の件が、一覧の指摘 list(番号と指紋と規則。承認を確かめるときは approvalTargets の形)の同じ 1 件を指すかを references/まとめ.sql/指摘の識別の確かめ.sql で確かめ、外れ({理由: 外れの 1 行, 終了})の配列を返す。終了 1 は同じ 1 件を指さない件、2 は案の番号か値の指定が合わない件
export const linkProblems = (items, list) => judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/指摘の識別の確かめ.sql'), inputs: { 件: { 中身: items }, 一覧: { 中身: list } } }).問題;
// 承認を確かめるときの一覧の指摘。番号と指紋と規則に、欄「値が要る」と案の数を足す
export const approvalTargets = (sarif) => identitiesOf(sarif).map((x, i) => { const p = sarif.runs[0].results[i].properties; return { ...x, need: p['値が要る'], options: Array.isArray(p.fix_after) ? p.fix_after.length : 0 }; });

// 今の一覧に使える承認と、使わない理由は、references/まとめ.sql/承認を選ぶ.sql が決める
const chosen = (sel, version, name, file = '', 外れ = []) => judgeSync({ rules: path.join(HERE, '..', 'references', 'まとめ.sql/承認を選ぶ.sql'), inputs: { 記録: { 中身: sel }, 今: { 中身: { 版: version, 名前: name, 道: file } }, 外れ: { 中身: 外れ } } }).出す物;
// スクリプトが書き(欄「選んだもの」を持ち)、すべての件が指紋と規則を持ち、一覧の版と一覧の名前が今の一覧と合う承認のうち、最後の 1 件を返す。ないときは null
export const pickApproval = (sel, version, name) => chosen(sel, version, name).承認;
// 承認があるのに使える承認がないときの、使わない理由の 1 行を返す。承認が 0 件のときは null
export const unusedReason = (sel, version, name, file) => chosen(sel, version, name, file).理由;

// 外れ(選んだ承認か書く前の承認の linkProblems)から、承認を使うか、止める文、使わない理由を返す
export function judgeApproval(sel, version, name, file, 外れ) {
  const { sent, restore } = keepChars(外れ, [file, name, ...外れ.map((b) => b.理由)]);
  const { 使う, 止め, 理由 } = chosen(sel, version, name, file, sent).分け;
  return { 使う, 止め: 止め && restore(止め), 理由: 理由 && restore(理由) };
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

export default async function 事実(values, cwd, paths) {
  const read = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
  const input = read(paths.入力);
  const compared = read(paths.突き合わせ);
  const root = input?.プロジェクトのフォルダ;
  if (typeof root !== 'string' || !compared) return {};
  const 相対 = {};
  const add = (p) => { if (typeof p === 'string') 相対[p] = relUri(p, root); };
  add(input['DESIGN.md のパス']);
  for (const p of [read(paths.組)].flat()) add(p?.file);
  for (const p of [input.直した画面のファイルの一覧 ?? []].flat()) add(p);
  const out = { 相対, 根URI: fileUriOf(root), 記録の路: path.join(root, 'ui-check-results', '直さないと決めた箇所の一覧.json') };
  let records = { 記録: [], 場所の決まらない記録: [] };
  try {
    records = readRecords(out.記録の路);
    const gone = compared.当たらなくなった直さない記録;
    if (Array.isArray(gone) && gone.length > 0) out.残す記録 = withoutFingerprints(records, gone.map((r) => r.指紋));
  } catch (e) { out.記録の誤り文 = e.message; }
  try { out.表示用 = listView({ runs: [{ tool: { driver: { rules: compared.rules } }, results: compared.results }] }, allRecords(records)); } catch { /* 形の外れは、書く前の形の確かめが見つける */ out.表示用 = []; }
  // 書けないときの終了コードと文は、書く物ごとに違うので、何も変えずに開いてみて、書けない物の誤りの文を渡す。どれで止めるかは、まとめ.sql/一覧を書く.sql が決める(指摘の一覧が書けないときは、決まりの文のまま)
  const probe = (name, p) => {
    try {
      if (fs.existsSync(p)) fs.closeSync(fs.openSync(p, 'r+'));
      else {
        let at = path.dirname(p);
        while (!fs.existsSync(at)) at = path.dirname(at);
        fs.accessSync(at, fs.constants.W_OK);
      }
    } catch (e) { out[name] = e.message; }
  };
  probe('書けない一覧', input.調べ直しか === '調べ直し' ? path.join(String(input.書く先のフォルダ), '調べ直しの結果.json') : path.join(String(input.結果のフォルダ), '指摘の一覧.json'));
  probe('書けない記録', out.記録の路);
  probe('書けない表示', path.join(String(values.一時), '一覧の指摘.json'));
  return out;
}
