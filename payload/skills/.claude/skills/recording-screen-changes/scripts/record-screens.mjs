#!/usr/bin/env node
// 目的: 依頼の JSON に従って、作業の前の写真と記録を残すか、作業の後の写真を撮って前と比べ、結果.json とレポートを書き、呼び出す側が読む行を出す。
// 引数: --request "<依頼の JSON のパス>" --tmp "<一時フォルダ>" [--repo "<依頼にアプリのリポジトリも証跡のフォルダもないときに使うリポジトリ>"]
// 読むもの: 依頼の JSON、<アプリのリポジトリ>/e2e/ の準備、証跡のフォルダの前の記録.json と前の写真/ と前の部品/、references/ の形のファイル
// 書くもの: <アプリのリポジトリ>/e2e/reports/作業の前後/<日時>/、同じ 作業の前後/.gitignore(フォルダを初めて作るときだけ)、<一時フォルダ>/出力.json、e2e/info/作業の前後の設定.json(ないときだけ)
// 終了コード: 0 は書いた。2 は呼び出しの誤り(引数か依頼の JSON の形)。5 はそのほかの中止。2 と 5 は、理由とユーザーが次にすることを標準エラーに出す
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { capture } from './capture-screens.mjs';
import { EVIDENCE_DIR, Stop, checkShape, compareShots, loadSettings, loadTools, posix, readJson, sha256, writeNewJson } from './screen-lib.mjs';
import { compareParts } from './compare-parts.mjs';
import { renderReport } from './render-report.mjs';

const isText = (v) => typeof v === 'string' && v.trim() !== '';
// 修正は、文か、番号とファイルを持つ形({"番号","文","ファイル"})のどちらかで受け取る。
const isFix = (v) => isText(v) || (v && Number.isInteger(v.番号) && v.番号 > 0 && isText(v.文) && Array.isArray(v.ファイル) && v.ファイル.every(isText));
const bad = (what) => new Stop(`依頼の JSON の形が違う(${what})`, '依頼の JSON を直してから、もう一度実行する', 2);

export function checkRequest(r) {
  if (!r || (r.動作 !== '前' && r.動作 !== '後')) throw bad('動作は「前」か「後」');
  if (r.動作 === '前') {
    if (!isText(r.アプリのリポジトリ) || !path.isAbsolute(r.アプリのリポジトリ)) throw bad('アプリのリポジトリは絶対パス');
    if (!Array.isArray(r.画面) || r.画面.length === 0) throw bad('画面は 1 件以上の配列');
    const seen = new Set();
    for (const s of r.画面) {
      if (!s || !isText(s.パス) || !s.パス.startsWith('/') || s.パス.startsWith('//')) throw bad('画面のパスは / で始まるアプリの中のパス');
      if (seen.has(s.パス)) throw bad(`画面のパス ${s.パス} が 2 回ある`);
      seen.add(s.パス);
      if (s.利用者の候補 !== undefined && !(Array.isArray(s.利用者の候補) && s.利用者の候補.every(isText))) throw bad('利用者の候補は文字列の配列');
    }
  } else {
    if (r.証跡のフォルダ !== undefined && !(isText(r.証跡のフォルダ) && path.isAbsolute(r.証跡のフォルダ))) throw bad('証跡のフォルダは絶対パス');
    if (r.修正の一覧 !== undefined && !(Array.isArray(r.修正の一覧) && r.修正の一覧.every((m) => m && isText(m.パス) && Array.isArray(m.修正) && m.修正.every(isFix)))) throw bad('修正の一覧は {"パス","修正":[文か {"番号","文","ファイル"}]} の配列');
    if (r.画面が決まらない修正 !== undefined && !(Array.isArray(r.画面が決まらない修正) && r.画面が決まらない修正.every(isFix))) throw bad('画面が決まらない修正は、文か {"番号","文","ファイル"} の配列');
  }
  return r;
}

function needKit(repo) {
  const e2e = path.join(repo, 'e2e');
  for (const f of ['lib/run-e2e.mjs', 'e2e.config.ts', 'node_modules']) {
    if (!fs.existsSync(path.join(e2e, f))) throw new Stop(`${path.join(e2e, f)} がない(e2e/ の仕組みがない)`, 'E2E テストを実行する仕組みを作ってから、もう一度実行する');
  }
  return e2e;
}

