#!/usr/bin/env node
// 目的: スキルのフォルダの SKILL.md、スクリプトの頭の説明、見本を作るコマンドの出力、assets/guide/ の断片から、人向けの案内 guide.html を作る。同じ入力からは、いつも 1 字も違わない HTML を作る。
// 引数: "<対象のスキルのフォルダ>" "<書く HTML のパス>" か、--check "<対象のスキルのフォルダ>"
// 読むもの: <対象のスキルのフォルダ> の SKILL.md、scripts/ の下のスクリプトの頭の説明、assets/guide/ の下の .html、ファイルの一覧。見本の章を持つときは、このスクリプトのスキルのフォルダの assets/sample-viewer.css と assets/sample-viewer.js(見本の表示の部品。guide.html に埋め込む)
// 書くもの: <書く HTML のパス>(--check のときは書かない)。見本を作るコマンドがあるときは、環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 は書けたか、--check で今の guide.html と同じ。1 は --check で今の guide.html がないか違う。2 は呼び出しの誤りか、SKILL.md を読めないか、見本を作るコマンドが失敗した
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HEADER_LABELS = ['目的', '引数', '読むもの', '書くもの', '終了コード'];
const SAMPLE_LABEL = '見本を作るコマンド:';
const SAMPLE_HOLE = '<見本のフォルダ>';
const BRANCHES = ['一言で', '入力', '出力', 'フロー', 'リファレンス', 'スクリプト'];
// 直下のこれらは、スキルの中身でないので、案内に入れない。tests/、構成の案.md、依頼の一覧.md は作業のフォルダの成果物(規約集 skill-writing-rule の規則「guide.html と見本を作るコマンド」)、guide.html は書く先の案内そのもの、残りはライセンスのファイルである。
// 入れると、テスト計画書を書いたときや正本に移したときと、guide.html を初めて書いたときに、同じスキルの guide.html が変わる。
const NOT_SKILL = ['tests', '構成の案.md', '依頼の一覧.md', 'guide.html',
  'LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENSE.rst', 'LICENCE', 'LICENCE.txt', 'COPYING', 'COPYING.txt'];

// 並びを OS とロケールによらず決めるため、文字の符号の順で比べる。
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// HTML に入れる文字が、タグと属性の区切りとして読まれないように、記号を文字の参照に置き換える。
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// 表のパスの列はバッククォートで囲んで書くので、ファイルの一覧のパスと比べる前に、前後のバッククォートを外す。
const unTick = (s) => s.replace(/^`|`$/g, '');
// SKILL.md とスクリプトの頭から取った文は、Markdown の記号(バッククォート、太字の **、リンクの [文](先)、表の \|)を除いて、人が読む文にする。
const plain = (s) => String(s).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').replace(/`/g, '').replace(/\\\|/g, '|');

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

