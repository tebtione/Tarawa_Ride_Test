import fs from 'node:fs/promises';

const workspace = 'C:\\Users\\tebak\\OneDrive\\Desktop\\Tarawa_Ride_Test\\.tarawa-browser-qual-2026-12-28';
const evidenceFile = `${workspace}\\browser-evidence.json`;
const screenshotFile = `${workspace}\\synthetic-browser.png`;

async function waitFor(url, timeoutMs = 20000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try { const response = await fetch(url); if (response.ok) return await response.json(); } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const targets = await waitFor('http://127.0.0.1:9222/json/list');
const page = targets.find(target => target.type === 'page');
if (!page) throw new Error('No Chrome page target was available.');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let nextId = 1;
const pending = new Map();
const requests = [];
const failures = [];
const consoleMessages = [];
const exceptions = [];

ws.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const waiter = pending.get(message.id);
    if (waiter) { pending.delete(message.id); message.error ? waiter.reject(new Error(message.error.message)) : waiter.resolve(message.result); }
    return;
  }
  if (message.method === 'Network.requestWillBeSent') {
    requests.push({ url: message.params.request.url, type: message.params.type, requestId: message.params.requestId });
  } else if (message.method === 'Network.loadingFailed') {
    failures.push({ requestId: message.params.requestId, errorText: message.params.errorText, blockedReason: message.params.blockedReason || null });
  } else if (message.method === 'Runtime.consoleAPICalled') {
    consoleMessages.push(message.params.args.map(arg => arg.value ?? arg.description ?? '').join(' '));
  } else if (message.method === 'Runtime.exceptionThrown') {
    exceptions.push(message.params.exceptionDetails.text);
  }
};

function command(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await command('Page.enable');
await command('Runtime.enable');
await command('Network.enable', { maxPostDataSize: 65536 });
await command('Page.navigate', { url: 'http://127.0.0.1:4173/' });
await new Promise(resolve => setTimeout(resolve, 8000));

const state = await command('Runtime.evaluate', {
  expression: `JSON.stringify({title: document.title, href: location.href, readyState: document.readyState, rootText: (document.getElementById('root')?.innerText || '').slice(0, 500), bodyText: (document.body?.innerText || '').slice(0, 500), rootChildren: document.getElementById('root')?.childElementCount ?? 0})`,
  returnByValue: true,
});
const rendered = JSON.parse(state.result.value);
const screenshot = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
await fs.writeFile(screenshotFile, Buffer.from(screenshot.data, 'base64'));

const externalRequests = requests.filter(request => {
  try { const url = new URL(request.url); return url.protocol.startsWith('http') && url.hostname !== '127.0.0.1' && url.hostname !== 'localhost'; } catch { return false; }
});

const evidence = {
  runId: '2026-12-28-browser-qualification',
  url: 'http://127.0.0.1:4173/',
  rendered,
  screenshots: [screenshotFile],
  externalRequests,
  requestCount: requests.length,
  networkFailures: failures,
  consoleMessages,
  exceptions,
  firebaseRequestMatches: requests.filter(request => /firebase|googleapis|google\.com|gstatic/i.test(request.url)).map(request => request.url),
};
await fs.writeFile(evidenceFile, JSON.stringify(evidence, null, 2));
ws.close();

process.stdout.write(JSON.stringify({ ...evidence, screenshots: [screenshotFile] }) + '\n');
