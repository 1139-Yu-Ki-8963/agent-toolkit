#!/usr/bin/env node
// 目的: AI が決めた、件数を数えるサービスが DB から数えるかの答え(件数の答えの JSON)を、形と根拠の行の引用で確かめ、答えで次へ進むか中止するかを決める(step 2-13)
// 引数: "<e2e のフォルダ>" "<件数の答えの JSON>"(作業フォルダで実行する)
// 読むもの: 件数の答えの JSON、<e2e のフォルダ> の下のサービスのファイル(あるかだけ)、根拠の file が指すファイル(根拠の行だけ)、このスクリプトの 1 つ上の assets/e2e-layout.json
// 書くもの: なし(答えが「はい」で形が合うときは、標準出力に「合格: 」で始まる 1 行を出す。形が外れたときは、外れた箇所と直し方を標準エラーに出す。終了コード 1 と 2 のときは、標準エラーの最後に「理由: 」と「ユーザーが次にすること: 」で始まる 2 行を出す)
// 終了コード: 0 は答えが「はい」で形が合う。1 は形が外れたか、答えが「いいえ」か「決まらない」。2 は引数の誤りか、件数の答えの JSON を読めない
// 件数の答えの JSON の形は、リファレンス references/件数を数えるサービスの問い.md の「件数の答えの JSON の形」の章が書く。
import fs from 'node:fs';
import path from 'node:path';
import { e2ePath } from './e2e-layout.mjs';

const stop = (code, reason, next) => { console.error(`理由: ${reason}`); console.error(`ユーザーが次にすること: ${next}`); process.exit(code); };
const ANSWERS = ['はい', 'いいえ', '決まらない'];
const PASSWORD_MARK = '<パスワードの字>';
// サービスのファイルの置き場は、定義 assets/e2e-layout.json の置き場から作る。
// JSON のパスは / で区切るので、OS の区切りの字を / に直して比べる。
const SERVICES = e2ePath('', 'lib/services/**').split(path.sep).join('/');
const text = (v) => typeof v === 'string' && v.trim() !== '';
const ng = (errors, where, what, fix) => errors.push(`${where}: ${what}(直し方: ${fix})`);

// 根拠 { file, line, quote } の行が、quote の字を持つかを確かめる。check-triage-results.mjs の checkEvidence と同じ決まり(あちらは export しないので、ここに同じ処理を書く)。
// file は、e2e のフォルダからのパス、アプリのリポジトリからのパスの順に探す。伏せて読んだ字「<パスワードの字>」を含む引用は、その字で分けた部分が、行の中に引用の順にあればよい。
function checkEvidence(ev, e2e, where, errors) {
  if (!ev || typeof ev !== 'object' || !text(ev.file) || !Number.isInteger(ev.line) || ev.line < 1 || !text(ev.quote)) {
    ng(errors, where, '根拠が { file, line, quote } の形でない', '根拠を、ファイルのパス file と、行の番号 line(1 以上の整数)と、その行にある字 quote の 3 つにする');
    return;
  }
  const full = [path.resolve(e2e, ev.file), path.resolve(e2e, '..', ev.file)].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!full) { ng(errors, where, `根拠のファイル ${ev.file} がない`, 'file を、e2e のフォルダかアプリのリポジトリからのパスで、あるファイルにする'); return; }
  // 根拠のファイルを改行の種類によらず行に分け、指定の行番号の行を取り出すため
  const line = fs.readFileSync(full, 'utf8').split(/\r?\n/)[ev.line - 1];
  if (line === undefined) { ng(errors, where, `${ev.file} に ${ev.line} 行目がない`, `line を、${ev.file} の行の数以下にする`); return; }
  const parts = ev.quote.split(PASSWORD_MARK).filter((s) => s !== '');
  // 伏せた字のほかの字が 2 字より少ない引用は、どの行にも当たりうるので受けない。
  let at = 0;
  const inOrder = parts.every((p) => { const i = line.indexOf(p, at); if (i < 0) return false; at = i + p.length; return true; });
  if (parts.join('').length < 2 || !inOrder) ng(errors, where, `${ev.file} の ${ev.line} 行目が、引用「${ev.quote}」を持たない`, `quote を、${ev.file} の ${ev.line} 行目にある 2 字以上の字にするか、line を、引用がある行にする`);
}