function steps(body) {
  const out = [];
  let cur = null;
  for (const l of body) {
    if (l.code) { if (cur) cur.lines.push(l); continue; }
    // step の見出し「### step <phase の番号>-<step の番号> <名前>」から、2 つの番号と名前を取る。
    const m = l.s.match(/^### step ([0-9]+)-([0-9]+) (.*)$/);
    if (m) { cur = { phase: m[1], num: `${m[1]}-${m[2]}`, name: plain(m[3].trim()), lines: [] }; out.push(cur); continue; }
    // phase の見出し(「## 」)で、いまの step の行の集まりを閉じる。
    if (/^## /.test(l.s)) { cur = null; continue; }
    if (cur) cur.lines.push(l);
  }
  for (const st of out) {
    // 情報の欄の「- 種別:」の行の値を、マインドマップの step の枠の説明に使う。
    const kind = st.lines.find((l) => !l.code && /^- 種別:/.test(l.s));
    st.kind = kind ? plain(kind.s.replace(/^- 種別:\s*/, '')) : '';
    st.stops = [];
    st.lines.forEach((l, k) => {
      // 中止の段落は、「理由:」の行と、その 2 行以内の「ユーザーが次にすること:」の行の組なので、その組を止まる所の一覧に入れる。全スキル共通の決まりの表示の書式の「- 」付きの形も受け付ける。
      if (l.code || !/^(- )?理由: /.test(l.s)) return;
      const next = st.lines.slice(k + 1, k + 3).find((x) => /^(- )?ユーザーが次にすること: /.test(x.s));
      st.stops.push({ why: plain(l.s.replace(/^(- )?理由: /, '')), next: next ? plain(next.s.replace(/^(- )?ユーザーが次にすること: /, '')) : '' });
    });
    // 聞き取りの step は、ユーザーに見せる文面の最初の行が「ユーザーへの聞き取り。」なので、その行で見分ける。
    st.asks = st.lines.some((l) => !l.code && /^ユーザーへの聞き取り。/.test(l.s));
  }
  return out;
}

function scriptHeader(file) {
  // Windows で書いた改行(CRLF)のファイルでも同じ HTML を作るため、改行を LF にそろえる。
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const h = {};
  for (const [k, label] of HEADER_LABELS.entries()) {
    // 頭の説明は、2 行目から決まった見出しの順に「// <見出し>: <値>」の形で並ぶので、見出しごとに決まった 1 行だけを読む。
    const m = (lines[k + 1] || '').match(new RegExp(`^// ${label}: (.+)$`));
    h[label] = m ? plain(m[1].trim()) : '';
  }
  return h;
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
  // スキルのフォルダの外のスクリプトを動かさないため、node と scripts/ の下のパスと、二重引用符で囲んだ見本のフォルダを持つ形だけを流す。
  if (args[0] !== 'node' || !/^scripts\/[A-Za-z0-9._/-]+$/.test(args[1] || '') || !cmd.includes(`"${SAMPLE_HOLE}"`)) {
    return { ok: false, reason: `${line} 行目のコマンドが、${form}でない。` };
  }
  return { ok: true, line, args: args.slice(1) };
}

// 見本を作るコマンドを、シェルを通さずに node で流し、書かれたファイルを集める。
function runSample(skillDir, skillText) {
  const found = findSampleCommand(skillText);
  if (!found.ok) throw new UsageError(`SKILL.md の${found.reason}`);
  if (!found.args) return null;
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

function node(n, s, t, k = []) { return { n, s: s || '', t: t || '', k }; }

function buildTree(skill, files, refRows, scriptRows, headers, stepList) {
  const { front, body, title } = skill;
  const desc = front.description || '';
  // 目的の行は「- 目的: 」で始まるので、その語を除いた値を取る。
  const purpose = plain((body.find((l) => !l.code && /^- 目的:/.test(l.s)) || { s: '' }).s.replace(/^- 目的:\s*/, ''));
  const iUse = desc.indexOf('発動する場面は');
  const iNot = desc.indexOf('発動しない場面は');
  const what = iUse > 0 ? desc.slice(0, iUse).trim() : desc;
  const one = [node('何をするか', what), node('目的', purpose)];
  if (iUse >= 0) one.push(node('発動する場面', desc.slice(iUse, iNot > iUse ? iNot : undefined).trim()));
  if (iNot >= 0) one.push(node('発動しない場面', desc.slice(iNot).trim()));
  const none = [node('なし', '', 'none')];
  const inputs = table(section(body, '### 開始時の入力')).map((r) => node(r['項目'], [r['必須か任意か'], r['入力の種類'], r['受け取り方']].filter(Boolean).join('。')));
  const outputs = table(section(body, '### 最終出力')).map((r) => node(r['名前'], [r['出力の種類'], r['見分け方']].filter(Boolean).join('。')));
  const phases = table(section(body, '### 流れ')).map((r) => node(`phase ${r['phase']} ${r['名前']}`, r['step'] ? `step ${r['step']}` : '', 'phase',
    stepList.filter((st) => st.phase === r['phase']).map((st) => node(`step ${st.num} ${st.name}`, st.kind))));
  const refs = files.filter((f) => f.startsWith('references/')).map((f) => {
    const rows = refRows.filter((r) => unTick(r['パス']) === f);
    return node(f.slice('references/'.length), rows.map((r) => [r['章'], r['内容'], r['使う step'] && `step ${r['使う step']}`].filter(Boolean).join('。')).join(' / '), 'file');
  });
  const scriptFiles = files.filter((f) => f.startsWith('scripts/'));
  const mains = scriptFiles.filter((f) => !f.startsWith('scripts/tests/'));
  const tests = scriptFiles.filter((f) => f.startsWith('scripts/tests/'));
  const scripts = mains.map((f) => {
    // テストのファイル名はスクリプトの名前を持つので、拡張子を除いた名前で、スクリプトとテストを結ぶ。
    const base = path.basename(f).replace(/\.[^.]+$/, '');
    const use = scriptRows.filter((r) => unTick(r['パス']) === f).map((r) => r['使う step']).filter(Boolean);
    const kids = tests.filter((t) => path.basename(t).includes(base)).map((t) => node(t.slice('scripts/'.length), (headers[t] || {})['目的'], 'file'));
    return node(f.slice('scripts/'.length), [(headers[f] || {})['目的'], use.length && `step ${use.join('、')}`].filter(Boolean).join('。'), 'file', kids);
  });
  // どのスクリプトの名前も持たないテストは、スクリプトの枠の下に入らないので、別の枠として追加する。
  const lonely = tests.filter((t) => !mains.some((f) => path.basename(t).includes(path.basename(f).replace(/\.[^.]+$/, ''))));
  scripts.push(...lonely.map((t) => node(t.slice('scripts/'.length), (headers[t] || {})['目的'], 'file')));
  const others = files.filter((f) => f !== 'SKILL.md' && f !== 'guide.html' && !f.startsWith('references/') && !f.startsWith('scripts/'));
  const kids = [
    node(BRANCHES[0], '', 'branch', one),
    node(BRANCHES[1], '', 'branch', inputs.length ? inputs : none),
    node(BRANCHES[2], '', 'branch', outputs.length ? outputs : none),
    node(BRANCHES[3], '', 'branch', phases.length ? phases : none),
    node(BRANCHES[4], '', 'branch', refs.length ? refs : none),
    node(BRANCHES[5], '', 'branch', scripts.length ? scripts : none),
  ];
  if (others.length) kids.push(node('ほかのファイル', '', 'branch', others.map((f) => node(f, '', 'file'))));
  return node(front.name || title, title, 'skill', kids);
}

function list(items) {
  return items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '<p>なし</p>';
}

// 権限の形の山かっこのうち、使う人が 1 つの絶対パスに置き換えられるものは、切らずに残す。
const KEPT_HOLES = {
  '<SKILL.md があるフォルダ>': '&lt;SKILL.md があるフォルダ&gt; は、このスキルの SKILL.md があるフォルダの絶対パスに置き換える。',
  '<ツールのフォルダのパス>': '&lt;ツールのフォルダのパス&gt; は、このスキルのツールのフォルダの絶対パスに置き換える。',
};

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

const ticks = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());

// コマンド 1 つを権限の形にする。残す山かっこのほかの最初の山かっこの手前までを前方一致の形にし、山かっこがなければコマンド全体の形にする。
// ツールの名前とオプションだけの広い形(node、node -e、node " など)は、どのコマンドも動かせるので出さない。
function permissionOf(cmd) {
  let cut = -1;
  for (let k = cmd.indexOf('<'); k >= 0; k = cmd.indexOf('<', k + 1)) {
    const kept = Object.keys(KEPT_HOLES).find((h) => cmd.startsWith(h, k));
    if (!kept) { cut = k; break; }
    k += kept.length - 1;
  }
  // 山かっこも空白も持たないコマンドは、ツールの名前だけの広い形なので出さない。
  if (cut < 0) return /^\S+$/.test(cmd) ? null : { prefix: false, s: cmd };
  let s = cmd.slice(0, cut).trimEnd();
  // 山かっこの直前の、開いたまま閉じていない引用符だけを外す。閉じた引用符(例: "…/read-masked.mjs")は、コマンドの文字のまま残す。
  const open = (q) => (s.split(q).length - 1) % 2 === 1;
  if (/["']$/.test(s) && open(s.slice(-1))) s = s.slice(0, -1).trimEnd();
  // 切ったあとが、ツールの名前とオプションと引用符だけなら、どのコマンドも通す広い形なので出さない。
  if (/^\S+(\s+-{1,2}[A-Za-z][\w-]*)*\s*["']?$/.test(s)) return null;
  return { prefix: true, s };
}

// 権限は、前提ツールの表の「ツールの有無を確かめるコマンド」と、step の「#### 手順」と全スキル共通の決まりの、バッククォートの中の node で始まるコマンドから作る。
// パッケージの名前は、スキルがコマンドとして呼ばないので、権限に出さない。
function permissions(body, stepList, commonText) {
  const cmds = [];
  const prereq = section(body, '## 前提ツール') || [];
  const rows = prereq.filter((l) => !l.code && l.s.startsWith('|')).map((l) => rawCells(l.s));
  const col = rows.length >= 2 ? rows[0].indexOf('ツールの有無を確かめるコマンド') : -1;
  if (col >= 0) for (const r of rows.slice(2)) cmds.push(...ticks(r[col] || ''));
  // スキルのコマンドは node で始まる(規約集 skill-writing-rule の規則「実行系は node」)ので、手順と全スキル共通の決まりからは、node で始まるコマンドだけを集める。
  const isNode = (c) => /^node(\s|$)/.test(c);
  for (const st of stepList) {
    let head = '';
    for (const l of st.lines) {
      // 「#### 」の見出しで、いまの欄を覚え、「#### 手順」の欄の行だけからコマンドを集める。
      if (!l.code && /^#### /.test(l.s)) { head = l.s; continue; }
      if (!l.code && head === '#### 手順') cmds.push(...ticks(l.s).filter(isNode));
    }
  }
  let fence = '';
  // Windows で書いた改行(CRLF)のファイルでも同じ HTML を作るため、改行を LF にそろえる。
  for (const s of (commonText || '').replace(/\r\n/g, '\n').split('\n')) {
    // コードブロックの中の行を見出しと表として読まないため、3 つ以上のバッククォートで開いた行から、同じ並びの行までをコードブロックとする。
    if (!fence && /^(`{3,})/.test(s)) { fence = s.match(/^`+/)[0]; continue; }
    if (fence) { if (s === fence) fence = ''; continue; }
    cmds.push(...ticks(s).filter(isNode));
  }
  const perms = [];
  for (const p of cmds.map(permissionOf).filter(Boolean)) if (!perms.some((q) => q.prefix === p.prefix && q.s === p.s)) perms.push(p);
  // 前方一致の形が、ほかの形をすでに通すときは、通される側を出さない。
  const kept = perms.filter((p) => !perms.some((q) => q !== p && q.prefix && p.s !== q.s && p.s.startsWith(q.s)));
  // 本文の中なので、二重引用符は、設定に写す文字のまま残す。
  const out = kept.map((p) => `<code>Bash(${esc(p.s).replace(/&quot;/g, '"')}${p.prefix ? ':*' : ''})</code>`);
  for (const [h, note] of Object.entries(KEPT_HOLES)) if (kept.some((p) => p.s.includes(h))) out.push(note);
  return out;
}

// 章の中の表を、続いた「|」の行の塊ごとに分ける。1 つの章に 2 つ以上の表があると、table() は最初の表の見出しで全部の行を読んでしまうため。
function tables(lines) {
  const out = [];
  let cur = null;
  for (const l of lines || []) {
    if (!l.code && l.s.startsWith('|')) { if (!cur) out.push((cur = [])); cur.push(l); } else cur = null;
  }
  return out.map((t) => table(t));
}

// 権限の行は settings.json の文字列にそのまま写すので、HTML の記号を戻してから JSON の文字列にする(中の二重引用符は \" になる)。
const unEsc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const htmlTable = (head, rows) => `<div class="scroll"><table class="t"><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
// 最終出力と中間成果物の見分け方は「<パス>(説明)」の形なので、表には括弧の前のパスだけを出す。
const placeOf = (s) => (s || '').split(/[(（]/)[0].trim();

// 章「skillを使う前に」は、初めて動かす人が、動かす前にすることを、入れるもの、許すもの、触るファイル、止まる所の 4 つの順に示す。
function beforeUse(body, stepList, commonText) {
  // 目的の行は「- 目的: 」で始まるので、その語を除いた値を取る。
  const purpose = plain((body.find((l) => !l.code && /^- 目的:/.test(l.s)) || { s: '' }).s.replace(/^- 目的:\s*/, ''));
  const pre = section(body, '## 前提ツール') || [];
  const all = tables(pre);
  const tools = (all.find((t) => t.length && '区分' in t[0]) || []).filter((r) => r['ツール']);
  const installs = all.find((t) => t.length && 'インストールのコマンド' in t[0]) || [];
  // 「その場面に必ずあるツール:」の行の値は、読点で区切ったツールの名前の並びなので、読点で分ける。
  const always = (pre.find((l) => !l.code && l.s.startsWith('その場面に必ずあるツール:')) || { s: '' }).s.replace('その場面に必ずあるツール:', '').split('、').map((x) => plain(x.trim())).filter(Boolean);
  const finals = table(section(body, '### 最終出力'));
  const temps = table(section(body, '### 中間成果物'));
  const inputs = table(section(body, '### 開始時の入力'));
  // 最終出力の表のうち、ファイルを書く行(ファイル、フォルダ、外部への書き込み)だけを、触るファイルの表に出す。
  const writes = finals.filter((r) => /^(ファイル|フォルダ|外部への書き込み)/.test(r['出力の種類']));
  const stops = [];
  for (const st of stepList) {
    for (const x of st.stops) stops.push(['中止', st.num, x.why, x.next || 'なし']);
    // 見出しの末尾の「[ユーザー確認]」で、選択で止まる step を見分け、名前からその語を除いて出す。
    if (/\[ユーザー確認\]$/.test(st.name)) stops.push(['選択', st.num, st.name.replace(/ \[ユーザー確認\]$/, ''), '選択肢を 1 つ選ぶ']);
    if (st.asks) stops.push(['質問', st.num, st.name, '質問に答える']);
  }
  const count = (k) => stops.filter((s) => s[0] === k).length;
  const perms = permissions(body, stepList, commonText);
  // 権限の形は <code> で囲んで作ったので、囲みを外して設定に写す文字にし、囲みのない行は注の文とする。
  const lines = perms.filter((p) => p.startsWith('<code>')).map((p) => p.replace(/^<code>|<\/code>$/g, ''));
  const notes = perms.filter((p) => !p.startsWith('<code>'));
  const toolRows = [...tools.map((r) => [esc(r['ツール']), esc(r['区分'] || ''), esc(r['版'] && r['版'] !== 'なし' ? r['版'] : '―')]), ...always.map((x) => [esc(x), 'その場面に必ずある', '―'])];
  const touchRows = [
    ...writes.map((r) => ['書く', esc(r['名前']), `<code>${esc(placeOf(r['見分け方']))}</code>`]),
    ...temps.map((r) => ['書いて消す', esc(r['名前']), `<code>${esc(placeOf(r['置き場']))}</code>`]),
    ...inputs.filter((r) => r['入力の種類'] === '既存のファイル').map((r) => ['読むだけ', esc(r['項目']), '依頼で渡す']),
  ];
  return [
    `<p class="lead">${purpose ? `このスキルの目的: ${esc(purpose)}<br>` : ''}この章は、このスキルを初めて動かす前に、使う人がすることを 4 つにまとめる。上から順に確かめれば、動かしている途中で止まらずに済む。</p>`,
    '<h3>1. 入れるもの</h3>',
    '<p>スキルのコマンドは、次のツールで動く。ないときは、スキルが最初に入れるかを聞いて止まる。</p>',
    toolRows.length ? htmlTable(['ツール', '区分', '版'], toolRows) : '<p>なし</p>',
    installs.length ? `<details><summary>OS ごとの入れ方を開く</summary>${htmlTable(['OS', 'ツール', '入れるコマンド'], installs.map((r) => [esc(r['OS']), esc(r['ツール']), `<code>${esc(r['インストールのコマンド'])}</code>`]))}</details>` : '',
    '<h3>2. 許すもの</h3>',
    lines.length ? `<p>Claude Code の権限の設定(settings.json の permissions.allow)に、次の ${lines.length} 行を追加する。追加すると、スキルがコマンドを実行するたびに許可を聞かない。</p><details><summary>追加する ${lines.length} 行を開く</summary><pre class="copy">${lines.map((x) => esc(JSON.stringify(unEsc(x))).replace(/&quot;/g, '"')).join(',\n')}</pre>${list(notes)}</details>` : '<p>なし</p>',
    '<h3>3. スキルが触るファイル</h3>',
    '<p>動かす前に、スキルが書くファイルと消すファイルを知っておくための表。大事なファイルが入っていれば、先に写しを取る。</p>',
    touchRows.length ? htmlTable(['扱い', '名前', '場所'], touchRows) : '<p>なし</p>',
    '<p>この表にないファイルとフォルダは、スキルは触らない。</p>',
    '<h3>4. 止まる所</h3>',
    stops.length ? `<p>スキルが止まって使う人を待つ所は ${stops.length} か所ある(中止 ${count('中止')}、選択 ${count('選択')}、質問 ${count('質問')})。止まったときは、表示された理由を、この一覧で引く。</p><details><summary>止まる所の一覧を開く</summary>${htmlTable(['step', '止まり方', '理由', '使う人がすること'], stops.map(([k, n, why, next]) => [esc(n), k, esc(why), esc(next)]))}</details>` : '<p>なし</p>',
  ].filter(Boolean).join('\n');
}

function scriptsChapter(files, scriptRows, headers) {
  // 頭の説明を読むのは、node で動く拡張子のファイルだけとする。
  const items = files.filter((f) => f.startsWith('scripts/') && /\.(mjs|cjs|js)$/.test(f)).map((f) => {
    const h = headers[f] || {};
    const use = scriptRows.filter((r) => unTick(r['パス']) === f).map((r) => r['使う step']).filter(Boolean);
    const step = f.startsWith('scripts/tests/') ? 'なし(テスト)' : use.length ? use.join('、') : 'なし';
    return `<div class="card"><h3><code>${esc(f)}</code></h3><dl><dt>何をするか</dt><dd>${esc(h['目的'] || 'スクリプトの頭に説明がない')}</dd><dt>使う step</dt><dd>${esc(step)}</dd><dt>読むもの</dt><dd>${esc(h['読むもの'] || 'なし')}</dd><dt>書くもの</dt><dd>${esc(h['書くもの'] || 'なし')}</dd></dl></div>`;
  });
  return items.length ? items.join('\n') : '<p>なし</p>';
}

// 見本のファイルの種類は、拡張子で決める。
const KINDS = [[/\.html?$/, 'HTML'], [/\.json$/, 'JSON'], [/\.md$/, 'Markdown'], [/\.(mjs|cjs|js|ts)$/, 'コード'], [/\.css$/, 'CSS']];
// 部品 SampleViewer に渡す見本の種類は、最終出力の表の列「名前」と列「出力の種類」(チャットとフォルダの見本は samples/<出力の名前>.txt に置くため)、拡張子の順で決め、決まらないときは undefined にして部品の detect に任せる。
function sampleKind(x, outputs) {
  if (x.text === null) return undefined;
  const stem = x.rel.replace(/\.[^./]*$/, '');
  const row = outputs.find((r) => r['名前'] === stem);
  if (row && row['出力の種類'].startsWith('チャットへの表示')) return 'chat';
  if (row && row['出力の種類'] === 'フォルダ') return 'folder';
  if (/\.html?$/.test(x.rel)) return 'html';
  if (/\.md$/.test(x.rel)) return 'md';
  if (/\.json$/.test(x.rel)) return 'json';
  return undefined;
}
const kindOf = (x) => (x.text === null ? '文字でない' : (KINDS.find(([re]) => re.test(x.rel)) || [null, 'テキスト'])[1]);

// 見本は、種類と行の数のカードを並べ、押したカードの中身だけをモーダルで開く。中身は JSON にして script の中に置き、開くときに入れる。
function sampleChapter(samples, outputs) {
  if (!samples.length) return '<p>見本を作るコマンドが、ファイルを書かなかった。</p>';
  const kinds = samples.map(kindOf);
  const byKind = [...new Set(kinds)].map((k) => `${k} ${kinds.filter((x) => x === k).length}`).join('、');
  const cards = samples.map((x, i) => {
    // 末尾の改行を 1 行と数えないため、除いてから行を数える。
    const meta = x.text === null ? '中身は出さない' : `${x.text.replace(/\n$/, '').split('\n').length} 行`;
    return `<button type="button" class="smp" data-i="${i}"${x.text === null ? ' disabled' : ''}><span class="kind">${esc(kinds[i])}</span><code>${esc(x.rel)}</code><span class="meta">${esc(meta)}</span></button>`;
  }).join('');
  // JSON を script の中に置くので、中の「</script>」で閉じたと読まれないよう、「<」を \u003c にする。
  const data = JSON.stringify(samples.map((x, i) => ({ rel: x.rel, html: kinds[i] === 'HTML', kind: sampleKind(x, outputs), text: x.text }))).replace(/</g, '\\u003c');
  return [
    `<p class="lead">このスキルが書く最終出力の見本は ${samples.length} 個ある(${esc(byKind)})。テストの架空の入力で、このスキルのスクリプトを流して作った。カードを押すと、その見本を開く。</p>`,
    `<div class="grid">${cards}</div>`,
    '<div id="modal" hidden><div class="box" role="dialog" aria-modal="true"><div class="mhead"><code id="mt"></code><button type="button" id="mx">閉じる</button></div><div id="mb"></div></div></div>',
    `<script type="application/json" id="smpdata">${data}</script>`,
  ].join('\n');
}

const CSS = ':root{--fg:#1f1e1d;--sub:#55544f;--line:#e5e2da;--bg:#fff;--side:#faf9f5;--accent:#22548f}*{box-sizing:border-box}html,body{height:100%}body{margin:0;display:flex;font-family:-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;font-size:14px;color:var(--fg);background:var(--bg)}#toc{flex:0 0 240px;border-right:1px solid var(--line);background:var(--side);padding:16px 12px;overflow:auto}#toc h1{font-size:15px;margin:0 0 4px}#toc p{font-size:12px;color:var(--sub);margin:0 0 12px}#toc button{display:block;width:100%;text-align:left;font:inherit;padding:8px 10px;margin:2px 0;border:0;border-radius:6px;background:transparent;cursor:pointer;color:var(--fg)}#toc button:hover{background:#efede6}#toc button.on{background:#e8f0fb;font-weight:600}main{flex:1;overflow:auto;padding:20px 24px;background:#eef0f3}.sec{display:none;background:#fff;border:1px solid #9aa1ab;border-radius:10px;padding:16px 20px}.sec.on{display:block}.sec>h2{margin:0 0 12px;font-size:18px}h3{font-size:15px;margin:18px 0 6px}ul{padding-left:20px}li{margin:4px 0;line-height:1.6}code{font-family:ui-monospace,Menlo,monospace;font-size:13px}pre{background:var(--side);border-radius:6px;padding:10px;overflow:auto;white-space:pre-wrap}.card{border-top:1px solid var(--line);padding:8px 0;margin:10px 0}.card h3{margin:6px 0}dl{display:grid;grid-template-columns:7em 1fr;gap:4px 12px;margin:6px 0}dt{color:var(--sub)}dd{margin:0}iframe.sample{width:100%;height:520px;border:0;border-radius:6px}#bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px}#bar button{font:inherit;font-size:13px;padding:4px 10px;border:1px solid #c9c5bb;border-radius:6px;background:var(--side);cursor:pointer}#bar span{font-size:12px;color:var(--sub)}#wrap{overflow:auto;cursor:grab;border-radius:6px;height:calc(100vh - 120px)}#wrap.drag{cursor:grabbing;user-select:none}#map{padding:24px 24px 40px;display:inline-block;width:max-content}.row{display:flex;align-items:center}.kids{display:flex;flex-direction:column;margin-left:28px}.kids>.row{position:relative;padding:4px 0 4px 20px}.kids>.row:before{content:"";position:absolute;left:0;top:50%;width:20px;border-top:1.5px solid #b8b4aa}.kids>.row:after{content:"";position:absolute;left:0;top:0;bottom:0;border-left:1.5px solid #b8b4aa}.kids>.row:first-child:after{top:50%}.kids>.row:last-child:after{bottom:50%}.kids>.row:only-child:after{display:none}.n{border:1px solid #c9c5bb;border-radius:8px;padding:6px 10px;background:#fff;max-width:380px;line-height:1.45}.n.has{cursor:pointer}.n.has:hover{border-color:#6b6a65}.n .c{display:inline-block;width:16px;color:#8a867c;font-size:12px}.n .s{display:block;font-size:12px;color:var(--sub);margin-top:2px;font-weight:400}.t-skill{background:#1f1e1d;color:#fff;border-color:#1f1e1d;font-weight:600}.t-skill .s,.t-skill .c{color:#d8d5cc}.t-branch{background:#e6f4ea;border-color:#8cc29b;font-weight:600}.t-phase{background:#e8f0fb;border-color:#9fbbe0}.t-file{background:#f4f2ec;font-family:ui-monospace,Menlo,monospace;font-size:13px}.t-none{color:#8a867c;border-style:dashed}.lead{color:var(--sub);line-height:1.7;margin:0 0 12px}.scroll{overflow-x:auto}table.t{border-collapse:collapse;width:100%;margin:6px 0}table.t th,table.t td{border:0;border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top;line-height:1.5}table.t th{background:var(--side);font-weight:600;white-space:nowrap}details{margin:8px 0}summary{cursor:pointer;color:var(--accent)}pre.copy{white-space:pre;font-size:12px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}.smp{display:flex;flex-direction:column;gap:6px;text-align:left;font:inherit;padding:12px;border:1px solid var(--line);border-radius:8px;background:#fff;cursor:pointer}.smp:hover{border-color:var(--accent);box-shadow:0 1px 4px rgba(0,0,0,.08)}.smp:disabled{cursor:default;opacity:.6}.smp .kind{align-self:flex-start;font-size:11px;font-weight:600;color:var(--accent);background:#e8f0fb;border-radius:4px;padding:1px 6px}.smp code{word-break:break-all}.smp .meta{font-size:12px;color:var(--sub)}#modal{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:24px;z-index:10}#modal[hidden]{display:none}#modal .box{background:#fff;border-radius:10px;width:min(1100px,100%);height:min(88vh,900px);display:flex;flex-direction:column;overflow:hidden}.mhead{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-bottom:1px solid var(--line)}.mhead button{font:inherit;padding:4px 12px;border:1px solid #c9c5bb;border-radius:6px;background:var(--side);cursor:pointer}#mb{flex:1;overflow:auto}#mb iframe{width:100%;height:100%;border:0}#mb pre{margin:0;border:0;border-radius:0;min-height:100%}@media (max-width:720px){body{flex-direction:column}#toc{flex:none;border-right:0;border-bottom:1px solid var(--line)}main{padding:16px}}';

const JS = 'var open={};function key(p){return p.join(".")}function build(nd,p,d){var r=document.createElement("div");r.className="row";var b=document.createElement("div");b.className="n t-"+(d==0?"skill":nd.t||"");b.setAttribute("data-so-keep","");var c=document.createElement("span");c.className="c";if(nd.k.length){b.className+=" has";c.textContent=open[key(p)]?"\\u25be":"\\u25b8"}b.appendChild(c);b.appendChild(document.createTextNode(nd.n));if(nd.s){var s=document.createElement("span");s.className="s";s.textContent=nd.s;b.appendChild(s)}r.appendChild(b);if(nd.k.length){b.addEventListener("click",function(ev){ev.stopPropagation();open[key(p)]=!open[key(p)];draw()});if(open[key(p)]){var k=document.createElement("div");k.className="kids";nd.k.forEach(function(ch,i){k.appendChild(build(ch,p.concat(i),d+1))});r.appendChild(k)}}return r}function draw(){var m=document.getElementById("map");m.textContent="";m.appendChild(build(D,[0],0))}function walk(nd,p,f){f(p,nd);nd.k.forEach(function(ch,i){walk(ch,p.concat(i),f)})}function reset(){open={};open["0"]=true}document.getElementById("ex").addEventListener("click",function(){walk(D,[0],function(p,n){if(n.k.length)open[key(p)]=true});draw()});document.getElementById("co").addEventListener("click",function(){reset();draw()});var w=document.getElementById("wrap"),dr=null;w.addEventListener("mousedown",function(e){if(e.target.closest(".n"))return;dr={x:e.clientX,y:e.clientY,l:w.scrollLeft,t:w.scrollTop};w.classList.add("drag")});window.addEventListener("mousemove",function(e){if(!dr)return;w.scrollLeft=dr.l-(e.clientX-dr.x);w.scrollTop=dr.t-(e.clientY-dr.y)});window.addEventListener("mouseup",function(){dr=null;w.classList.remove("drag")});reset();draw();document.querySelectorAll("#toc button").forEach(function(b){b.addEventListener("click",function(){document.querySelectorAll("#toc button").forEach(function(x){x.classList.toggle("on",x===b)});document.querySelectorAll(".sec").forEach(function(s){s.classList.toggle("on",s.id===b.dataset.k)});document.querySelector("main").scrollTop=0;window.scrollTo(0,0)})});var sd=document.getElementById("smpdata");if(sd){var S=JSON.parse(sd.textContent),M=document.getElementById("modal"),MB=document.getElementById("mb");function shut(){M.hidden=true;MB.textContent=""}document.querySelectorAll(".smp").forEach(function(b){b.addEventListener("click",function(){var x=S[+b.dataset.i];document.getElementById("mt").textContent=x.rel;MB.textContent="";if(x.html){var f=document.createElement("iframe");f.setAttribute("sandbox","allow-scripts");f.srcdoc=x.text;MB.appendChild(f)}else{var p=document.createElement("pre");p.textContent=x.text;MB.appendChild(p)}M.hidden=false;MB.scrollTop=0})});document.getElementById("mx").addEventListener("click",shut);M.addEventListener("click",function(e){if(e.target===M)shut()});document.addEventListener("keydown",function(e){if(e.key==="Escape"&&!M.hidden)shut()})}';

// 見本の章を持たない guide.html を 1 字も変えないため、JS の定数は元のまま残し、見本の章を持つときだけ、モーダルの中身を出す部分を、部品 SampleViewer.render の呼び出しに置き換える。
const OLD_RENDER = 'if(x.html){var f=document.createElement("iframe");f.setAttribute("sandbox","allow-scripts");f.srcdoc=x.text;MB.appendChild(f)}else{var p=document.createElement("pre");p.textContent=x.text;MB.appendChild(p)}';
const NEW_RENDER = 'SampleViewer.render(MB,{name:x.rel,kind:x.kind,text:x.text});';
const jsWithViewer = () => {
  if (!JS.includes(OLD_RENDER)) throw new Error('JS の定数にモーダルの中身を出す部分がない');
  return JS.split(OLD_RENDER).join(NEW_RENDER);
};

// 見本の表示の部品は、このスクリプトのスキルのフォルダの assets/ に置く。改行を LF にそろえて、どの OS でも同じ guide.html を作る。
function readViewer() {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
  const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
  return { css: read('sample-viewer.css'), js: read('sample-viewer.js') };
}

export function generate(dirArg) {
  // 見本を作るコマンドは対象のスキルのフォルダで流すので、相対パスで渡されても場所が変わらない絶対パスにする。
  const skillDir = path.resolve(dirArg);
  const skillPath = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillPath)) throw new UsageError(`${skillPath} がない。SKILL.md があるフォルダを渡してください。`);
  // 人向けにだけ使う表(assets/guide/構成.md)と、手順の進め方のスクリプトが行う step(assets/手順の進め方/流れ.md)は、SKILL.md の外に置くので、あるときは SKILL.md の後ろにつないで読む。
  const extras = ['assets/guide/構成.md', 'assets/手順の進め方/流れ.md'].map((f) => path.join(skillDir, f)).filter((f) => fs.existsSync(f));
  const skillText = [fs.readFileSync(skillPath, 'utf8'), ...extras.map((f) => fs.readFileSync(f, 'utf8').replace(/^# .*\n/, ''))].join('\n');
  const skill = parseSkill(skillText);
  const files = listFiles(skillDir).filter((f) => !NOT_SKILL.includes(f.split('/')[0]));
  const commonPath = path.join(skillDir, 'references', '全スキル共通の決まり.md');
  const commonText = fs.existsSync(commonPath) ? fs.readFileSync(commonPath, 'utf8') : '';
  const headers = {};
  // 頭の説明を読むのは、node で動く拡張子のファイルだけとする。
  for (const f of files) if (f.startsWith('scripts/') && /\.(mjs|cjs|js)$/.test(f)) headers[f] = scriptHeader(path.join(skillDir, f));
  const refRows = table(section(skill.body, '## 使用するリファレンス'));
  const scriptRows = table(section(skill.body, '## 使用するスクリプト'));
  // SKILL.md の step と手順の進め方の流れの step を、番号の順に並べる。
  const stepList = steps(skill.body).sort((a, b) => { const [p, q] = [a.num, b.num].map((n) => n.split('-').map(Number)); return p[0] - q[0] || p[1] - q[1]; });
  const samples = runSample(skillDir, skillText);
  const tree = buildTree(skill, files, refRows, scriptRows, headers, stepList);
  const chapters = [['skill構成のマインドマップ', '<div id="bar"><button type="button" id="ex">すべて広げる</button><button type="button" id="co">最初に戻す</button><span>枠をクリックで広げる。ドラッグで動かす。</span></div><div id="wrap"><div id="map"></div></div>']];
  if (samples) chapters.push(['skill出力の見本', sampleChapter(samples, table(section(skill.body, '### 最終出力')))]);
  chapters.push(['skillスクリプトの一覧', scriptsChapter(files, scriptRows, headers)]);
  chapters.push(['skillを使う前に', beforeUse(skill.body, stepList, commonText)]);
  // assets/guide/ の直下の .html だけを、追加する章の断片とし、ファイル名を章の名前にする。
  for (const f of files.filter((x) => /^assets\/guide\/[^/]+\.html$/.test(x))) {
    // Windows で書いた改行(CRLF)のファイルでも同じ HTML を作るため、改行を LF にそろえる。
    chapters.push([path.basename(f, '.html'), fs.readFileSync(path.join(skillDir, f), 'utf8').replace(/\r\n/g, '\n')]);
  }
  const name = skill.front.name || path.basename(skillDir);
  const nav = chapters.map(([t], k) => `<button type="button" data-k="s${k}"${k === 0 ? ' class="on"' : ''}>${esc(t)}</button>`).join('');
  const secs = chapters.map(([t, h], k) => `<section id="s${k}" class="sec${k === 0 ? ' on' : ''}"><h2>${esc(t)}</h2>\n${h}\n</section>`).join('\n');
  // JSON を script の中に置くので、中の「</script>」で閉じたと読まれないよう、「<」を \u003c にする。
  const data = JSON.stringify(tree).replace(/</g, '\\u003c');
  // 見本のカードを持つときだけ、見本の表示の部品を、別の style と script の要素として文字をつないで置く。
  const viewer = samples && samples.length > 0 ? readViewer() : null;
  return `<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(skill.title)}の案内</title>\n<style>${CSS}</style>${viewer ? '<style>' + viewer.css + '</style>' : ''}</head><body>\n<nav id="toc"><h1>${esc(skill.title)}</h1><p><code>${esc(name)}</code></p>${nav}</nav>\n<main>\n${secs}\n</main>\n${viewer ? '<script>' + viewer.js + '</script>\n' : ''}<script>\nvar D=${data};\n${viewer ? jsWithViewer() : JS}\n</script>\n</body></html>\n`;
}

export function main(argv) {
  try {
    if (argv[0] === '--check' && argv.length === 2) {
      const want = generate(argv[1]);
      const target = path.join(argv[1], 'guide.html');
      if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === want) return 0;
      console.error(`${target} が、作り直した guide.html と 1 字も違わない状態でない。スキル generating-skill-guide で作り直してください。`);
      return 1;
    }
    if (argv.length !== 2 || argv[0].startsWith('--')) {
      throw new UsageError('使い方: node scripts/generate-guide.mjs "<対象のスキルのフォルダ>" "<書く HTML のパス>" か、node scripts/generate-guide.mjs --check "<対象のスキルのフォルダ>"');
    }
    const html = generate(argv[0]);
    fs.mkdirSync(path.dirname(path.resolve(argv[1])), { recursive: true });
    fs.writeFileSync(argv[1], html);
    console.log(`OK ${argv[1]}`);
    return 0;
  } catch (e) {
    console.error(e instanceof UsageError ? e.message : `guide.html を作れない(${e.message})。対象のスキルのフォルダを確かめてください。`);
    return 2;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exit(main(process.argv.slice(2)));
