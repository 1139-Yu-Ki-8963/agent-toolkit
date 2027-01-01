#!/usr/bin/env node
// 目的: 会話の記録、検証のフォルダ、skill のフォルダから、検証の事実の表(vr_fact_*)の行を集める。使うのは 登録する.mjs の op「検証の事実を集める」
// 今ある表(vr_step、vr_material など)には書かない。書くと、今のスキルの流し方では、採点が止まることがある
// 使い方: node 集める-検証.mjs --vr <id> --project <題材> --folder <検証のフォルダ> --skill <名前>=<元の skill のフォルダ> (複数) --record <検証役の会話の記録.jsonl> (前のセッションから順に複数)
//   流す役の記録は <検証のフォルダ>/runs/<回>/会話の記録.jsonl を読む。
// 出力: 標準出力に JSON。「終える前」(vr_end の前に入れる行)、「終えたあと」(vr_prompt_out)、「出せなかった」(理由)
// 書くもの: なし。終了コード: 0 は出した、2 は引数の誤り
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const text = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => b.text ?? '').join('\n') : '');
const under = (dir, p) => p === dir || p.startsWith(dir + '/');
const treeHash = (d) => sha(fs.readdirSync(d, { recursive: true }).map(String).sort().filter((f) => isFile(path.join(d, f))).map((f) => f + ' ' + sha(fs.readFileSync(path.join(d, f)))).join('\n'));

// 会話の記録を、呼び出しと結果を対にした出来事の列にする。line はファイルの行番号(1 から)
function events(file, bad = []) {
  const rows = fs.readFileSync(file, 'utf8').split('\n').map((l, i) => { try { return { ...JSON.parse(l), line: i + 1 }; } catch { if (l.trim()) bad.push(`${path.basename(file)} の ${i + 1} 行目が JSON でない`); return null; } }).filter(Boolean);
  const results = new Map(); const bases = new Map(); const skills = [];
  for (const r of rows) for (const b of Array.isArray(r.message?.content) ? r.message.content : []) {
    if (r.type === 'assistant' && b.type === 'tool_use' && b.name === 'Skill') skills.push(b.id);
    if (r.type === 'user' && b.type === 'tool_result') results.set(b.tool_use_id, { error: b.is_error === true, out: text(b.content) });
    // skill の読み込みの行。どのフォルダが読み込まれたかは、この行だけから取る
    if (r.type === 'user' && b.type === 'text') { const m = /^Base directory for this skill: (.+)$/m.exec(b.text); const id = r.sourceToolUseID ?? skills.at(-1); if (m && id && !bases.has(id)) bases.set(id, m[1].trim()); }
  }
  const out = [];
  for (const r of rows) { if (r.type !== 'assistant' || !Array.isArray(r.message?.content)) continue;
    for (const b of r.message.content) {
      if (b.type === 'text') out.push({ line: r.line, cwd: r.cwd, name: 'text', text: b.text });
      if (b.type === 'tool_use') { const res = results.get(b.id); out.push({ line: r.line, cwd: r.cwd, name: b.name, input: b.input ?? {}, ok: Boolean(res) && !res.error, res, base: bases.get(b.id) }); }
    } }
  return out;
}

// 単独のコマンドだけを読む。前の「cd … &&」と、後ろの「; echo "exit=$?"」だけを認める。終了コードが決まらないときは null
function command(e) {
  if (e.name !== 'Bash' || !e.res || e.input.run_in_background) return null;
  let c = String(e.input.command ?? '').trim().replace(/^cd\s+("[^"]*"|'[^']*'|\S+)\s*&&\s*/, '');
  const echo = /\s*;\s*echo\s+"?exit=\$\?"?$/; const shown = echo.test(c); c = c.replace(echo, '');
  const argv = []; const re = /\s*(?:"([^"$`\\]*)"|'([^']*)'|([^\s"'$`;|&<>()\\]+))/y; let m; let end = 0;
  while ((m = re.exec(c))) { argv.push(m[1] ?? m[2] ?? m[3]); end = re.lastIndex; }
  if (!argv.length || c.slice(end).trim()) return null;
  let out = e.res.out; let code;
  if (shown) { const x = /(?:^|\n)exit=(\d+)\s*$/.exec(out); if (!x) return null; code = Number(x[1]); out = out.slice(0, x.index); }
  else if (e.res.error) { const x = /Exit code (\d+)/.exec(out); if (!x) return null; code = Number(x[1]); }
  // test、diff、grep の終了コード 1 は、結果がエラーにならない。「exit=」がないと決められない
  else if (['test', '[', 'diff', 'grep'].includes(argv[0])) return null;
  else code = 0;
  return { argv, code, out };
}

