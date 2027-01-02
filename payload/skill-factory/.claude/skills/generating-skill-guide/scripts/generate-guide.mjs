#!/usr/bin/env node
// 目的: スキルのフォルダの SKILL.md、スクリプトの頭の説明、見本を作るコマンドの出力、assets/guide/ の表と認定.json から、人向けの案内 guide.html を作る。同じ入力からは、いつも 1 字も違わない HTML を作る。
// 引数: "<対象のスキルのフォルダ>" "<書く HTML のパス>" か、--check "<対象のスキルのフォルダ>"
// 読むもの: <対象のスキルのフォルダ> の SKILL.md、scripts/ の下のスクリプトの頭の説明、assets/guide/ の 構成.md と 認定.json、assets/手順の進め方/流れ.md、assets/e2e-layout.json、見本を作るコマンドがなく最終出力がチャットへの表示だけのときの samples/ の .txt。このスクリプトのスキルのフォルダの assets/ の CSS と JS と、references/認定.schema.json
// 書くもの: <書く HTML のパス>(--check のときは書かない)。見本を作るコマンドがあるときは、環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)。標準エラーには、終了コードが 2 のときは理由を、そのほかのときは、出力の例のカードにしなかった見本を「カードにしなかった見本: <スキルの名前> <見本のファイル名>」の形で 1 件 1 行で書く
// 終了コード: 0 は書けたか、--check で今の guide.html と同じ。1 は --check で今の guide.html がないか違う。2 は呼び出しの誤りか、入力の形が決まりに合わないか、スクリプトの頭に説明がないか、見本を作るコマンドが失敗した
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_LABEL = '見本を作るコマンド:';
const SAMPLE_HOLE = '<見本のフォルダ>';
// スキルの scripts/tests/見本/手順.json の順に見本を作る、共通のスクリプト
const SAMPLE_COMMON = '../共通/scripts/見本を作る.mjs';
const MARKS = [
  { name: '安全性', top: 'SAFETY', icon: '<path d="M38 49l8 8 16-17" stroke-width="4"/>', mean: '危ないものが含まれていません。書く前、上書きの前、消す前に聞き、想定の外では止まります。' },
  { name: '品質', top: 'QUALITY', icon: '<path d="M50 36l4 9 10 1-8 7 2 10-8-5-8 5 2-10-8-7 10-1z" stroke-width="2.5"/>', mean: '頼んだ人が承認した条件を満たす結果が出ます。' },
  { name: '動作確認', top: 'TESTED', icon: '<path d="M43 38v24l20-12z" stroke-width="3"/>', mean: '初めて読む AI が、最後まで動かせました。' },
];

// 並びを OS とロケールによらず決めるため、文字の符号の順で比べる。
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// HTML に入れる文字が、タグと属性の区切りとして読まれないように、記号を文字の参照に置き換える。
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// 表のパスの列はバッククォートで囲んで書くので、比べる前に、前後のバッククォートを外す。
const unTick = (s) => s.replace(/^`|`$/g, '');
// Markdown の記号(バッククォート、太字の **、リンクの [文](先)、表の \|)を除いて、人が読む文にする。
const plain = (s) => String(s).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').replace(/`/g, '').replace(/\\\|/g, '|');
// Windows で書いた改行(CRLF)のファイルでも同じ HTML を作るため、改行を LF にそろえて読む。
const readLf = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

class UsageError extends Error {}

function listFiles(dir, base = '') {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir).sort(byCode)) {
    if (name.startsWith('.')) continue;
    const full = path.join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (fs.statSync(full).isDirectory()) out.push(...listFiles(full, rel));
    else out.push(rel);
  }
  return out;
}