const [e2e, json, ...extra] = process.argv.slice(2);
if (!e2e || !json || extra.length > 0) {
  stop(2, '件数の答えを確かめるスクリプトの呼び出しが誤っている(引数が "<e2e のフォルダ>" と "<件数の答えの JSON>" の 2 つでない)。', 'node "<SKILL.md があるフォルダ>/scripts/check-count-service.mjs" "<e2e のフォルダ>" "<件数の答えの JSON>" の形で、作業フォルダで、もう一度実行する。');
}
// e2e のフォルダがないと、サービスのファイルと根拠を探せないので、引数の誤りとする。
if (!fs.existsSync(e2e) || !fs.statSync(e2e).isDirectory()) {
  stop(2, `件数の答えを確かめるスクリプトの引数の e2e のフォルダ ${e2e} がない。`, 'e2e のフォルダのパスを、作業フォルダからのパスか絶対パスにして、もう一度実行する。');
}
let r;
try { r = JSON.parse(fs.readFileSync(json, 'utf8')); } catch (e) {
  stop(2, `${json} を JSON として読めない(${e.code ?? e.message})。`, '件数の答えの JSON を、リファレンス references/件数を数えるサービスの問い.md の「件数の答えの JSON の形」の章の形で書き直してから、もう一度実行する。');
}

// 答えによらず、先に形をすべて確かめ、答えで分けるのは形が合うときだけにする。
const errors = [];
if (!r || typeof r !== 'object' || Array.isArray(r)) ng(errors, '件数の答え', 'JSON がオブジェクトでない', '工程、答え、サービスのファイル、根拠の 4 つの欄を持つオブジェクトにする');
else {
  if (!text(r.工程)) ng(errors, '工程', '欄「工程」がないか、空', '欄「工程」に、確定した依頼の工程を書く');
  if (!ANSWERS.includes(r.答え)) ng(errors, '答え', `答え「${r.答え}」が ${ANSWERS.join('、')} のどれでもない`, `答えを、${ANSWERS.join('、')} のどれかにする`);
  const f = r.サービスのファイル;
  // e2e のフォルダの外と、lib/services/ の外を指すパスを、サービスのファイルとして受けないため。
  if (!text(f) || path.isAbsolute(f) || f.split('/').some((x) => x === '..' || x === '.' || x === '') || !f.startsWith(SERVICES)) ng(errors, 'サービスのファイル', `サービスのファイル「${f}」が、e2e のフォルダからの ${SERVICES} の下のパスでない`, `サービスのファイルを、${SERVICES} の下の、件数を数えるサービスのファイルの e2e のフォルダからのパスにする`);
  else if (!fs.existsSync(path.join(e2e, f)) || !fs.statSync(path.join(e2e, f)).isFile()) ng(errors, 'サービスのファイル', `サービスのファイル ${f} が、e2e のフォルダにない`, 'サービスのファイルを、あるファイルのパスにする');
  if (!Array.isArray(r.根拠) || r.根拠.length === 0) ng(errors, '根拠', '根拠が 1 件もない', '確かめた場所を { file, line, quote } の配列で 1 件以上書く');
  else r.根拠.forEach((ev, k) => checkEvidence(ev, e2e, `根拠[${k}]`, errors));
}
for (const e of errors) console.error(e);
if (errors.length > 0) stop(1, `件数の答えが確かめに合わない(${errors.join(' / ')})。`, '`lib/services/` のサービスのファイルを読み直し、件数の答えの JSON を直してから、もう一度実行する。');

// 引用はパスワードを伏せた字を含みうるので、理由には根拠の file と line だけを並べる。
const where = r.根拠.map((ev) => `${ev.file}:${ev.line}`).join('、');
if (r.答え === 'いいえ') stop(1, `${r.サービスのファイル} が、DB から数えずに件数のファイルを書いている(${where})。`, 'setting-up-e2e-test-harness で件数を数えるサービスを直してから、もう一度依頼する。');
if (r.答え === '決まらない') stop(1, `\`lib/services/\` のサービスのファイルから、件数を数えるサービスが DB から数えるかが決まらない(${where})。`, 'setting-up-e2e-test-harness で件数を数えるサービスを確かめてから、もう一度依頼する。');
console.log(`合格: 件数を数えるサービス ${r.サービスのファイル} が DB から数える(${json})`);
process.exit(0);
