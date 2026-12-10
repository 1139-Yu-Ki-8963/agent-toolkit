import path from 'node:path';
import { defineConfig } from '@playwright/test';
const AUTH_FILE = path.join(__dirname, '.auth', 'user.json');
export default defineConfig({ use: { storageState: AUTH_FILE } });
