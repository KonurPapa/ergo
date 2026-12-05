import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import { SteeringQueue } from '../src/lib/agentPipeline/steeringQueue.ts';
import { handleDevServerProxy } from '../bridge/preview.ts';

test('SteeringQueue pause/waitIfPaused/resume halts mid-flight without dropping messages', async () => {
  const sq = new SteeringQueue();
  sq.attach('run-test-1');

  assert.equal(sq.isPaused(), false);
  await sq.waitIfPaused(); // resolves immediately when unpaused

  sq.pause();
  assert.equal(sq.isPaused(), true);

  let resumed = false;
  const waiting = sq.waitIfPaused().then(() => {
    resumed = true;
  });

  await new Promise((r) => setTimeout(r, 20));
  assert.equal(resumed, false, 'waitIfPaused must stay blocked until resume()');

  sq.push('Focus on unit tests only');
  assert.equal(sq.pending().length, 1);

  sq.resume();
  await waiting;
  assert.equal(resumed, true);
  assert.equal(sq.isPaused(), false);

  const delivered = sq.drainTexts('manager');
  assert.equal(delivered.length, 1);
  assert.match(delivered[0], /Focus on unit tests only/);
  assert.equal(sq.history().length, 1);
});

test('SteeringQueue waitIfPaused rejects with AbortError if aborted while paused', async () => {
  const sq = new SteeringQueue();
  sq.pause();
  const ac = new AbortController();
  const p = sq.waitIfPaused(ac.signal);
  ac.abort();
  await assert.rejects(p, (err: any) => err?.name === 'AbortError');
});

test('handleDevServerProxy injects CONSOLE_BRIDGE_SCRIPT into localhost HTML and blocks unsafe ports', async () => {
  const upstream = http.createServer((req, res) => {
    if (req.url === '/data.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<html><head><title>App</title></head><body><h1>Hello</h1></body></html>');
  });

  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()));
  const upAddr = upstream.address();
  assert.ok(upAddr && typeof upAddr === 'object');
  const targetPort = upAddr.port;

  const proxy = http.createServer(async (req, res) => {
    const url = req.url || '/';
    const rest = url.replace(/^\/proxy\/\d+/, '') || '/';
    const portNum = Number(/^\/proxy\/(\d+)/.exec(url)?.[1] || 0);
    const pAddr = proxy.address();
    const ownPort = pAddr && typeof pAddr === 'object' ? pAddr.port : undefined;
    await handleDevServerProxy(req, res, portNum, rest, ownPort);
  });
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', () => resolve()));
  const proxyAddr = proxy.address();
  assert.ok(proxyAddr && typeof proxyAddr === 'object');
  const proxyPort = proxyAddr.port;

  try {
    const htmlRes = await fetch(`http://127.0.0.1:${proxyPort}/proxy/${targetPort}/`);
    assert.equal(htmlRes.status, 200);
    const htmlBody = await htmlRes.text();
    assert.match(htmlBody, /ergoPreview:'console'/);
    assert.match(htmlBody, /Fetch failed/);
    assert.match(htmlBody, /<h1>Hello<\/h1>/);

    const jsonRes = await fetch(`http://127.0.0.1:${proxyPort}/proxy/${targetPort}/data.json`);
    assert.equal(jsonRes.status, 200);
    assert.deepEqual(await jsonRes.json(), { ok: true });

    // Refuses mutating HTTP methods (POST/DELETE) on dev-server proxy
    const postRes = await fetch(`http://127.0.0.1:${proxyPort}/proxy/${targetPort}/`, { method: 'POST', body: 'x' });
    assert.equal(postRes.status, 405);

    // Refuses proxying own bridge port
    const selfRes = await fetch(`http://127.0.0.1:${proxyPort}/proxy/${proxyPort}/`);
    assert.equal(selfRes.status, 400);

    // Refuses privileged port (<1024)
    const lowRes = await fetch(`http://127.0.0.1:${proxyPort}/proxy/80/`);
    assert.equal(lowRes.status, 400);
  } finally {
    proxy.close();
    upstream.close();
  }
});
