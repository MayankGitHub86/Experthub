import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import dotenv from 'dotenv';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backend = path.join(root, 'backend');
const envPath = path.join(backend, '.env.demo');
if (!fs.existsSync(envPath)) {
  console.error('Demo reset refused: backend/.env.demo is missing. Start the isolated demo first.');
  process.exit(1);
}
const result = spawnSync(process.execPath, ['scripts/seed-demo.js', '--reset'], {
  cwd: backend,
  env: { ...process.env, ...dotenv.parse(fs.readFileSync(envPath)), NODE_ENV: 'development', ENV_FILE: '.env.demo' },
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
