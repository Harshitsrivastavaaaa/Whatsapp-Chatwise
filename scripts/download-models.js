// Downloads AI models from Ollama straight into the project's models/ folder.
//   npm run models                     pick from a list
//   npm run models -- qwen2.5:3b       download by name
// It runs its own short-lived Ollama on a spare port, so an Ollama that is
// already running (with a different models folder) is never touched.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const readline = require('readline');

const { MODELS_DIR } = require('../backend/src/config');

const PORT = 11500;
const URL = `http://127.0.0.1:${PORT}`;

// Sizes are what Ollama downloads for each one
const RECOMMENDED = [
  { name: 'gemma2:2b', size: '1.6 GB', note: 'Default. Good all-rounder' },
  { name: 'qwen2.5:3b', size: '1.9 GB', note: 'Larger, try it if replies are weak' },
  { name: 'qwen2.5:1.5b', size: '1.0 GB', note: 'Small, for PCs short on memory' },
  { name: 'gemma3:1b', size: '0.8 GB', note: 'Smallest and quickest' },
  { name: 'llama3.2:3b', size: '2.0 GB', note: 'Alternative to try' },
  { name: 'phi3:mini', size: '2.2 GB', note: 'Weak at Hinglish in testing' }
];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let server = null;
function stopServer() {
  if (!server?.pid) return;
  try {
    // Ends Ollama and anything it started
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    else server.kill();
  } catch {}
  server = null;
}
process.on('exit', stopServer);
process.on('SIGINT', () => {
  console.log('\nStopped. Anything half-downloaded will resume next time.');
  process.exit(1);
});

async function isUp() {
  try {
    return (await fetch(`${URL}/api/version`, { signal: AbortSignal.timeout(1500) })).ok;
  } catch {
    return false;
  }
}

async function startServer() {
  if (await isUp()) throw new Error(`Port ${PORT} is already in use. Close whatever is using it and try again.`);
  fs.mkdirSync(MODELS_DIR, { recursive: true });
  server = spawn('ollama', ['serve'], {
    env: { ...process.env, OLLAMA_MODELS: MODELS_DIR, OLLAMA_HOST: `127.0.0.1:${PORT}`, OLLAMA_NO_CLOUD: '1' },
    stdio: 'ignore',
    windowsHide: true
  });
  let failed = null;
  server.on('error', (err) => {
    failed = err.code === 'ENOENT' ? new Error('Ollama is not installed. Get it from https://ollama.com and try again.') : err;
  });
  for (let i = 0; i < 60; i++) {
    if (failed) throw failed;
    if (await isUp()) return;
    await wait(1000);
  }
  throw new Error('Ollama did not start. Try again, or restart your PC.');
}

async function installedModels() {
  try {
    const { models } = await (await fetch(`${URL}/api/tags`)).json();
    return models.map((m) => ({ name: m.name.replace(/:latest$/, ''), gb: (m.size / 1e9).toFixed(1) }));
  } catch {
    return [];
  }
}

function showProgress(name, status, completed, total) {
  const width = process.stdout.columns || 80;
  const percent = total ? ` ${Math.floor((completed / total) * 100)}%  ${(completed / 1e9).toFixed(2)} of ${(total / 1e9).toFixed(2)} GB` : '';
  const line = `  ${name}: ${status}${percent}`;
  if (process.stdout.isTTY) process.stdout.write(`\r${line.slice(0, width - 1).padEnd(width - 1)}`);
}

async function pull(name) {
  console.log(`\nDownloading ${name} ...`);
  const res = await fetch(`${URL}/api/pull`, { method: 'POST', body: JSON.stringify({ model: name }) });
  const decoder = new TextDecoder();
  let buffered = '';
  let lastStatus = '';
  for await (const chunk of res.body) {
    buffered += decoder.decode(chunk, { stream: true });
    const lines = buffered.split('\n');
    buffered = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line);
      if (event.error) {
        if (process.stdout.isTTY) process.stdout.write('\n');
        throw new Error(/not found|does not exist|manifest unknown/i.test(event.error) ? `"${name}" is not a model on ollama.com.` : event.error);
      }
      const status = event.status?.startsWith('pulling ') ? 'downloading' : event.status;
      if (!process.stdout.isTTY && status !== lastStatus) console.log(`  ${status}`);
      lastStatus = status;
      showProgress(name, status, event.completed, event.total);
    }
  }
  if (process.stdout.isTTY) process.stdout.write('\n');
  console.log(`  Done: ${name}`);
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (answer) => {
    rl.close();
    resolve(answer.trim());
  }));
}

async function chooseModels(installed) {
  const have = new Set(installed.map((m) => m.name));
  console.log('\nRecommended models:\n');
  RECOMMENDED.forEach((m, i) => {
    const tick = have.has(m.name) ? '  (already downloaded)' : '';
    console.log(`  ${i + 1}. ${m.name.padEnd(14)} ${m.size.padStart(6)}   ${m.note}${tick}`);
  });
  console.log('\nType numbers, like 1 3, or any model name from ollama.com/library.');
  const answer = await ask('Your choice (Enter to cancel): ');
  if (!answer) return [];
  return answer.split(/[\s,]+/).filter(Boolean).map((part) => {
    const number = Number(part);
    return Number.isInteger(number) && RECOMMENDED[number - 1] ? RECOMMENDED[number - 1].name : part;
  });
}

async function main() {
  console.log(`WhatsApp Chatwise model downloader\nModels folder: ${MODELS_DIR}`);
  let names = process.argv.slice(2);
  if (!names.length && !process.stdin.isTTY) throw new Error('Name a model to download, for example: npm run models -- gemma2:2b');

  console.log('Starting Ollama ...');
  await startServer();
  if (!names.length) names = await chooseModels(await installedModels());

  let failures = 0;
  for (const name of [...new Set(names)]) {
    try {
      await pull(name);
    } catch (err) {
      failures++;
      console.log(`  Could not download ${name}: ${err.message}`);
    }
  }

  const installed = await installedModels();
  console.log('\nModels in this project:');
  if (!installed.length) console.log('  (none yet)');
  for (const m of installed) console.log(`  - ${m.name.padEnd(16)} ${m.gb} GB`);
  console.log('\nPick one in the app under AI Assistant > Local Model.');
  if (failures) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(`\n${err.message}`);
    process.exitCode = 1;
  })
  .finally(stopServer);
