import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backend = path.join(root, 'backend');
const dataDir = path.join(root, '.demo-data', 'mongo-data');
const envPath = path.join(backend, '.env.demo');
const mongoPath = 'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe';
const children = new Set();
let shuttingDown = false;

function portAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

async function assertPortsFree() {
  for (const port of [3003, 5174]) {
    if (!(await portAvailable(port))) throw new Error(`Port ${port} is already occupied. Stop the known ExpertHub process and retry; no process was terminated.`);
  }
}

function ensureEnvironment() {
  if (!fs.existsSync(envPath)) {
    const secret = () => crypto.randomBytes(48).toString('hex');
    const text = [
      'NODE_ENV=development', 'DEMO_MODE=true', 'PORT=3003',
      'BASE_URL=http://localhost:3003', 'FRONTEND_URL=http://localhost:5174',
      'CORS_ORIGIN=http://localhost:5174',
      'MONGODB_URI=mongodb://127.0.0.1:27020/experthub_demo?replicaSet=rs0&directConnection=true',
      `JWT_SECRET=${secret()}`, `JWT_REFRESH_SECRET=${secret()}`,
      'GOOGLE_CLIENT_ID=', 'GOOGLE_CLIENT_SECRET=', 'GOOGLE_REDIRECT_URI=http://localhost:3003/api/v1/auth/google/callback',
      'STRIPE_SECRET_KEY=', 'STRIPE_PUBLISHABLE_KEY=', 'STRIPE_WEBHOOK_SECRET=', '',
    ].join('\n');
    fs.writeFileSync(envPath, text, { flag: 'wx', mode: 0o600 });
  }
  const content = fs.readFileSync(envPath, 'utf8');
  for (const required of ['DEMO_MODE=true', 'experthub_demo', '127.0.0.1:27020', 'PORT=3003']) {
    if (!content.includes(required)) throw new Error(`Refusing to start: backend/.env.demo must explicitly contain ${required}.`);
  }
}

function launch(command, args, options = {}) {
  const child = spawn(command, args, { stdio: 'inherit', ...options });
  children.add(child);
  child.once('exit', () => children.delete(child));
  return child;
}

async function waitFor(predicate, label, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

function stopAll() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);

try {
  if (!fs.existsSync(mongoPath)) throw new Error(`MongoDB executable not found at ${mongoPath}. Install MongoDB Server 8.2 or update scripts/start-demo.mjs to its installed path.`);
  ensureEnvironment();
  await assertPortsFree();
  fs.mkdirSync(dataDir, { recursive: true });
  const mongoWasAlreadyRunning = !(await portAvailable(27020));
  if (!mongoWasAlreadyRunning) {
    const mongoLogFd = fs.openSync(path.join(root, '.demo-data', 'mongod.log'), 'a');
    launch(mongoPath, ['--replSet', 'rs0', '--bind_ip', '127.0.0.1', '--port', '27020', '--dbpath', dataDir, '--quiet'], { stdio: ['ignore', mongoLogFd, mongoLogFd] });
    fs.closeSync(mongoLogFd);
  }
  const bootstrapUri = 'mongodb://127.0.0.1:27020/experthub_demo?directConnection=true';
  const uri = 'mongodb://127.0.0.1:27020/experthub_demo?replicaSet=rs0&directConnection=true';
  const { default: mongoose } = await import('mongoose');
  await waitFor(() => portAvailable(27020).then((free) => !free), 'isolated demo MongoDB');
  await mongoose.connect(bootstrapUri, { serverSelectionTimeoutMS: 1500 });
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (mongoWasAlreadyRunning && (hello.setName !== 'rs0' || hello.isWritablePrimary !== true)) {
      throw new Error('Port 27020 is occupied by a MongoDB server that is not the expected writable rs0 demo primary. No database changes were made.');
    }
    if (!mongoWasAlreadyRunning && !hello.setName) {
      try { await mongoose.connection.db.admin().command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27020' }] } }); } catch (error) {
        if (!String(error.message).includes('already initialized')) throw error;
      }
    }
    await waitFor(async () => {
      try { const state = await mongoose.connection.db.admin().command({ hello: 1 }); return state.isWritablePrimary === true; } catch { return false; }
    }, 'writable demo replica-set primary', 45000);
    if (mongoWasAlreadyRunning) {
      const [demoUsers, demoBookings] = await Promise.all([
        mongoose.connection.db.collection('users').countDocuments({ isDemoAccount: true }),
        mongoose.connection.db.collection('bookings').countDocuments(),
      ]);
      if (demoUsers < 3 || demoBookings < 1) throw new Error('Port 27020 has an rs0 primary but its experthub_demo data does not match the expected populated demo. No database changes were made.');
    }
  } finally { await mongoose.disconnect(); }

  const demoVars = dotenv.parse(fs.readFileSync(envPath));
  const backendEnv = { ...process.env, ...demoVars, NODE_ENV: 'development', ENV_FILE: '.env.demo' };
  const seeded = await new Promise((resolve, reject) => {
    const child = launch(process.execPath, ['scripts/seed-demo.js'], { cwd: backend, env: backendEnv });
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`Demo seeding exited with code ${code}.`)));
  });
  void seeded;

  const frontendEnv = { ...process.env, ...demoVars, VITE_API_BASE_URL: 'http://localhost:3003/api/v1', VITE_DEMO_MODE: 'true', VITE_SOCKET_URL: 'http://localhost:3003' };
  await new Promise((resolve, reject) => {
    const child = launch(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build'], { cwd: path.join(root, 'frontend'), env: frontendEnv });
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`Frontend build exited with code ${code}.`)));
  });
  launch(process.execPath, ['src/server.js'], { cwd: backend, env: backendEnv });
  await waitFor(async () => {
    try { const response = await fetch('http://127.0.0.1:3003/ready'); return response.ok; } catch { return false; }
  }, 'backend readiness');
  launch(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '5174', '--strictPort'], { cwd: path.join(root, 'frontend'), env: frontendEnv });
  await waitFor(async () => {
    try { const response = await fetch('http://127.0.0.1:5174/'); return response.ok; } catch { return false; }
  }, 'frontend preview');
  console.log('\nExpertHub isolated demo is ready: http://localhost:5174');
  console.log('API: http://localhost:3003 | Health: http://localhost:3003/health | Ready: http://localhost:3003/ready');
  console.log('Demo account passwords are stored locally in backend/.demo-credentials.json (ignored by Git).');
  console.log('Press Ctrl+C to stop the demo services.');
  await new Promise(() => {});
} catch (error) {
  console.error(`Demo startup failed: ${error.message}`);
  stopAll();
  process.exitCode = 1;
}