// e2e/lib/users.mjs の利用者の名前と役割だけを読む。ID とパスワードは読み出さない。
async function loadUsers(e2e) {
  const file = path.join(e2e, 'lib', 'users.mjs');
  if (!fs.existsSync(file)) return [];
  try {
    const m = await import(pathToFileURL(file).href);
    return (m.loginUsers ?? m.users ?? []).map((u) => ({ name: u.name, role: u.role }));
  } catch (e) {
    throw new Stop(`${file} を読み込めない`, 'e2e/ の利用者の部品が動くかを確かめてから、もう一度実行する');
  }
}

export function candidatesFor(screen, users) {
  if (screen.利用者の候補?.length) {
    const names = screen.利用者の候補.flatMap((c) => {
      const hit = users.filter((u) => u.name === c || u.role === c);
      return hit.length ? hit.map((u) => u.name) : [];
    });
    return [...new Set(names)];
  }
  return users.length ? users.map((u) => u.name) : ['なし'];
}

// 画面の識別は、パスから作る。番号は、前の記録の並びの通し番号。
const screenId = (p) => `screen-${sha256(p).slice(0, 12)}`;
const screenNo = (i) => `画面${String(i + 1).padStart(2, '0')}`;
const REPEATS = [1, 2];
// 画面ごとの利用者の候補を順に試し、開けた利用者の写真を返す。各幅を 2 回開いて撮り、2 枚が違う幅は「安定しない」にする。
async function shoot(e2e, tmp, screens, widths, masks, seen) {
  const results = screens.map((s) => ({ user: null, reason: s.candidates.length ? '開けない' : '利用者の候補が e2e/ の利用者にいない', widths: null }));
  for (let k = 0; screens.some((s, i) => !results[i].widths && s.candidates[k] !== undefined); k++) {
    const byUser = new Map();
    screens.forEach((s, i) => {
      if (results[i].widths || s.candidates[k] === undefined) return;
      const user = s.candidates[k];
      if (!byUser.has(user)) byUser.set(user, []);
      byUser.get(user).push(i);
    });
    for (const [user, indexes] of byUser) {
      const captures = indexes.flatMap((i) => widths.flatMap((width) => REPEATS.map((n) => ({
        id: `s${i}-w${width}-${n}`, url: screens[i].パス, width, user, masks: masks.filter((m) => m.パス === screens[i].パス).map((m) => m.セレクタ),
      }))));
      const got = await capture(e2e, tmp, captures);
      for (const i of indexes) {
        const perWidth = [];
        let closed = null;
        for (const width of widths) {
          const [a, b] = REPEATS.map((n) => got.get(`s${i}-w${width}-${n}`));
          if (!a.missing || !b.missing) seen.ran = true;
          const failed = [a, b].find((r) => !r.ok || r.closed);
          if (failed) {
            closed = failed.closed || (failed.missing ? (user === 'なし' ? 'テストが動かなかった' : `利用者 ${user} でログインできないか、テストが動かなかった`) : `開くときに失敗した(${failed.error})`);
            break;
          }
          let stable = a.stable && b.stable;
          if (stable && a.sha256 !== b.sha256) stable = !(await compareShots(fs.readFileSync(a.file), fs.readFileSync(b.file))).changed;
          perWidth.push({ width, stable, file: a.file, sha256: a.sha256, environment: a.environment, parts: a.parts ?? null });
        }
        if (closed) results[i].reason = closed;
        else results[i] = { user, reason: null, widths: perWidth };
      }
    }
  }
  return results;
}

const stateOf = (r) => (!r.widths ? '開けない' : r.widths.every((w) => w.stable) ? '撮れた' : '安定しない');
const reasonOf = (r) => (!r.widths ? r.reason : r.widths.every((w) => w.stable) ? null : `2 回開いて撮った写真が違う(幅 ${r.widths.filter((w) => !w.stable).map((w) => w.width).join('、')})`);
const pad = (n) => String(n).padStart(2, '0');
const local = (d) => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const launched = (seen) => {
  if (!seen.ran) throw new Stop('e2e の実行が、1 つの画面の結果も書かずに終わった', 'e2e/ の準備の確かめが通るかを確かめる。サンドボックスがブラウザの起動かサーバーの待ち受けを止めたときは、サンドボックスの外で実行する');
};

