import { spawn, spawnSync } from 'node:child_process';
import fs, { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const bundlePath = path.join(repoRoot, 'skills', 'web-reader', 'scripts', 'web-reader.js');

function decodeMessageData(data) {
  if (typeof data === 'string') {
    return data;
  }
  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(data);
  }
  if (ArrayBuffer.isView(data)) {
    return new TextDecoder().decode(data.buffer, data.byteOffset, data.byteLength);
  }
  throw new Error('unsupported WebSocket message: ' + data.constructor?.name);
}

export class CdpConnection {
  constructor(webSocketUrl, timeoutMs = 15000) {
    this.webSocketUrl = webSocketUrl;
    this.timeoutMs = timeoutMs;
    this.nextMessageId = 1;
    this.pendingMessages = new Map();
    this.eventListeners = new Map();
    this.closed = false;
    this.closeError = null;
  }

  async connect() {
    this.socket = new WebSocket(this.webSocketUrl);
    this.socket.addEventListener('message', (event) => {
      this.receive(JSON.parse(decodeMessageData(event.data)));
    });
    this.socket.addEventListener('error', () => {
      this.failPending(new Error('CDP WebSocket failed'));
    });
    this.socket.addEventListener('close', (event) => {
      this.closed = true;
      this.closeError = event.reason
        ? new Error('CDP WebSocket closed: ' + event.reason)
        : new Error('CDP WebSocket closed');
      this.failPending(this.closeError);
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('timed out connecting to CDP WebSocket')),
        this.timeoutMs
      );
      this.socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      this.socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('cannot connect to CDP WebSocket'));
      }, { once: true });
    });
  }

  on(eventName, listener) {
    if (!this.eventListeners.has(eventName)) {
      this.eventListeners.set(eventName, new Set());
    }
    this.eventListeners.get(eventName).add(listener);
  }

  off(eventName, listener) {
    this.eventListeners.get(eventName)?.delete(listener);
  }

  receive(message) {
    if (message.id !== undefined) {
      const pending = this.pendingMessages.get(message.id);
      if (!pending) {
        return;
      }
      this.pendingMessages.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) {
        pending.reject(new Error(
          `${message.error.message || 'CDP error'}${message.error.data ? ': ' + message.error.data : ''}`
        ));
      } else {
        pending.resolve(message.result);
      }
      return;
    }
    for (const listener of this.eventListeners.get(message.method) || []) {
      listener(message.params || {});
    }
  }

  send(method, params = {}) {
    if (this.closed) {
      throw this.closeError || new Error('CDP WebSocket is closed');
    }
    const id = this.nextMessageId;
    this.nextMessageId += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingMessages.delete(id);
        reject(new Error('timed out calling ' + method));
      }, this.timeoutMs);
      this.pendingMessages.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  waitForEvent(eventName) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off(eventName, listener);
        reject(new Error('timed out waiting for ' + eventName));
      }, this.timeoutMs);
      const listener = (params) => {
        clearTimeout(timer);
        this.off(eventName, listener);
        resolve(params);
      };
      this.on(eventName, listener);
    });
  }

  failPending(error) {
    for (const pending of this.pendingMessages.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pendingMessages.clear();
  }

  close() {
    if (!this.closed && this.socket?.readyState === WebSocket.OPEN) {
      this.socket.close();
    }
  }
}

function chromeCandidates() {
  if (process.env.WEB_READER_CHROME) {
    return [process.env.WEB_READER_CHROME];
  }
  if (process.platform === 'darwin') {
    return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  }
  if (process.platform === 'win32') {
    return [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
    ];
  }
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];
}

function findChrome() {
  const errors = [];
  for (const candidate of chromeCandidates()) {
    const hasPath = candidate.includes(path.sep) || candidate.includes('/');
    if (hasPath) {
      if (existsSync(candidate)) {
        return candidate;
      }
      errors.push(candidate + ' does not exist');
      continue;
    }
    const lookup = spawnSync('which', [candidate], { encoding: 'utf8' });
    if (lookup.status === 0) {
      return candidate;
    }
    errors.push(candidate + ' is not on PATH');
  }
  throw new Error(
    'cannot find Chrome or Chromium. Set WEB_READER_CHROME to its executable.\n' +
    errors.join('\n')
  );
}

function waitForDebugEndpoint(httpUrl, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = async () => {
      try {
        const response = await fetch(new URL('/json/version', httpUrl));
        if (response.ok) {
          resolve(await response.json());
          return;
        }
      } catch {
      }
      if (Date.now() >= deadline) {
        reject(new Error('timed out waiting for the Chrome debug endpoint'));
        return;
      }
      setTimeout(attempt, 100);
    };
    attempt();
  });
}

async function debugEndpoint(base, pathname, method = 'GET') {
  const response = await fetch(new URL(pathname, base), { method });
  if (!response.ok) {
    throw new Error(`${method} ${pathname} failed with HTTP ${response.status}`);
  }
  return response.json();
}

export async function openDebugTarget(base, timeoutMs = 15000) {
  let target;
  try {
    target = await debugEndpoint(base, '/json/new?about:blank', 'PUT');
  } catch (error) {
    if (!/HTTP 40[45]/.test(error.message)) {
      throw error;
    }
    target = await debugEndpoint(base, '/json/new?about:blank');
  }
  if (!target?.webSocketDebuggerUrl) {
    throw new Error('Chrome did not return a webSocketDebuggerUrl');
  }
  return target;
}

