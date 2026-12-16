#!/usr/bin/env node
// 目的: write-users-env.mjs の fillTemplate が、雛形に利用者ごとの 3 行(PASSWORD は空)を書くかと、引数がないときに 2 で終わるかを確かめる。
// 引数: なし
// 読むもの: 1 つ上の scripts/write-users-env.mjs と、assets/users.env.template
// 書くもの: なし
// 終了コード: 0 はすべて合格。0 でないときは不合格がある
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillTemplate } from '../write-users-env.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const template = fs.readFileSync(path.join(here, '..', '..', 'assets', 'users.env.template'), 'utf8');
const list = { users: [{ name: 'ADMIN', id: 'admin', role: '管理者' }] };
const { text } = fillTemplate(template, list);
for (const s of ['E2E_USER_ADMIN_ID=admin', 'E2E_USER_ADMIN_ROLE=管理者', 'E2E_USER_ADMIN_PASSWORD=\n']) assert.ok(text.includes(s), `雛形に「${s.trim()}」を書く`);
assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'write-users-env.mjs')], { encoding: 'utf8' }).status, 2, '引数がないときは 2');
console.log('write-users-env.test.mjs: すべて合格');