export function collect({ vr, project, folder, skills, records }) {
  const before = []; const after = []; const skipped = []; const row = (表, 値, to = before) => to.push({ 表, 値: { vr, ...値 } });
  const seen = new Set(); const once = (表, 値) => { const k = JSON.stringify([表, 値.kind, 値.round ?? 0, 値.key ?? '', 値.line && 表 === 'vr_event' ? [値.line, 値.tool, 値.target] : '', 値.path && 表 === 'vr_material' ? 値.path : '', 値.step_key, 値.skill, 値.source, 値.heading, 値.name, 値.item_no, 値.judge]); if (!seen.has(k)) { seen.add(k); row(表, 値); } };
  const cmd = (kind, line, o = {}) => once('vr_cmd', { kind, round: 0, key: '', line, exit_code: 0, output: '', ...o });
  const ev = (line, actor, tool, target) => once('vr_event', { line, actor, tool, target });
  const copies = new Map(Object.keys(skills).map((s) => [s, `${project}/.claude/skills/${s}`]));
  const runDir = (n) => path.join(folder, 'runs', String(n));
  const planFile = path.join(folder, '検証計画.md');
  const full = (e) => e.ok && e.input.offset === undefined && e.input.limit === undefined && !/PARTIAL view|\(truncated\)|Output too large/.test(e.res.out);
  const tool = (e, actor, line) => { // 検証役と流す役で同じ読み方をする出来事
    if (e.name === 'Skill' && e.ok) { if (e.base) ev(line, actor, 'Skill', path.resolve(e.base)); else skipped.push(`Skill の呼び出し(記録 ${e.line} 行目)に読み込み元の行がない`); }
    if (e.name === 'Read' && e.ok && e.input.file_path) ev(line, actor, full(e) ? 'Read' : '一部の読み', e.input.file_path);
    if (e.name === 'Write' && e.ok && e.input.file_path) ev(line, actor, /created successfully/i.test(e.res.out) ? 'Create' : 'Write', e.input.file_path); // Create は、前になかったファイルを作った
    if (e.name === 'Edit' && e.ok && e.input.file_path) ev(line, actor, 'Write', e.input.file_path);
    const cat = e.name === 'Bash' && e.ok ? /^\s*cat\s+["']?([^\s"'|;&<>]*verification-plan-template\.md)["']?\s*$/.exec(String(e.input.command ?? ''))?.[1] : null; if (cat) ev(line, actor, 'Read', cat);
  };

  const rounds = new Map(); let pending = null; let scored = null; let missed = null; let template = null; const materials = []; const hashes = []; const prompts = []; const diffs = []; const checks = []; let resultLine = 0;
  records.forEach((rec, i) => { const got0 = events(rec, skipped); if (!got0.length) skipped.push(`${path.basename(rec)} から出来事を 1 件も読めない`); for (const e of got0) {
    const line = (i * 1e6 + e.line) * 1e6; // 検証役の記録の順で通し番号にする。流す役の行は、この間に入る
    tool(e, '検証役', line);
    if (e.name === 'Read' && full(e) && e.input.file_path.endsWith('/verification-plan-template.md')) template = e.input.file_path;
    if (e.name === 'AskUserQuestion') ev(line, '検証役', 'AskUserQuestion', (e.input.questions ?? []).map((q) => q.question).join(' / ') || String(e.input.question ?? ''));
    if (e.name === 'text') {
      // 回の結果は、AI が出した文だけを数える(コマンドの出力は、ユーザーに見えたと言えない)
      for (const part of e.text.split(/^(?=回の結果$)/m)) { const m = /^回の結果\n- 段階: \S.*、回 (\d+)\n- 範囲: \S.*\n- 結果: \S.*\n- 外れ: \S.*\n(?:- .*\n)*?- 次にすること: \S/.exec(part); if (m) { ev(line, '検証役', '結果の表示', '回 ' + m[1]); resultLine = line; } }
      if (e.text.includes('元のスキルを直すプロンプト')) for (const m of e.text.matchAll(/^スキル (\S+) を、次のとおりに直してください/gm)) if (skills[m[1]]) prompts.push({ skill: m[1], line });
    }
    if (e.name === 'Agent' && e.ok) {
      const id = /agentId:\s*([A-Za-z0-9_-]+)/.exec(e.res.out)?.[1];
      if (!id) { skipped.push(`Agent の呼び出し(記録 ${e.line} 行目)の結果に agentId がない`); continue; }
      ev(line, '検証役', 'Agent', id);
      if (pending !== null) { // 回を準備した直後の Agent が、流す役
        rounds.set(pending, { id, line });
        if (e.cwd) cmd('作業フォルダ', line - 1, { round: pending, output: e.cwd });
        for (const h of hashes.splice(0)) { cmd('題材の値', h.line, { round: pending }); materials.push(...h.rows.map((r) => ({ round: pending, ...r }))); }
        pending = null;
      } else if (scored !== null) { // 採点のあとの Agent は、判定者。根拠は、返り値の JSON が指すファイルと行
        const json = e.res.out.slice(e.res.out.indexOf('{'), e.res.out.lastIndexOf('}') + 1); let got; try { got = JSON.parse(json); } catch { skipped.push(`回 ${scored} の判定者の返り値が読めない`); continue; }
        if (!Array.isArray(got.判定)) skipped.push(`回 ${scored} の判定者の返り値が読めない`); for (const x of got.判定 ?? []) { if (!x.パス || !x.引用) continue; const p = path.resolve(runDir(scored), x.パス);
          if (!under(runDir(scored), p) || !isFile(p)) continue; // 回のフォルダの外か、ない: 何から見たパスかを決められないので、行を作らない(ビューに出る)
          const body = fs.readFileSync(p, 'utf8'); const plain = p.endsWith('.jsonl') ? body + '\n' + body.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"') : body;
          once('vr_evidence', { round: scored, item_no: Number(x.番号), judge: id, kind: !plain.includes(x.引用) ? '引用がない' : p.endsWith('/会話の記録.jsonl') ? '会話の写し' : '出力の写し', path: p }); }
      }
    }
    const c = command(e); if (!c) continue; const a = c.argv; const script = a[0] === 'node' ? a[1] ?? '' : '';
    if (path.basename(script) === 'prepare-run.mjs' && c.code === 0) { const n = /"回の番号"\s*:\s*(\d+)/.exec(c.out)?.[1]; if (n) { cmd('題材を戻す', line, { round: Number(n) }); pending = Number(n); scored = null; hashes.length = 0; } } // 題材を戻す前の値は数えない
    if (path.basename(script) === 'collect-run.mjs' && c.code === 0) { const id = String(a[3]).replace(/^agent-/, ''); const n = [...rounds].find(([, r]) => r.id === id)?.[0]; if (n !== undefined && isFile(path.join(runDir(n), '出力の一覧.json'))) { cmd('出力を写す', line, { round: n }); scored = n;
      const s = path.join(runDir(n), '採点.json'); try { if (isFile(s) && JSON.parse(fs.readFileSync(s, 'utf8')).外れ?.length) missed = n; } catch { skipped.push(`回 ${n} の採点の記録が JSON でない`); } } } // 直しの回は、外れがあった最後の回
    // 同名の有無は、最初に流す前の物だけ
    if ((a[0] === 'test' || a[0] === '[') && ['-e', '-d'].includes(a[1]) && rounds.size === 0) for (const [s, copy] of copies) if (path.resolve(e.cwd ?? project, a[2]) === copy) cmd('同名の有無', line, { key: s, exit_code: c.code });
    if (a[0] === 'shasum' && a[1] === '-a' && a[2] === '256' && c.code === 0) { const rows = [...c.out.matchAll(/^([0-9a-f]{64}) {2}(.+)$/gm)].map((m) => ({ path: m[2].replace(/^\.\//, ''), hash: m[1] })); if (rows.length && pending !== null) hashes.push({ line, rows }); }
    if (a[0] === 'diff') for (const [s, copy] of copies) { const two = a.slice(1).filter((x) => !x.startsWith('-')).map((x) => path.resolve(x)); if (two.length === 2 && two.includes(path.resolve(skills[s])) && two.includes(copy)) diffs.push({ key: s, line, exit_code: c.code, output: c.out.slice(0, 2000) }); }
    if ([...copies.values()].some((d) => under(d + '/scripts', path.resolve(e.cwd ?? project, script)))) {
      const test = script.endsWith('.test.mjs');
      const target = a.slice(2).map((x) => /^(.*)\/runs\/(\d+)\/出力(\/|$)/.exec(x)).find((m) => m && m[1] === folder);
      if (test && missed !== null) checks.push({ kind: '小さい範囲で流す', round: missed, line, exit_code: c.code });
      if (!test && target) checks.push({ kind: '前の回の出力に当て直す', round: Number(target[2]), line, exit_code: c.code });
    }
  } });

  // 当て直しと小さい範囲は、次の回を流す前の最後の実行。前にないときは、後の最初の実行(順の違反として残る)
  for (const x of new Set(checks.map((y) => y.kind + ' ' + y.round))) { const all = checks.filter((y) => y.kind + ' ' + y.round === x);
    const next = Math.min(Infinity, ...[...rounds].filter(([n]) => n > all[0].round).map(([, r]) => r.line)); const { kind, line, ...o } = all.filter((y) => y.line < next).at(-1) ?? all[0]; cmd(kind, line, o); }
  // 差分は、最後の回を流したあとの最後の物。前の差分は、直す前の中身なので数えない
  const lastRun = Math.max(0, ...[...rounds].map(([, r]) => r.line));
  for (const s of Object.keys(skills)) { const d = diffs.filter((y) => y.key === s && y.line > lastRun).at(-1); if (d) { const { line, ...o } = d; cmd('差分', line, o); } }
  // 最後の回の結果より前に出したプロンプトは、vr_end の前の行にする(DB が断る)
  for (const x of prompts) row('vr_prompt_out', x, x.line < resultLine ? before : after);

  // 流す役の記録。行番号は、その役を起動した行のすぐ後ろに置く
  for (const [n, r] of rounds) { const f = path.join(runDir(n), '会話の記録.jsonl'); if (!isFile(f)) { skipped.push(`回 ${n} の会話の写しがない`); continue; } const got = events(f, skipped); if (!got.length) skipped.push(`回 ${n} の会話の写しから出来事を 1 件も読めない`); for (const e of got) tool(e, r.id, r.line + e.line); }

  // ---- ファイルから ----
  const file = (kind, p, round = 0, hash) => once('vr_file', { kind, round, path: p, hash: hash ?? sha(fs.readFileSync(p)) });
  if (isFile(planFile)) { const plan = fs.readFileSync(planFile, 'utf8'); file('検証計画', planFile);
    for (const m of plan.matchAll(/^## (\d+\. .+?)\s*$/gm)) once('vr_heading', { source: '計画', heading: m[1] });
    for (const name of ['段階ごとの流す回数の上限', '直して流し直す回数の上限']) { const m = new RegExp(`^- ${name}: (\\d+)\\s*$`, 'm').exec(plan); if (m && Number(m[1]) > 0) once('vr_limit', { name, n: Number(m[1]) }); }
    // 初めの状態の値は、計画書の章 5 の控えの一覧から
    const base = /^- 控えの一覧のパス: (.+?)\s*$/m.exec(plan)?.[1];
    if (base && isFile(base)) for (const m of fs.readFileSync(base, 'utf8').matchAll(/^([0-9a-f]{64}) {2}(.+)$/gm)) once('vr_material', { round: 0, path: m[2].replace(/^\.\//, ''), hash: m[1] });
  }
  for (const m of materials) once('vr_material', m);
  if (template && isFile(template)) { // 雛形の章は、````markdown の囲みの中だけ
    const inner = /^````markdown\n([\s\S]*?)^````$/m.exec(fs.readFileSync(template, 'utf8'))?.[1] ?? '';
    for (const m of inner.matchAll(/^## (\d+\. .+?)\s*$/gm)) once('vr_heading', { source: '雛形', heading: m[1] }); }
  for (const [s, dir] of Object.entries(skills)) { const md = path.join(dir, 'SKILL.md'); if (!isFile(md)) { skipped.push(`${s} の SKILL.md がない`); continue; }
    const steps = [...fs.readFileSync(md, 'utf8').matchAll(/^### step (\d+-\d+)/gm)].map((m) => m[1]);
    cmd('step の数', 1, { key: s, output: String(steps.length) }); }
  const onDisk = isDir(path.join(folder, 'runs')) ? fs.readdirSync(path.join(folder, 'runs')).filter((x) => /^[1-9]\d*$/.test(x)).map(Number) : [];
  if (!onDisk.length) skipped.push(`記録のフォルダ ${folder} に runs/<回> がない`);
  for (const n of onDisk) { const d = runDir(n);
    const log = path.join(d, '会話の記録.jsonl'); if (isFile(log) && fs.statSync(log).size) file('会話の写し', log, n);
    const out = path.join(d, '出力'); const list = path.join(d, '出力の一覧.json');
    if (isDir(out)) file('出力の写し', out, n, treeHash(out)); else if (isFile(list)) file('出力の写し', list, n);
    const score = path.join(d, '採点.json'); if (!isFile(score)) continue; file('採点の記録', score, n);
    let parsed; try { parsed = JSON.parse(fs.readFileSync(score, 'utf8')); } catch { skipped.push(`回 ${n} の採点の記録が JSON でない`); continue; }
    for (const c of parsed.条件 ?? []) { // 機械の条件の根拠
      if (typeof c.根拠 !== 'string') { skipped.push(`回 ${n} の採点の記録の形が読めない`); continue; }
      if (c.根拠.startsWith('判定者の票')) continue;
      let p = c.根拠.startsWith('会話の記録に、Skill のツールで') ? log : null;
      if (!p) { const m = /^(\[.*\]) の終了コード/.exec(c.根拠); try { p = JSON.parse(m[1]).find((x) => under(d, x) && (x === log || under(out, x)) && fs.existsSync(x)) ?? null; } catch { p = null; } }
      if (p && isFile(p)) once('vr_evidence', { round: n, item_no: Number(c.番号), judge: '', kind: p === log ? '会話の写し' : '出力の写し', path: p });
      else once('vr_evidence', { round: n, item_no: Number(c.番号), judge: '', kind: '指す先がない', path: score });
    } }
  const report = path.join(folder, '検証の報告.html');
  if (isFile(report)) { const h = fs.readFileSync(report, 'utf8'); file('検証の報告', report);
    const tags = h.replace(/<!--[\s\S]*?-->/g, '').match(/<[a-zA-Z][^>]*>/g) ?? []; const styles = [...h.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).concat(tags.map((t) => /\sstyle\s*=\s*"([^"]*)"/i.exec(t)?.[1] ?? ''));
    const refs = tags.filter((t) => /^<(script|img|iframe|source|video|audio|embed)\b[^>]*?\ssrc\s*=\s*["']?(?!data:)[^"'\s>]/i.test(t) || /^<link\b[^>]*?\shref\s*=\s*["']?(?!data:|#)[^"'\s>]/i.test(t)).length
      + styles.reduce((k, s) => k + (s.match(/@import\s|url\(\s*["']?(?!data:|#)/gi)?.length ?? 0), 0);
    cmd('報告の外部参照', 1, { output: String(refs) });
    const section = (name) => new RegExp(`<h2>${name}</h2>([\\s\\S]*?)</section>`).exec(h)?.[1].replace(/<[^>]*>/g, '').trim();
    for (const [key, ok] of [['結論', section('結論')], ['段階ごとの合否と根拠', section('段階ごとの合否と根拠')], ['原因と直した箇所', section('外れの原因と直した箇所')], ['流した回数', /流した回数: \d+/.test(h)]]) if (ok) cmd('報告の中身', 1, { key });
  }
  return { 終える前: before, 終えたあと: after, 出せなかった: skipped };
}

// op「検証の事実を集める」の行を、表の行にする
export function collectVerify(o) {
  const skills = Object.fromEntries(Object.entries(o.skill ?? {}).map(([n, d]) => [n, path.resolve(d)]));
  if (!o.vr || !o.project || !o.folder || !Array.isArray(o.会話の記録) || !Object.keys(skills).length) throw new Error('vr、project、folder、skill、会話の記録(配列。なければ空)が要る');
  if (!isDir(o.folder)) throw new Error(`検証のフォルダがない: ${o.folder}`);
  const r = collect({ vr: o.vr, project: path.resolve(o.project), folder: path.resolve(o.folder), skills, records: o.会話の記録 });
  const name = { vr_event: 'vr_fact_event', vr_cmd: 'vr_fact_cmd', vr_file: 'vr_fact_file', vr_heading: 'vr_fact_heading', vr_evidence: 'vr_fact_evidence', vr_limit: 'vr_fact_limit', vr_prompt_out: 'vr_fact_prompt', vr_material: 'vr_fact_material' };
  const rows = [...r.終える前, ...r.終えたあと].map((x) => ({ 表: name[x.表] ?? x.表, 値: x.値 }));
  const unread = new Map(r.出せなかった.map((why) => [(/判定者の返り値|採点の記録/.test(why) ? '根拠' : /SKILL\.md/.test(why) ? 'step' : '記録') + '|' + why, why]));
  for (const [k, why] of unread) rows.push({ 表: 'vr_fact_unread', 値: { vr: o.vr, scope: k.split('|')[0], why } });
  return { vr: o.vr, rows };
}