async function before(req, tmp) {
  const repo = path.resolve(req.アプリのリポジトリ);
  const e2e = needKit(repo);
  const settings = loadSettings(repo);
  const users = await loadUsers(e2e);
  const screens = req.画面.map((s) => ({ ...s, 名前: isText(s.名前) ? s.名前 : s.パス, candidates: candidatesFor(s, users) }));
  const seen = { ran: false };
  const shots = await shoot(e2e, tmp, screens, settings.撮る幅, settings.隠す箇所, seen);
  launched(seen);
  if (shots.every((r) => !r.widths)) {
    throw new Stop(`1 つの画面も開けなかった(${screens.map((s, i) => `${s.パス}: ${shots[i].reason}`).join('、')})`, '画面のパス、利用者、アプリの起動を確かめてから、もう一度実行する');
  }
  const base = path.join(repo, ...EVIDENCE_DIR);
  if (!fs.existsSync(base)) {
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(base, '.gitignore'), '*\n', { flag: 'wx' });
  }
  const now = new Date();
  let dir = path.join(base, stamp(now));
  for (let n = 2; fs.existsSync(dir); n++) dir = path.join(base, `${stamp(now)}-${n}`);
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(dir, '前の写真'));
  fs.mkdirSync(path.join(dir, '前の部品'));
  const environment = shots.find((r) => r.widths).widths[0].environment;
  const record = {
    撮った日時: local(now),
    画面: screens.map((s, i) => ({
      識別: screenId(s.パス), 番号: screenNo(i), パス: s.パス, 名前: s.名前, 利用者: shots[i].user, 状態: stateOf(shots[i]), 理由: reasonOf(shots[i]),
      写真: settings.撮る幅.map((width) => {
        const w = shots[i].widths?.find((x) => x.width === width);
        if (!w) return { 幅: width, ファイル: null, sha256: null, 安定: false };
        const file = `前の写真/画面${pad(i + 1)}-${width}.png`;
        fs.copyFileSync(w.file, path.join(dir, file), fs.constants.COPYFILE_EXCL);
        const parts = `前の部品/画面${pad(i + 1)}-${width}.json`;
        writeNewJson(path.join(dir, parts), w.parts ?? []);
        return { 幅: width, ファイル: file, sha256: w.sha256, 安定: w.stable, 部品: parts };
      }),
      利用者の候補: s.利用者の候補 ?? null,
    })),
    幅: settings.撮る幅,
    隠す箇所: settings.隠す箇所,
    環境: environment,
  };
  writeNewJson(path.join(dir, '前の記録.json'), record);
  checkShape('前の記録', path.join(dir, '前の記録.json'));
  const lines = [`証跡のフォルダ: ${dir}`,
    ...record.画面.map((s) => `画面: ${s.名前}(${s.パス}) ${s.状態}、利用者 ${s.利用者 ?? '決まらない'}${s.理由 ? `、理由: ${s.理由}` : ''}`),
    `反映の方法: ${settings.反映の方法}`];
  return { lines, out: { アプリのリポジトリ: posix(repo), 証跡のフォルダ: posix(dir), 後のフォルダ: null } };
}

function newestEvidence(repo) {
  const base = path.join(repo, ...EVIDENCE_DIR);
  const found = fs.existsSync(base) ? fs.readdirSync(base).map((n) => path.join(base, n))
    .filter((d) => fs.existsSync(path.join(d, '前の記録.json'))) : [];
  if (!found.length) throw new Stop(`${base} に作業の前の証跡がない`, '作業の前を撮ってから、画面を直し、もう一度実行する');
  // 記録を書いた時刻の新しい順で、いちばん新しい証跡を選ぶ。
  return found.sort((a, b) => fs.statSync(path.join(a, '前の記録.json')).mtimeMs - fs.statSync(path.join(b, '前の記録.json')).mtimeMs).at(-1);
}

const envNames = (a, b) => ['platform', 'browserVersion', 'devicePixelRatio', 'locale', 'timezone'].filter((k) => a[k] !== b[k]);

