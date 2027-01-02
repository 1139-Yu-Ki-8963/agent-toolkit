#!/usr/bin/env node
// 目的: 2 つ以上の zip を同じ場所に置いたときに、「共通」のフォルダのファイルが、どの zip が求める版とも同じかを確かめる。
// 引数: なし(このスクリプトがある「共通」のフォルダを調べる)
// 読むもの: 一覧/<zip の名前>.json(zip が入れた共通のファイルの、パスと中身の値)、共通のフォルダのファイル
// 書くもの: なし
// 終了コード: 0 は、どの zip の一覧とも同じ。1 は、zip の間で版が違うファイルか、一覧と違うファイルがある
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)); const dir = path.join(here, '一覧'); const bad = [];
const lists = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const want = new Map();
for (const l of lists) for (const [p, h] of Object.entries(l.ファイル)) { const w = want.get(p); if (w && w.hash !== h) bad.push(`${p}: zip ${w.zip} と zip ${l.zip} で、版が違う`); else if (!w) want.set(p, { zip: l.zip, hash: h }); }
for (const [p, w] of want) { const f = path.join(here, p); if (!fs.existsSync(f)) bad.push(`${p}: ファイルがない(zip ${w.zip} が使う)`); else if (crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') !== w.hash) bad.push(`${p}: zip ${w.zip} が求める中身と違う`); }
if (!bad.length) { console.log(`共通のファイル ${want.size} 個は、zip ${lists.map((l) => l.zip).join('、')} の一覧と同じ。`); process.exit(0); }
for (const b of [...new Set(bad)]) console.error(b); console.error('共通のファイルの版が合わない。新しいほうの zip を作り直すか、古いほうの zip を入れ直してください。'); process.exit(1);
