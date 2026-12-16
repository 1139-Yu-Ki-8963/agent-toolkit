#!/usr/bin/env node
// 目的: split-diff.mjs の差分が、書き換える前のスキルの step 4-5 の 1 行のプログラムと同じ行を出すことと、差分の行を直しの記録の対ごとに分け、どの対にも当たらない行を直しの記録にない差分にし、判定する差分が 0 件のときに終了コード 3 で終わることを確かめる
// 引数: なし(node --test で実行する)
// 読むもの: 1 つ上の split-diff.mjs
// 書くもの: 環境変数 TMPDIR の下の一時フォルダ(終わる前に消す)
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffFolders, diffText } from '../split-diff.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'split-diff.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'split-diff-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };

// 書き換える前の SKILL.md の step 4-5 が実行していた 1 行のプログラム(差分の形を変えていないことを確かめる元)
const OLD = 'const fs=require("fs"),p=require("path");const[a,b]=process.argv.slice(1);const w=(d,r="")=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?w(p.join(d,e.name),p.join(r,e.name)):[p.join(r,e.name)]);const L=f=>fs.existsSync(f)?fs.readFileSync(f,"utf8").split("\\n"):[];for(const f of[...new Set([...w(a),...w(b)])].sort()){const x=L(p.join(a,f)),y=L(p.join(b,f));if(x.join("\\n")===y.join("\\n"))continue;console.log("=== "+f);const C=a=>{const m=new Map();for(const l of a)if(l)m.set(l,(m.get(l)||0)+1);return m};const cx=C(x),cy=C(y);for(const[l,n]of cx)for(let i=(cy.get(l)||0);i<n;i++)console.log("- "+l);for(const[l,n]of cy)for(let i=(cx.get(l)||0);i<n;i++)console.log("+ "+l)}';

const before = path.join(tmp, 'w', '直す前の写し');
const skill = path.join(tmp, 'skill');
write(path.join(before, 'SKILL.md'), '# メモ\n\nA\nB\nA\n');
write(path.join(before, 'references', 'r.md'), 'x\n');
write(path.join(before, 'old.md'), 'gone\n');
write(path.join(skill, 'SKILL.md'), '# メモの要約\n\nA\nC\n');
write(path.join(skill, 'references', 'r.md'), 'x\n');
write(path.join(skill, 'new.md'), 'added\n');

test('差分の行が、書き換える前の 1 行のプログラムの出力と同じ', () => {
  const old = spawnSync(process.execPath, ['-e', OLD, before, skill], { encoding: 'utf8' });
  assert.equal(diffText(diffFolders(before, skill)), old.stdout);
});

test('差分を対ごとに分け、対に当たらない行を直しの記録にない差分にする', () => {
  const w = path.dirname(before);
  fs.writeFileSync(path.join(w, '承認した直しの記録.json'), JSON.stringify({ 直し: [{ 指摘の番号: '1', ファイル: 'SKILL.md', 前の文: '# メモ', 後の文: '# メモの要約' }, { 指摘の番号: '2', ファイル: 'SKILL.md', 前の文: 'B\nA', 後の文: 'C' }] }));
  const r = spawnSync(process.execPath, [script, w, skill], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(fs.readFileSync(path.join(w, '差分の分け方.json'), 'utf8'));
  assert.deepEqual(j.判定する差分の一覧.map((d) => [d.番号, d.直しの番号, d.消えた行, d.追加した行]), [[1, 0, ['# メモ'], ['# メモの要約']], [2, 1, ['A', 'B'], ['C']]]);
  assert.deepEqual(j.直しの記録にない差分.map((d) => d.ファイル), ['new.md', 'old.md']);
  assert.match(fs.readFileSync(path.join(w, '直す前の写しとの差分.txt'), 'utf8'), /^=== SKILL.md$/m);
  fs.writeFileSync(path.join(w, '承認した直しの記録.json'), JSON.stringify({ 直し: [] }));
  assert.equal(spawnSync(process.execPath, [script, w, skill], { encoding: 'utf8' }).status, 3);
});