export function screenResult(widths) {
  if (widths.some((w) => w.結果 === '変わった')) return '変わった';
  return widths.some((w) => w.結果 === '比べられない') ? '比べられない' : '変わらない';
}
// 撮った画面のどれにも当たらない修正を、画面のパスごとにまとめる。パスの決まらない修正は、パスを null にする。
export function unplaced(screens, fixes, loose) {
  const out = (fixes ?? []).filter((f) => f.修正.length > 0 && !screens.some((s) => s.パス === f.パス)).map((f) => ({ パス: f.パス, 修正: f.修正 }));
  return loose?.length ? [...out, { パス: null, 修正: loose }] : out;
}
// 撮った画面の修正も、画面が決まらない修正も 1 件もないときは、変わらなくても疑わない。
export function suspicion(screens, fixes, loose) {
  if ((fixes || loose) && !loose?.length && !(fixes ?? []).some((f) => f.修正.length > 0 && screens.some((s) => s.パス === f.パス))) return false;
  return !screens.some((s) => s.結果 === '変わった') && screens.some((s) => s.結果 === '変わらない');
}

async function after(req, tmp, repoHint) {
  const given = req.証跡のフォルダ ? path.resolve(req.証跡のフォルダ) : newestEvidence(path.resolve(req.アプリのリポジトリ ?? repoHint ?? process.cwd()));
  const record = readJson(path.join(given, '前の記録.json'), '前の記録');
  checkShape('前の記録', path.join(given, '前の記録.json'));
  // 証跡のフォルダは <リポジトリ>/e2e/reports/作業の前後/<日時> なので、4 つ上がアプリのリポジトリ。
  const repo = path.resolve(given, '..', '..', '..', '..');
  const e2e = needKit(repo);
  const settings = loadSettings(repo);
  const users = await loadUsers(e2e);
  const screens = record.画面.map((s) => ({
    ...s,
    candidates: s.利用者 ? [s.利用者] : candidatesFor({ 利用者の候補: s.利用者の候補 ?? undefined }, users),
  }));
  const seen = { ran: false };
  const shots = await shoot(e2e, tmp, screens, record.幅, record.隠す箇所, seen);
  launched(seen);
  // 前からある「後-<番号>」の次の番号を使う。
  const numbers = fs.readdirSync(given).map((n) => Number(/^後-(\d+)$/.exec(n)?.[1] ?? 0));
  const name = `後-${Math.max(0, ...numbers) + 1}`;
  const dir = path.join(given, name);
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(dir, '後の写真'));
  fs.mkdirSync(path.join(dir, '違う所'));
  fs.mkdirSync(path.join(dir, '後の部品'));
  const out = [];
  for (const [i, s] of screens.entries()) {
    const widths = [];
    for (const [j, width] of record.幅.entries()) {
      const prev = s.写真[j];
      const now = shots[i].widths?.find((x) => x.width === width);
      const item = { 幅: width, 結果: '比べられない', 理由: null, 前の写真: null, 後の写真: null, 違う所: null, 変更点: null };
      const reasons = [];
      const prevFile = prev.ファイル ? path.join(given, prev.ファイル) : null;
      if (s.状態 === '開けない') reasons.push(`作業の前は開けなかった(${s.理由})`);
      else if (!prevFile || !fs.existsSync(prevFile)) reasons.push('前の写真がない');
      else {
        item.前の写真 = prev.ファイル;
        if (sha256(fs.readFileSync(prevFile)) !== prev.sha256) reasons.push('前の写真が記録と違う');
        if (!prev.安定) reasons.push('作業の前の写真が安定しない');
      }
      if (!now) reasons.push(`作業の後は開けない(${shots[i].reason})`);
      else {
        const file = `${name}/後の写真/画面${pad(i + 1)}-${width}.png`;
        fs.copyFileSync(now.file, path.join(given, file), fs.constants.COPYFILE_EXCL);
        item.後の写真 = file;
        writeNewJson(path.join(dir, '後の部品', `画面${pad(i + 1)}-${width}.json`), now.parts ?? []);
        if (!now.stable) reasons.push('作業の後の写真が安定しない');
        const names = envNames(record.環境, now.environment);
        if (names.length) reasons.push(`作業の前と環境(${names.join('、')})が違う`);
      }
      if (reasons.length) item.理由 = reasons.join('。');
      else {
        const r = await compareShots(fs.readFileSync(prevFile), fs.readFileSync(now.file));
        item.結果 = r.changed ? '変わった' : '変わらない';
        if (r.beforeSize[1] !== r.afterSize[1]) item.理由 = `ページの高さが ${r.beforeSize[1]}px から ${r.afterSize[1]}px に変わった`;
        if (r.changed && r.overlay) {
          item.違う所 = `${name}/違う所/画面${pad(i + 1)}-${width}.png`;
          fs.writeFileSync(path.join(given, item.違う所), r.overlay, { flag: 'wx' });
        }
        // 部品の記録がない古い証跡では、変更点を出さない。
        const parts = prev.部品 ? path.join(given, prev.部品) : null;
        if (r.changed && parts && fs.existsSync(parts)) item.変更点 = compareParts(readJson(parts, '前の部品'), now.parts ?? []);
      }
      widths.push(item);
    }
    const fixes = req.修正の一覧 || req.画面が決まらない修正 ? (req.修正の一覧 ?? []).filter((m) => m.パス === s.パス).flatMap((m) => m.修正) : null;
    out.push({ 識別: s.識別, 番号: s.番号, パス: s.パス, 名前: s.名前, 利用者: s.利用者 ?? shots[i].user, 結果: screenResult(widths), 後の状態: stateOf(shots[i]), 修正: fixes, 幅ごと: widths });
  }
  const result = { 前の日時: record.撮った日時, 後の日時: local(new Date()), 反映されていない疑い: suspicion(out, req.修正の一覧, req.画面が決まらない修正), 画面: out };
  const rest = unplaced(out, req.修正の一覧, req.画面が決まらない修正);
  if (rest.length) result.撮った画面にない修正 = rest;
  writeNewJson(path.join(dir, '結果.json'), result);
  checkShape('結果', path.join(dir, '結果.json'));
  const report = path.join(dir, '作業の前後のレポート.html');
  fs.writeFileSync(report, renderReport(result, given), { flag: 'wx' });
  const lines = [`レポート: ${report}`, `結果: ${path.join(dir, '結果.json')}`,
    ...out.map((s) => {
      const why = [...new Set(s.幅ごと.filter((w) => w.理由).map((w) => `幅 ${w.幅}: ${w.理由}`))];
      return `画面: ${s.名前}(${s.パス}) ${s.結果}${why.length ? `、理由: ${why.join(' / ')}` : ''}`;
    })];
  if (result.反映されていない疑い) lines.push('反映されていない疑い: 直しが画面に反映されていない疑いがある(変わった画面が 1 つもない)');
  return { lines, out: { アプリのリポジトリ: posix(repo), 証跡のフォルダ: posix(given), 後のフォルダ: posix(dir) } };
}

