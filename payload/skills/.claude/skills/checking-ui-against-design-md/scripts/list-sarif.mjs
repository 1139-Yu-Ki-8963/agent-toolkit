#!/usr/bin/env node
// 目的: 指摘の一覧.json(調べ直しの結果.json)の SARIF 2.1.0 の形と、このスキルの中で使う指摘 1 件の形(まとめた指摘)を行き来させる部品。指紋は、作り方ごとに名前を分ける(ファイルと引用からは fileQuote/v1、URL と写真の中の場所かセレクタからは screenPlace/v1、ファイルと行の番号からは fileLine/v1)。推し量ったファイルの画面の指摘の指紋は、ファイルを入れず、URL と写真の中の場所かセレクタから作る。結果から指紋を取り出し(fingerprintIn)、前の版の一覧とも比べられるように指紋の名前を除く(fingerprintHash)、番号と指紋と規則の並びを作る(identitiesOf)、番号と指紋と規則が同じ 1 件を指すかを確かめる(identityProblems)、まとめた指摘から SARIF の結果 1 件を作る(resultFromFinding)、SARIF の結果から表示用の指摘を作る(listView)、前の回との比較と直さない記録との照合などから表示の名前を決める(displayOf)、一覧の版を出す(listVersion)。ほかのスクリプトが読み込んで使う
// 引数: なし(部品。実行しない)
// 読むもの: なし
// 書くもの: なし
// 終了コード: 該当なし(部品)
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileQuote } from './fingerprint.mjs';

export const OTHER = '直さないと決めた箇所への、別の決まりの指摘';
export const NEW_FIXED = '新しく出た(直しで書き換えた行)';
export const NEW_OTHER = '新しく出た(書き換えていない行)';
export const TOOL_NAME = 'checking-ui-against-design-md';
export const SARIF_SCHEMA = 'https://json.schemastore.org/sarif-2.1.0.json';
export const NOT_FOUND_NOTE = '直していないが、今回の突き合わせでは見つからなかった';
export const CHANGED_NOTE = '規則か重さが変わった';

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

// items(番号と指紋と規則を持つ件の配列)のうち、一覧の同じ 1 件を指さない件の、外れの行を返す。指摘は、指紋と規則で探す。同じ指紋と規則の指摘が 2 件以上あるときも、その中に番号が同じ指摘がなければ、別の指摘を指さないように、外れとする
export function identityProblems(items, identities, at) {
  return items.flatMap((x, i) => {
    const same = identities.filter((e) => e.fingerprint === x.fingerprint && e.ruleId === x.ruleId);
    if (same.some((e) => e.number === x.number)) return [];
    return [`${at}/${i}: 番号 ${x.number} の指紋と規則が、一覧の指摘 ${x.number} と合わない(同じ指紋と規則の指摘: ${same.map((e) => e.number).join('、') || 'なし'})。直し方: 番号を選び直す`];
  });
}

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

// 前の回との比較、直さない記録との照合、各印から、表示の名前と添える文を決める(一覧の形のファイルの description の「表示の決め方」)
export function displayOf(p) {
  if (p['直さない記録との照合'] === '別の決まりの指摘') return { label: OTHER, note: '' };
  if (p['直さない記録との照合'] === '直さないと決めた') return { label: '直さないと決めた', note: '' };
  const cmp = p['前の回との比較'];
  if (cmp === '新しく出た') return { label: p['直しで書き換えた行'] === true ? NEW_FIXED : NEW_OTHER, note: '' };
  if (cmp === '変わらない') return { label: '残っている', note: '' };
  if (cmp === '変わった') return { label: '残っている', note: CHANGED_NOTE };
  if (p['範囲の外'] === true) return { label: '範囲の外', note: '' };
  if (p['規則が消えた'] === true) return { label: '規則が消えた', note: '' };
  if (p['直した記録にある'] === true) return { label: '直った', note: '' };
  return { label: '残っている', note: NOT_FOUND_NOTE };
}

// 画面の選択に出せる(直すか直さないかを選べる)表示の名前
export const SELECTABLE_LABELS = new Set(['残っている', NEW_FIXED, NEW_OTHER]);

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

// SARIF の一覧の文字列を作る(2 つの空白の字下げ、末尾の改行)
export const sarifText = (sarif) => `${JSON.stringify(sarif, null, 2)}\n`;

// SARIF の基準の URI は末尾が / でなければならないので、/ をちょうど 1 つにする。
export const fileUriOf = (dir) => pathToFileURL(`${slash(dir).replace(/\/+$/, '')}/`).href;