export async function closeDebugTarget(base, targetId) {
  const response = await fetch(new URL(`/json/close/${targetId}`, base));
  if (!response.ok) {
    throw new Error(`closing Chrome target failed with HTTP ${response.status}`);
  }
  await response.text();
}

async function startChrome({ executablePath, headed = false, timeoutMs = 15000 } = {}) {
  const executable = executablePath || findChrome();
  const profile = await mkdtemp(path.join(os.tmpdir(), 'web-reader-chrome-'));
  const child = spawn(executable, [
    headed ? '--headless=false' : '--headless=new',
    '--remote-debugging-port=0',
    '--remote-allow-origins=*',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-gpu',
    'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  const endpoint = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Chrome did not expose a debug endpoint\n' + stderr.slice(-2000)));
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (!match) {
        return;
      }
      clearTimeout(timer);
      const webSocketUrl = new URL(match[1]);
      webSocketUrl.protocol = webSocketUrl.protocol === 'wss:' ? 'https:' : 'http:';
      resolve(webSocketUrl.toString());
    });
  });
  const httpUrl = await endpoint;
  const version = await waitForDebugEndpoint(httpUrl, timeoutMs);
  return {
    child,
    httpUrl,
    timeoutMs,
    version,
    async close() {
      if (child.exitCode === null && child.signalCode === null) {
        await new Promise((resolve) => {
          child.once('exit', resolve);
          child.kill('SIGTERM');
          setTimeout(() => {
            if (child.exitCode === null && child.signalCode === null) {
              child.kill('SIGKILL');
            }
          }, 1000).unref();
        });
      }
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  };
}

export function launchChrome(options = {}) {
  return startChrome(options);
}

export async function attachChrome(url, timeoutMs = 15000) {
  const response = await fetch(new URL('/json/version', url));
  if (!response.ok) {
    throw new Error(`Chrome debug endpoint failed with HTTP ${response.status}`);
  }
  return {
    httpUrl: url,
    timeoutMs,
    version: await response.json(),
    async close() {}
  };
}

function exceptionMessage(details) {
  return details.exception?.description || details.text || 'Runtime.evaluate failed';
}

export async function evaluate(connection, expression) {
  const response = await connection.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (response.exceptionDetails) {
    throw new Error(exceptionMessage(response.exceptionDetails));
  }
  if (response.result.subtype === 'error') {
    throw new Error(response.result.description || 'Runtime.evaluate failed');
  }
  return response.result.value;
}

export async function navigateToPage(connection, url) {
  await connection.send('Page.navigate', { url });
  const deadline = Date.now() + connection.timeoutMs;
  while (Date.now() < deadline) {
    try {
      const state = await evaluate(connection, `({
        href: location.href,
        readyState: document.readyState
      })`);
      if (state.href === url && state.readyState !== 'loading') {
        return;
      }
    } catch {
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('timed out waiting for navigation to ' + url);
}

export async function navigateToHtml(connection, url, html) {
  const origin = new URL(url).origin;
  let interceptionError = null;
  const handler = (params) => {
    const operation = params.request.url === url
      ? connection.send('Fetch.fulfillRequest', {
        requestId: params.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: 'text/html; charset=utf-8' },
          { name: 'Cache-Control', value: 'no-store' }
        ],
        body: Buffer.from(html, 'utf8').toString('base64')
      })
      : connection.send('Fetch.failRequest', {
        requestId: params.requestId,
        errorReason: 'BlockedByClient'
      });
    operation.catch((error) => {
      interceptionError = new Error('could not answer intercepted request: ' + error.message);
    });
  };
  connection.on('Fetch.requestPaused', handler);
  try {
    await connection.send('Fetch.enable', {
      patterns: [{ urlPattern: `${origin}/*`, requestStage: 'Request' }]
    });
    await navigateToPage(connection, url);
    if (interceptionError) {
      throw interceptionError;
    }
  } finally {
    connection.off('Fetch.requestPaused', handler);
  }
}

export async function injectReader(connection) {
  const source = await fs.readFile(bundlePath, 'utf8');
  const expression = `(() => {\n${source}\nreturn window.__webReaderResult;\n})()`;
  return evaluate(connection, expression);
}

export async function extractWithOptions(connection, options = {}) {
  return evaluate(connection, `window.__webReaderExtract(${JSON.stringify(options)})`);
}

export async function withPage(browser, run) {
  const target = await openDebugTarget(browser.httpUrl);
  const connection = new CdpConnection(target.webSocketDebuggerUrl, browser.timeoutMs || 15000);
  try {
    await connection.connect();
    await connection.send('Page.enable');
    await connection.send('Runtime.enable');
    return await run(connection, target);
  } finally {
    connection.close();
    await closeDebugTarget(browser.httpUrl, target.id);
  }
}

export async function withHtmlPage(browser, url, html, run) {
  return withPage(browser, async (connection) => {
    await navigateToHtml(connection, url, html);
    await injectReader(connection);
    return run(connection);
  });
}