export async function record(requestFile, tmp, repoHint) {
  const given = readJson(requestFile, '依頼の JSON');
  await loadTools();
  checkShape('依頼', requestFile, 2);
  // 作業の前の依頼がアプリのリポジトリを持たないときは、--repo のフォルダを使う。
  if (given.動作 === '前' && !given.アプリのリポジトリ && repoHint) given.アプリのリポジトリ = path.resolve(repoHint);
  const req = checkRequest(given);
  return req.動作 === '前' ? before(req, tmp) : after(req, tmp, repoHint);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const get = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : undefined; };
  try {
    const request = get('--request');
    const tmp = get('--tmp');
    if (!request || !tmp) throw new Stop('引数 --request か --tmp がない', 'node record-screens.mjs --request "<依頼の JSON>" --tmp "<一時フォルダ>" の形で実行する', 2);
    const { lines, out } = await record(path.resolve(request), path.resolve(tmp), get('--repo'));
    const outFile = path.join(path.resolve(tmp), '出力.json');
    fs.writeFileSync(outFile, JSON.stringify({ ...out, 表示の行: lines }));
    checkShape('出力', outFile);
    console.log(lines.join('\n'));
  } catch (e) {
    console.error(`理由: ${e instanceof Stop ? e.message : `想定していない失敗(${String(e.message).split('\n')[0]})`}`);
    console.error(`ユーザーが次にすること: ${e.next ?? 'e2e/ の準備と、証跡のフォルダに書けるかを確かめてから、もう一度実行する'}`);
    process.exit(e.code === 2 ? 2 : 5);
  }
}