// SKILL.md を、フロントマター、題名、コードブロックの外の行に分ける。
function parseSkill(text) {
  // Windows で書いた改行(CRLF)のファイルでも同じ HTML を作るため、改行を LF にそろえる。
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const front = {};
  let i = 0;
  if (lines[0] === '---') {
    for (i = 1; i < lines.length && lines[i] !== '---'; i++) {
      // フロントマターの「<キー>: <値>」の行から、キーと値を取る。コロンのあとの空白は書き方の揺れなので除く。
      const m = lines[i].match(/^([A-Za-z_]+):\s*(.*)$/);
      if (m) front[m[1]] = plain(m[2].trim());
    }
    i++;
  }
  const body = [];
  let fence = '';
  for (; i < lines.length; i++) {
    const s = lines[i];
    // コードブロックの中の行を見出しと表として読まないため、3 つ以上のバッククォートで開いた行から、同じ並びの行までをコードブロックとする。
    if (!fence && /^(`{3,})/.test(s)) { fence = s.match(/^`+/)[0]; body.push({ s, code: true }); continue; }
    if (fence) { if (s === fence) fence = ''; body.push({ s, code: true }); continue; }
    body.push({ s, code: false });
  }
  // 題名は、「## 」でない最初の「# 」の見出しとし、ないときはフロントマターの name を使う。
  const title = plain((body.find((l) => !l.code && /^# [^#]/.test(l.s)) || { s: '# ' + (front.name || '') }).s.slice(2).trim());
  return { front, body, title };
}

// 見出しの下から、同じか上の段の次の見出しの手前までの行を返す。
function section(body, heading) {
  // 見出しの「#」の数を段とし、同じか上の段の見出しで章を閉じる。
  const level = heading.match(/^#+/)[0].length;
  const start = body.findIndex((l) => !l.code && l.s.trim() === heading);
  if (start < 0) return null;
  const out = [];
  for (let i = start + 1; i < body.length; i++) {
    // コードブロックの外の、「#」の並びと空白で始まる行だけを見出しとする。
    const m = !body[i].code && body[i].s.match(/^(#+) /);
    if (m && m[1].length <= level) break;
    out.push(body[i]);
  }
  return out;
}

function table(lines) {
  if (!lines) return [];
  // セルの中の「\|」は縦線の文字なので、前に「\」のない「|」だけで区切る。行の両端の「|」の外は空なので除き、2 行目の区切りの行は飛ばす。
  const rows = lines.filter((l) => !l.code && l.s.startsWith('|')).map((l) => l.s.split(/(?<!\\)\|/).slice(1, -1).map((c) => plain(c.trim())));
  if (rows.length < 2) return [];
  const head = rows[0];
  return rows.slice(2).map((r) => Object.fromEntries(head.map((h, k) => [h, r[k] ?? ''])));
}

function splitArgs(s) {
  const out = [];
  // 二重引用符で囲んだ部分を 1 つの引数とし、ほかを空白で区切る。シェルを通さずに渡すので、引用符は引数に残さない。
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(s))) out.push(m[1] !== undefined ? m[1] : m[2]);
  return out;
}

// 見本を作るコマンドの行を、SKILL.md の全文から読み取る。点検のスキル checking-skill-with-template も、この関数を import して同じ読み方で確かめる。
// 行は、コードブロックの外で「見本を作るコマンド: 」で始まる行とし、コードブロックの中の行は数えない。
// 戻り値は、{ ok: true, line: <行の番号(1 から)>, args: [<node のあとの引数>] } か、行がないときの { ok: true, line: null, args: null } か、{ ok: false, reason: '<文>' }。
export function findSampleCommand(skillMdText) {
  // Windows で書いた改行(CRLF)のファイルでも同じ HTML を作るため、改行を LF にそろえる。
  const lines = String(skillMdText).replace(/\r\n/g, '\n').split('\n');
  const found = [];
  let fence = '';
  lines.forEach((s, k) => {
    // コードブロックの中の行を見出しと表として読まないため、3 つ以上のバッククォートで開いた行から、同じ並びの行までをコードブロックとする。
    if (!fence && /^(`{3,})/.test(s)) { fence = s.match(/^`+/)[0]; return; }
    if (fence) { if (s === fence) fence = ''; return; }
    if (s.startsWith(`${SAMPLE_LABEL} `)) found.push({ s, line: k + 1 });
  });
  if (!found.length) return { ok: true, line: null, args: null };
  const form = `「${SAMPLE_LABEL} \`node scripts/<名前> "${SAMPLE_HOLE}"\`」の形`;
  if (found.length > 1) return { ok: false, reason: `${SAMPLE_LABEL} の行が ${found.length} 行ある(${found.map((x) => x.line).join('、')} 行目)。1 行だけにしてください。` };
  const { s, line } = found[0];
  const spans = [...s.matchAll(/`([^`]*)`/g)];
  // バッククォートの中を除いた文字に山かっこが残るときは、山かっこがコマンドの外にある。
  if (s.replace(/`[^`]*`/g, '').includes(SAMPLE_HOLE)) return { ok: false, reason: `${line} 行目の ${SAMPLE_HOLE} が、バッククォートの外にある。${form}にしてください。` };
  if (spans.length !== 1) return { ok: false, reason: `${line} 行目が、バッククォートで囲んだコマンドを 1 つだけ持つ形でない。${form}にしてください。` };
  const cmd = spans[0][1];
  const holes = cmd.split(SAMPLE_HOLE).length - 1;
  if (holes !== 1) return { ok: false, reason: `${line} 行目のコマンドが、${SAMPLE_HOLE} を ${holes} つ持つ。${form}にしてください。` };
  const args = splitArgs(cmd);
  // スキルのフォルダの外のスクリプトを動かさないため、node と scripts/ の下のパスか、共通の見本を作るスクリプトと、二重引用符で囲んだ見本のフォルダを持つ形だけを流す。パスに使えるのは、日本語を含む文字と数字と「.」「_」「/」「-」だけとし、空白とほかの記号は通さない。
  if (args[0] !== 'node' || (args[1] !== SAMPLE_COMMON && !/^scripts\/[\p{L}\p{M}\p{N}._/-]+$/u.test(args[1] || '')) || !cmd.includes(`"${SAMPLE_HOLE}"`)) {
    return { ok: false, reason: `${line} 行目のコマンドが、${form}でない。` };
  }
  return { ok: true, line, args: args.slice(1) };
}

// 見本を作るコマンドがなく、最終出力がチャットへの表示だけのスキルは、samples/ の .txt をチャットの見本とする。ほかのスキルの .txt は入力やフォルダの図のことがあるので、見本としない。
function chatSamples(skillDir, finals) {
  const dir = path.join(skillDir, 'samples');
  if (!finals.length || !finals.every((r) => plain(r['出力の種類']).startsWith('チャットへの表示')) || !fs.existsSync(dir)) return null;
  return fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).sort().map((f) => ({ rel: f, text: readLf(path.join(dir, f)), chat: true }));
}

// 見本を作るコマンドを、シェルを通さずに node で流し、書かれたファイルを集める。
function runSample(skillDir, skillText, finals) {
  const found = findSampleCommand(skillText);
  if (!found.ok) throw new UsageError(`SKILL.md の${found.reason}`);
  if (!found.args) return chatSamples(skillDir, finals);
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'skill-guide-sample-'));
  try {
    const real = found.args.map((a) => (a === SAMPLE_HOLE ? tmp : a));
    real[0] = path.join(skillDir, real[0]);
    try {
      execFileSync(process.execPath, real, { cwd: skillDir, stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (e) {
      throw new UsageError(`見本を作るコマンドが失敗した(${String(e.stderr || e.message).split('\n')[0]})。コマンドを単独で流して直してください。`);
    }
    return listFiles(tmp).map((rel) => {
      const buf = fs.readFileSync(path.join(tmp, rel));
      // 見本のスクリプトが実体のパス(macOS の /private/var/... など)を書いても、山かっこの名前に戻す。改行は、Windows で書いた見本でも同じ HTML を作るため、LF にそろえる。
      const text = buf.toString('utf8').replace(/\r\n/g, '\n').split(fs.realpathSync(tmp)).join(SAMPLE_HOLE).split(tmp).join(SAMPLE_HOLE);
      return { rel, text: buf.includes(0) ? null : text };
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// 表の行を、バッククォートの中の「|」で切らずに、生のままの列に分ける。
function rawCells(s) {
  const out = [];
  let cur = '';
  let tick = false;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (c === '\\' && s[k + 1] === '|') { cur += '|'; k++; continue; }
    if (c === '`') tick = !tick;
    if (c === '|' && !tick) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out.slice(1, -1);
}

// 表を、バッククォートを残したままの行の一覧にする。
function rawTable(lines) {
  const rows = (lines || []).filter((l) => !l.code && l.s.startsWith('|')).map((l) => rawCells(l.s));
  if (rows.length < 2) return [];
  const out = [];
  // 2 行目の区切りの行で表の始まりを見分け、1 つの章に 2 つ以上の表があっても、それぞれの見出しで読む。
  let head = null;
  for (let i = 0; i < rows.length; i++) {
    const sep = (r) => r && r.every((c) => /^:?-+:?$/.test(c));
    if (sep(rows[i + 1])) { head = rows[i].map(plain); i++; continue; }
    if (head) out.push(Object.fromEntries(head.map((h, k) => [h, rows[i][k] ?? ''])));
  }
  return out;
}

function steps(body) {
  const out = [];
  let cur = null;
  const phaseNames = {};
  for (const l of body) {
    if (l.code) continue;
    // step の見出し「### step <phase の番号>-<step の番号> <名前> [<種別>]」から、番号と名前と種別を取る。
    const m = l.s.match(/^### step ([0-9]+)-([0-9]+) (.*)$/);
    if (m) {
      const tag = (m[3].trim().match(/\s*\[([^\[\]]*)\]$/) || [])[1] || '';
      cur = { phase: m[1], num: `${m[1]}-${m[2]}`, name: plain(m[3].trim().replace(/\s*\[[^\[\]]*\]$/, '')), kind: tag };
      out.push(cur);
      continue;
    }
    const p = l.s.match(/^## phase ([0-9]+) (.*)$/);
    if (p) phaseNames[p[1]] = plain(p[2].trim());
    if (/^## /.test(l.s)) { cur = null; continue; }
    // 見出しに種別を持たない書き方の step は、情報の欄の「- 種別:」の行を読む。
    if (cur && /^- 種別:/.test(l.s)) cur.kind = cur.kind || plain(l.s.replace(/^- 種別:\s*/, ''));
  }
  // phase と step で書かないスキルは、「## 手順」の下の「### 手順 <番号> <名前>」を step として読み、1 つの段階にまとめる。
  if (!out.length) {
    for (const l of body) {
      const m = !l.code && l.s.match(/^### 手順 ([0-9]+) (.*)$/);
      if (!m) continue;
      const tag = (m[2].trim().match(/\s*\[([^\[\]]*)\]$/) || [])[1] || '';
      out.push({ phase: '1', num: m[1], name: plain(m[2].trim().replace(/\s*\[[^\[\]]*\]$/, '')), kind: tag });
      phaseNames['1'] = '手順';
    }
  }
  out.sort((a, b) => { const [x, y] = [a.num, b.num].map((n) => n.split('-').map(Number)); return x[0] - y[0] || x[1] - y[1]; });
  // 答えを待つ step は、種別が [ユーザー確認] の step と、見出しが「ユーザーに聞く」で終わる step。章 4 と章 6 は、この値だけを読むので、数がそろう。
  for (const st of out) st.confirm = st.kind.includes('ユーザー確認') || st.name.endsWith('ユーザーに聞く');
  return { list: out, phaseNames };
}

// フォルダの SQL は、1 本の「まとめ.sql」にまとめてあり、「-- ■ <名前>.sql」の行が、その名前の SQL の始まりになる。「…/まとめ.sql/<名前>.sql」の道から、まとめたファイルと、その部分の行を返す。
function sqlPart(file) {
  const box = path.dirname(file);
  if (path.basename(box) !== 'まとめ.sql' || !fs.existsSync(box)) return null;
  const lines = readLf(box).split('\n');
  const start = lines.indexOf(`-- ■ ${path.basename(file)}`);
  if (start < 0) return null;
  const next = lines.findIndex((l, i) => i > start && l.startsWith('-- ■ '));
  return lines.slice(start + 1, next < 0 ? undefined : next);
}

function scriptPurpose(file) {
  const lines = sqlPart(file) ?? readLf(file).split('\n');
  // 頭の説明の目的の行は、2 行目の「// 目的: <文>」。1 行目が「#!」の行でないファイルでは、1 行目にあってもよい。
  const m = ((/^\/\/ 目的: ./.test(lines[0]) ? lines[0] : lines[1]) || '').match(/^\/\/ 目的: (.+)$/);
  if (m) return plain(m[1].trim());
  if (!/\.sql$/.test(file)) return '';
  // .sql は、先頭に続く「-- 」の行のうち「-- 目的: <文>」の行、なければ最初の「-- <文>」の行。
  const start = lines.findIndex((l) => l.trim());
  const head = [];
  for (let i = start; i >= 0 && i < lines.length && lines[i].startsWith('--'); i++) head.push(lines[i].replace(/^--\s*/, '').trim());
  const own = head.find((l) => /^目的:\s*\S/.test(l));
  return plain(own ? own.replace(/^目的:\s*/, '') : head.find((l) => l) || '');
}

// 表「使用するスクリプト」の 1 行の、出す名前と役割を決める。役割が読めないときは空の文字を返す。
function scriptRow(r, skillDir) {
  const rel = unTick(r['パス']);
  // 「../共通/<パス>」は、スキルのフォルダの隣の 共通/ のファイルになる。
  const file = path.join(skillDir, rel);
  const role = /^(役割)?なし$/.test((r['役割'] ?? '').trim()) ? '' : (r['役割'] ?? '').trim();
  const stat = fs.existsSync(file) ? fs.statSync(file) : null;
  if (stat?.isFile() || sqlPart(file)) {
    // プログラムは「// 目的:」の行を必ず持つ決まりなので、表の役割の列で補わない。
    return { name: path.posix.basename(rel), purpose: scriptPurpose(file) || (/\.[cm]?js$/.test(rel) ? '' : role) };
  }
  // パスが 1 つだけの行で、そのファイルがないときは、書き間違いなので止める。
  if (!stat && /^[^\s、,()（）<>*]+\.[A-Za-z0-9]+$/.test(rel)) return { name: rel, purpose: '' };
  // フォルダ、<…> や * を持つパス、2 つ以上のパス、動作の名前を添えたパスは、ファイルが 1 つに決まらないので、表の役割の列を使う。出す名前は、パスごとに、前のフォルダを除く。
  return { name: rel.replace(/(?:[^\s/、()（）]+\/)+(?=[^\s/、()（）])/g, ''), purpose: role };
}

// 形のファイル(JSON Schema)のうち、認定の形が使う語だけを確かめる。合わないところの一覧を返す。
export function schemaErrors(value, schema, root = schema, at = '(最上位)') {
  if (schema.$ref) return schemaErrors(value, root.$defs[schema.$ref.replace('#/$defs/', '')], root, at);
  if (schema.anyOf) {
    const tries = schema.anyOf.map((s) => schemaErrors(value, s, root, at));
    return tries.some((t) => !t.length) ? [] : tries.sort((a, b) => a.length - b.length)[0];
  }
  if (schema.enum) return schema.enum.includes(value) ? [] : [`${at} は ${schema.enum.join('、')} のどれかにする`];
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (schema.type && ![].concat(schema.type).includes(type)) return [`${at} の型は ${[].concat(schema.type).join('か')} にする`];
  const out = [];
  if (type === 'string') {
    if (schema.minLength && value.length < schema.minLength) out.push(`${at} を空にしない`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${at} は形 ${schema.pattern} にする`);
  }
  if (type === 'array') {
    if (schema.minItems && value.length < schema.minItems) out.push(`${at} は ${schema.minItems} 件以上にする`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${at} は ${schema.maxItems} 件以下にする`);
    if (schema.items) value.forEach((v, i) => out.push(...schemaErrors(v, schema.items, root, `${at}[${i}]`)));
  }
  if (type === 'object') {
    for (const k of schema.required || []) if (!Object.hasOwn(value, k)) out.push(`${at} に ${k} がない`);
    for (const k of Object.keys(value)) {
      if (schema.properties && Object.hasOwn(schema.properties, k)) out.push(...schemaErrors(value[k], schema.properties[k], root, `${at}.${k}`));
      else if (schema.additionalProperties === false) out.push(`${at} に決まりにない欄 ${k} がある`);
    }
  }
  return out;
}

// 認定は、対象のスキルの assets/guide/認定.json から読むだけで、このスクリプトは中身を作らない。
function readMarks(skillDir) {
  const file = path.join(skillDir, 'assets', 'guide', '認定.json');
  if (!fs.existsSync(file)) return {};
  let value;
  try { value = JSON.parse(readLf(file)); } catch (e) { throw new UsageError(`${file} が JSON でない(${e.message})。直してください。`); }
  const errors = schemaErrors(value, JSON.parse(readLf(path.join(HERE, '..', 'references', '認定.schema.json'))));
  if (errors.length) throw new UsageError(`${file} の形が決まりに合わない(${errors.join('、')})。直してください。`);
  return value;
}

function markHtml(mark, i, data) {
  const ok = data?.['状態'] === '確認済み';
  const lines = data?.['根拠'] || [];
  // 確認済みでないマークには、VERIFIED の文字を出さない。
  const svg = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47"/><circle cx="50" cy="50" r="28"/><path id="up${i}" d="M15 50a35 35 0 0 1 70 0" stroke="none"/><path id="dn${i}" d="M8 50a42 42 0 0 0 84 0" stroke="none"/><text text-anchor="middle"><textPath href="#up${i}" startOffset="50%">${mark.top}</textPath></text>${ok ? `<text text-anchor="middle"><textPath href="#dn${i}" startOffset="50%">VERIFIED</textPath></text>` : ''}${mark.icon}</svg>`;
  return `<div class="mark${ok ? '' : ' off'}"><button type="button" aria-expanded="false" aria-controls="pop${i}">${svg}<span>${mark.name}</span><span class="state">${ok ? '確認済み' : '未確認'}</span></button><div class="pop" id="pop${i}" role="region" aria-label="${mark.name}の認定" hidden><h2>${mark.name}の認定</h2><p>${ok ? mark.mean : 'まだ確かめていません。'}</p>${lines.length ? `<ul>${lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div></div>`;
}

const NONE = '<p>なし</p>';
const table2 = (head, rows) => (rows.length ? `<table class="so-table tbl"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : NONE);

// 1. 依頼の例は、章「## 使い方の例」の依頼の文(コードブロックの中の行と、外のかぎかっこの文)と、description の「発動する場面は」の文のかぎかっこの文。
const quoted = (s) => [...s.matchAll(/「([^「」]*(?:「[^「」]*」[^「」]*)*)」/g)].map((m) => m[1]);

function askChapter(body, desc) {
  // 章「## 使い方の例」の文は、パスと選択肢を含めて、書いてあるとおりに出すので、Markdown の記号を除かない。
  // コードブロックの中の「<項目>: <値>」だけの行は、前の行の依頼の続きなので、同じ枠に改行を保って入れる。
  const use = [];
  let last = -1;
  for (const l of section(body, '## 使い方の例') || []) {
    if (!l.code) { use.push(...quoted(l.s)); last = -1; continue; }
    const s = l.s.trim();
    if (/^`{3,}/.test(s) || !s) { last = -1; continue; }
    if (last >= 0 && /^[^。:：\s]{1,20}[:：] /.test(s)) use[last] += `\n${s}`;
    else last = use.push(s) - 1;
  }
  const i = desc.indexOf('発動する場面は');
  const j = desc.indexOf('発動しない場面は');
  // 使い方の例の依頼の文が 1 つもないときだけ、description の文を出す。
  const all = use.length ? use : quoted(i < 0 ? '' : desc.slice(i, j > i ? j : undefined));
  // 比べるときだけ、前後の空白と末尾の「。」を除く。出す文は、書いてあるとおりにする。
  const key = (a) => a.trim().replace(/。+$/, '').trim();
  const seen = new Map();
  for (const a of all) if (!seen.has(key(a))) seen.set(key(a), a);
  const asks = [...seen.values()];
  return asks.length ? asks.map((a) => `<div class="ask">${esc(a)}</div>`).join('') : NONE;
}

// 2. 出力の例。見本の種類は、最終出力の表の列「名前」と列「出力の種類」、拡張子の順で決め、決まらないときは部品の detect に任せる。
function sampleKind(x, row) {
  if (row && row['出力の種類'].startsWith('チャットへの表示')) return 'chat';
  if (row && plain(row['出力の種類']) === 'フォルダ') return 'folder';
  if (/\.html?$/.test(x.rel)) return 'html';
  if (/\.md$/.test(x.rel)) return 'md';
  if (/\.json$/.test(x.rel)) return 'json';
  return undefined;
}

// カードの説明は、最終出力の表の「見分け方」のパスのファイル名が、見本のファイル名と合う行の「名前」。パスの <…> と「*」はどんな語にも合い、2 行以上が合うときは、決まった文字がいちばん多い行にする。
function rowByFileName(finals, base) {
  const hits = [];
  for (const r of finals) {
    for (const m of r['見分け方'].matchAll(/`([^`]+)`/g)) {
      const last = m[1].split('/').pop();
      // パスの「*」も、<…> と同じく、どんな語にも合う欄とする。
      const fixed = last.split(/<[^<>]*>|\*/);
      // ファイル名が <…> だけのパスは、どの見本にも合うので使わない。
      if (!last || !fixed.join('').replace(/\.[A-Za-z0-9.]*$/, '')) continue;
      if (new RegExp(`^${fixed.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`).test(base)) hits.push({ r, n: fixed.join('').length });
    }
  }
  return hits.sort((a, b) => b.n - a.n)[0]?.r;
}

// パスのファイル名が <…> の欄を持つ行のうち、見本のファイル名が欄より前の文字で始まり、拡張子が同じ行。欄より前に文字がないパスは、どの見本にも合うので使わない。
function rowsByPrefix(finals, base) {
  return finals.filter((r) => [...r['見分け方'].matchAll(/`([^`]+)`/g)].some((m) => {
    const last = m[1].split('/').pop();
    const hole = last.search(/<[^<>]*>/);
    if (hole < 0) return false;
    const head = last.slice(0, hole).replace(/[-_]+$/, '');
    return head !== '' && base.startsWith(head) && path.posix.extname(base) === path.posix.extname(last);
  }));
}

// カードの説明に出す「名前」は、末尾の丸かっこ(半角と全角)と、その中の文字を除く。途中の丸かっこは残す。
function trimParen(name) {
  let s = name.trim();
  while (/[)）]$/.test(s)) {
    let depth = 0;
    let k = s.length - 1;
    for (; k >= 0; k--) {
      if (/[)）]/.test(s[k])) depth++;
      else if (/[(（]/.test(s[k]) && --depth === 0) break;
    }
    if (k < 0) break;
    s = s.slice(0, k).trim();
  }
  return s;
}

// カードの説明にする行は、ファイル名が合う行、<…> より前の文字が合う行、名前が合うチャットの行、ただ 1 つの成果物の表示の行の順に決める。2 行以上が合う決め方は飛ばす。
function describingRow(finals, base, kind) {
  const only = (rows) => (rows.length === 1 ? rows[0] : undefined);
  const stem = base.replace(/\.[^.]*$/, '');
  const chat = kind === 'chat';
  return rowByFileName(finals, base)
    ?? only(rowsByPrefix(finals, base))
    ?? (chat ? only(finals.filter((r) => plain(r['出力の種類']).startsWith('チャットへの表示') && plain(r['名前']).includes(stem))) : undefined)
    ?? (chat ? only(finals.filter((r) => plain(r['出力の種類']) === 'チャットへの表示(成果物の表示)')) : undefined);
}

// 見本のファイル名から、パスか名前が合う最終出力の行を決める。合う行がない .txt は、名前か見分け方にファイルの名前を持つチャットの表示の行に当てる。
function namedRow(finals, base) {
  const stem = base.replace(/\.[^.]*$/, '');
  return rowByFileName(finals, base) ?? finals.find((r) => plain(r['名前']) === stem)
    ?? (base.endsWith('.txt') ? finals.find((r) => r['出力の種類'].startsWith('チャットへの表示') && `${r['名前']} ${r['見分け方']}`.includes(stem)) : undefined);
}

// 必ず出すチャットの成果物の行のうち、見本がないものの名前を返す。最終出力の表がないスキルでは null を返す。
// 見本は、samples/ のファイルと、guide.html に埋め込んだ見本の名前で探す。見本を作るコマンドは流さないので、前提ツールのない公開先でも同じ結果になる。
// ただ 1 つのチャットの行に当てる決め方は使わない。samples/ の .txt には、JSON やフォルダの図もあり、チャットの見本がないことを見落とすため。
export function chatRowsWithoutSample(dirArg) {
  const dir = path.resolve(dirArg);
  const finals = rawTable(section(parseSkill(readLf(path.join(dir, 'SKILL.md'))).body, '### 最終出力'));
  if (!finals.length) return null;
  const folder = path.join(dir, 'samples');
  const guide = path.join(dir, 'guide.html');
  const embedded = fs.existsSync(guide) ? /<script type="application\/json" id="smpdata">(.*?)<\/script>/s.exec(fs.readFileSync(guide, 'utf8')) : null;
  const names = [...(fs.existsSync(folder) ? fs.readdirSync(folder) : []), ...(embedded ? JSON.parse(embedded[1]).map((x) => path.posix.basename(x.rel)) : [])].map((n) => n.normalize('NFC'));
  const covered = new Set(names.filter((n) => n.endsWith('.txt')).map((n) => namedRow(finals, n)));
  return finals.filter((r) => plain(r['出力の種類']) === 'チャットへの表示(成果物の表示)' && plain(r['0 件でもよいか'] ?? '').startsWith('いいえ') && !covered.has(r)).map((r) => plain(r['名前']));
}

// チャットでない見本は、説明の行が決まるものだけをカードにする。決まらない見本は、見本を作るときに置いた入力のファイルとみなし、skipped に入れる。
function sampleChapter(samples, finals) {
  const data = [];
  const skipped = [];
  const cards = (samples || []).flatMap((x) => {
    const base = path.posix.basename(x.rel);
    const kind = x.text === null ? undefined : x.chat ? 'chat' : sampleKind(x, namedRow(finals, base));
    const label = kind === 'chat' ? 'チャット' : kind === 'html' ? 'HTML' : 'ファイル';
    const described = describingRow(finals, base, kind);
    if (kind !== 'chat' && !described) { skipped.push(x.rel); return []; }
    const note = described ? trimParen(plain(described['名前'])) : '';
    const text = note ? `<p>${esc(note)}</p>` : '';
    const button = x.text === null ? '<p class="note">文字でないファイルなので、中身は出しません。</p>' : `<button type="button" class="so-btn" data-sample="${data.push({ rel: x.rel, kind, text: x.text }) - 1}">見本を見る</button>`;
    return `<div class="so-card" data-so-keep><span class="so-tag kind">${label}</span><span class="fname">${esc(x.rel)}</span>${text}${button}</div>`;
  });
  return { html: cards.length ? `<div class="cards">${cards.join('')}</div>` : NONE, data: data.length ? data : null, skipped };
}

// 3. 事前に必要なものは、前提ツールの区分「前提」の行、開始時の入力の必須で入力の種類が「既存のファイル」の行、スキルごとのツールの個数。
const HOW = { '既存のファイル': '先に用意しておく', 'ユーザーのチャット入力': '依頼の文に書く', 'コマンドの結果': 'スキルが自分で調べる' };

function needChapter(body) {
  const tools = rawTable(section(body, '## 前提ツール')).filter((r) => r['区分'] && r['ツール']);
  const base = tools.filter((r) => plain(r['区分']) === '前提').map((r) => plain(r['ツール']));
  const own = tools.filter((r) => plain(r['区分']) === 'スキルごとのツール').length;
  const rows = [];
  if (base.length) rows.push([esc(base.join(' と ')), '先に入れておく']);
  for (const r of rawTable(section(body, '### 開始時の入力')).filter((r) => plain(r['必須か任意か'] ?? '') === '必須')) {
    const kind = plain(r['入力の種類']);
    if (!Object.hasOwn(HOW, kind)) throw new UsageError(`開始時の入力の「${plain(r['項目'])}」の入力の種類「${kind}」に、出す文がない。${Object.keys(HOW).join('、')}のどれかにしてください。`);
    // 依頼の文に書く値と、スキルが自分で調べる値は、使う前に用意するものではないので出さない。
    if (kind === '既存のファイル') rows.push([esc(plain(r['項目'])), HOW[kind]]);
  }
  if (own) rows.push([`スキルごとのツール ${own} 個`, '初回にスキルが聞いてから入れる']);
  return rows.length ? `<table class="so-table tbl"><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : NONE;
}

// 4. 確認されることは、種別が [ユーザー確認] の step と、見出しが「ユーザーに聞く」で終わる step。「何を見て決めるか」は、構成.md の表「確認の決め方」があるときだけ出す。
function confirmChapter(stepList, decide) {
  const asks = stepList.filter((s) => s.confirm);
  const head = decide.length ? ['確認されること', '何を見て決めるか'] : ['確認されること'];
  const rows = asks.map((s) => {
    const row = [esc(s.name)];
    if (decide.length) row.push(esc(plain((decide.find((d) => plain(d['step']).replace(/^step /, '') === s.num) || {})['何を見て決めるか'] || '')));
    return row;
  });
  return { count: asks.length, html: table2(head, rows) };
}

// 5. 実行後に残るファイル。最終出力の表の、ファイルとフォルダの行を 1 行も落とさずに出す。
function leftFiles(body) {
  const rows = rawTable(section(body, '### 最終出力')).filter((r) => /^(ファイル|フォルダ)/.test(plain(r['出力の種類']))).map((r) => ({
    kind: plain(r['出力の種類']),
    name: plain(r['名前']),
    place: (r['見分け方'].match(/`([^`]+)`/) || [])[1],
    cond: plain((r['見分け方'].match(/^([^。`]*とき)だけ。/) || [])[1] || ''),
  }));
  // 条件を持つフォルダの下に書くファイルは、そのフォルダと同じときにだけ残る。重なるときは、パスが長いフォルダの条件を使う。
  const folders = rows.filter((r) => r.kind.startsWith('フォルダ') && r.cond && r.place).sort((a, b) => b.place.length - a.place.length);
  return table2(['いつ', '名前', '場所'], rows.map((r) => {
    const above = r.place ? folders.find((d) => r.place.startsWith(d.place)) : undefined;
    const when = r.name === 'ツールのフォルダ' ? '初回だけ' : r.cond || above?.cond || '毎回';
    return [esc(when), esc(r.name), r.place ? `<code>${esc(r.place)}</code>` : ''];
  }));
}

// e2e/ の決まりの定義のうち、このスキルが扱う置き場だけを木の形にする。定義にないスキルは null。
export function e2eTree(layout, skill) {
  const used = (p) => ['create', 'read', 'rewrite', 'delete'].some((k) => p[k].includes(skill));
  let places = layout.places.filter(used);
  // 下の置き場を持つフォルダの行は、下の行が同じことを言うので出さない。
  places = places.filter((p) => !(p.path.endsWith('/') && places.some((q) => q !== p && q.path.startsWith(p.path))));
  if (!places.length) return null;
  const items = places.map((p, i) => {
    const has = (k) => p[k].includes(skill);
    const write = has('create') || has('rewrite');
    const verb = has('delete') ? (write ? '書いて消す' : '消す') : [has('read') && '読む', write && '書く'].filter(Boolean).join('、');
    return `<li><code>${i === places.length - 1 ? '└── ' : '├── '}${esc(p.path)}</code><strong>${verb}</strong><span>${esc(p.what)}</span></li>`;
  });
  return `<div class="tree"><code>e2e/</code><ul>${items.join('')}</ul></div>`;
}

function placeChapter(body, skillDir, name) {
  // 定義は、スキルのフォルダか、隣の 共通/ が持つ。共通/ の定義は全スキルから見えるので、扱う置き場がないスキルでは、木を出さない(e2eTree が null を返す)。
  const file = [skillDir, path.join(skillDir, '..', '共通')].map((d) => path.join(d, 'assets', 'e2e-layout.json')).find((f) => fs.existsSync(f));
  const tree = file ? e2eTree(JSON.parse(readLf(file)), name) : null;
  return `<h3>実行後に残るファイル</h3>${leftFiles(body)}<p class="note">作業用のファイルは、終わる前にスキルが消します。</p>${tree ? `<h3>e2e フォルダの使用箇所</h3><p class="note">このスキルが読む場所と書く場所です。ここにない場所は触りません。</p>${tree}` : ''}`;
}

// 6. 処理の流れ。
function flowChapter(body, stepList, phaseNames) {
  if (!stepList.length) return NONE;
  const flow = table(section(body, '### 流れ'));
  const phases = [...new Set(stepList.map((s) => s.phase))];
  const blocks = phases.map((p) => {
    const name = (flow.find((r) => r['phase'] === p) || {})['名前'] || phaseNames[p] || '';
    const items = stepList.filter((s) => s.phase === p).map((s) => `<li><span class="num">${s.num}</span><span>${esc(s.name)}</span>${s.confirm ? '<span class="confirm">確認</span>' : '<span></span>'}</li>`);
    return `<div class="phase"><h3>${p}. ${esc(name)}</h3><ol>${items.join('')}</ol></div>`;
  });
  return `<p class="note">${phases.length} つの段階、${stepList.length} 個の手順で動きます。「確認」と書いた手順で、使う人の答えを待ちます。</p>${blocks.join('')}`;
}

// 7. 使う step を持つスクリプトだけを出す。役割が読めない行があるときは、案内を作らない。
function scriptChapter(body, skillDir) {
  const rows = table(section(body, '## 使用するスクリプト')).filter((r) => r['使う step'] && !r['使う step'].startsWith('なし'));
  const missing = [];
  const out = rows.map((r) => {
    const rel = unTick(r['パス']);
    const { name, purpose } = scriptRow(r, skillDir);
    if (!purpose) missing.push(rel);
    return [`<code>${esc(name)}</code>`, esc(purpose), esc(r['使う step'].replace(/[(（][^)）]*[)）]/g, ''))];
  });
  if (missing.length) throw new UsageError(`スクリプトの頭に「// 目的:」の行がない(またはファイルがない): ${missing.join('、')}。行を追加してから、もう一度実行してください。.sql は先頭の「-- 」の行、ほかの種類のファイルとフォルダは、表の列「役割」でも読めます。`);
  return table2(['スクリプト', '役割', '使う手順'], out).replace('so-table tbl', 'so-table tbl scripts');
}

// このスキルの assets/ の部品を読む。改行を LF にそろえて、どの OS でも同じ guide.html を作る。
const asset = (f) => readLf(path.join(HERE, '..', 'assets', f));

// skipped は、カードにしなかった見本を呼び出し元に返す配列。案内を作れたときだけ標準エラーに出すので、ここでは出さない。
export function generate(dirArg, skipped = []) {
  // 見本を作るコマンドは対象のスキルのフォルダで流すので、相対パスで渡されても場所が変わらない絶対パスにする。
  const skillDir = path.resolve(dirArg);
  const skillPath = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillPath)) throw new UsageError(`${skillPath} がない。SKILL.md があるフォルダを渡してください。`);
  // 人向けにだけ使う表(assets/guide/構成.md)と、手順の進め方の step(assets/手順の進め方/流れ.md)は、SKILL.md の外に置くので、あるときは後ろにつないで読む。
  const extras = ['assets/guide/構成.md', 'assets/手順の進め方/流れ.md'].map((f) => path.join(skillDir, f)).filter((f) => fs.existsSync(f));
  const skillText = [fs.readFileSync(skillPath, 'utf8'), ...extras.map((f) => fs.readFileSync(f, 'utf8').replace(/^# .*\n/, ''))].join('\n');
  const skill = parseSkill(skillText);
  const name = skill.front.name || path.basename(skillDir);
  const desc = skill.front.description || '';
  const purpose = plain((skill.body.find((l) => !l.code && /^- 目的:/.test(l.s)) || { s: '' }).s.replace(/^- 目的:\s*/, ''));
  const { list: stepList, phaseNames } = steps(skill.body);
  const certs = readMarks(skillDir);
  const finals = rawTable(section(skill.body, '### 最終出力'));
  const scripts = scriptChapter(skill.body, skillDir);
  const samples = sampleChapter(runSample(skillDir, skillText, finals), finals);
  skipped.push(...samples.skipped.map((rel) => `カードにしなかった見本: ${name} ${rel}`));
  const confirm = confirmChapter(stepList, rawTable(section(skill.body, '### 確認の決め方')));
  const chapters = [
    ['依頼の例', askChapter(skill.body, desc)],
    ['出力の例', samples.html],
    ['事前に必要なもの', needChapter(skill.body)],
    [confirm.count ? `実行中に確認されること(最大 ${confirm.count} 回)` : '実行中に確認されること', confirm.html],
    ['読み書きする場所', placeChapter(skill.body, skillDir, name)],
    ['処理の流れ', flowChapter(skill.body, stepList, phaseNames)],
    ['スクリプトの一覧', scripts],
  ];
  const secs = chapters.map(([t, h], i) => `<section class="chapter"><h2>${i + 1}. ${esc(t)}</h2>\n${h}\n</section>`).join('\n');
  const marks = MARKS.map((m, i) => markHtml(m, i, certs[m.name])).join('');
  // JSON を script の中に置くので、中の「</script>」で閉じたと読まれないよう、「<」を \u003c にする。
  const sampleParts = samples.data
    ? `<div id="modal" hidden><div class="box" role="dialog" aria-modal="true" aria-labelledby="mt"><div class="mhead"><span class="fname" id="mt"></span><button type="button" class="so-btn" id="mx">閉じる</button></div><div id="mb"></div></div></div>\n<script type="application/json" id="smpdata">${JSON.stringify(samples.data).replace(/</g, '\\u003c')}</script>\n<script>${asset('sample-viewer.js')}</script>\n`
    : '';
  const styles = [asset('skill-output.css'), asset('guide.css'), ...(samples.data ? [asset('sample-viewer.css')] : [])].map((c) => `<style>${c}</style>`).join('');
  return `<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(skill.title)}の案内</title>\n${styles}<script>${asset('skill-output-theme.js')}</script></head><body>\n<main class="page"><div class="paper">\n<header class="head"><div class="head-text"><p class="skillname">skill名: <span class="so-code">${esc(name)}</span></p><h1>${esc(skill.title)}</h1><p class="purpose">${esc(purpose)}</p></div><div class="marks">${marks}</div></header>\n${secs}\n</div></main>\n${sampleParts}<script>${asset('guide.js')}</script>\n</body></html>\n`;
}

export function main(argv) {
  const skipped = [];
  const report = () => skipped.forEach((line) => console.error(line));
  try {
    if (argv[0] === '--check' && argv.length === 2) {
      const want = generate(argv[1], skipped);
      report();
      const target = path.join(argv[1], 'guide.html');
      if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === want) return 0;
      console.error(`${target} が、作り直した guide.html と 1 字も違わない状態でない。スキル generating-skill-guide で作り直してください。`);
      return 1;
    }
    if (argv.length !== 2 || argv[0].startsWith('--')) {
      throw new UsageError('使い方: node scripts/generate-guide.mjs "<対象のスキルのフォルダ>" "<書く HTML のパス>" か、node scripts/generate-guide.mjs --check "<対象のスキルのフォルダ>"');
    }
    const html = generate(argv[0], skipped);
    fs.mkdirSync(path.dirname(path.resolve(argv[1])), { recursive: true });
    fs.writeFileSync(argv[1], html);
    report();
    console.log(`OK ${argv[1]}`);
    return 0;
  } catch (e) {
    console.error(`理由: ${e instanceof UsageError ? e.message.replace(/。$/, '') : `guide.html を作れない(${e.message})`}。\nユーザーが次にすること: 理由の行が指す箇所を直し、対象のスキルのフォルダに書けるかを確かめてから、もう一度実行する。`);
    return 2;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
