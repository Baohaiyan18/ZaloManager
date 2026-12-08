import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { openStore } from './db.js';
import { listen } from './sync.js';
import { serveStatus, readStatus } from './status.js';

function phone(syncMessages) {
  const listener = new EventEmitter();
  listener.start = () => listener.emit('cipher_key');
  listener.stop = () => {};
  return { listener, getOwnId: () => 'account', syncMessages };
}

test('Đồng bộ 30 ngày, chờ xác nhận và lưu cả tin đến khi đang nhập lịch sử', async () => {
  const store = await openStore({ DB_KIND: 'sqlite', SQLITE_FILE: ':memory:' }, true);
  const before = Date.now();
  const phases = [];
  let requested;
  const api = phone(async ({ from, onProgress }) => {
    requested = from;
    onProgress({ type: 'device_status', status: 3 });
    assert.equal(await store.checkpoint('account'), null);
    const data = { msgId: '1', ts: before };
    api.listener.emit('message', { type: 0, threadId: '17', data });
    return { errors: [], conversations: [{ type: 0, threadId: '17', messages: [
      data, { msgId: '2', ts: from }, { msgId: '3', ts: from - 1 }
    ] }] };
  });
  try {
    await listen(api, store, false, status => {
      phases.push(status.phase);
      if (status.phase === 'live') queueMicrotask(() => process.emit('SIGINT'));
    }, () => {});
    const checkpoint = await store.checkpoint('account');
    assert.ok(checkpoint >= before);
    assert.equal(checkpoint - requested, 30 * 86400000);
    assert.deepEqual(phases, ['connecting', 'syncing', 'confirm_sync', 'live', 'stopping']);
    assert.equal((await store.history('account', '0', '17')).length, 2);

    const partial = phone(async ({ from }) => {
      assert.equal(from, checkpoint);
      return { errors: [{ code: 1 }], conversations: [] };
    });
    await assert.rejects(listen(partial, store, false, () => {}, () => {}), /một phần/);
    assert.equal(await store.checkpoint('account'), checkpoint);
    await store.resetCheckpoint('account');
    assert.equal(await store.checkpoint('account'), null);
  } finally { await store.close(); }
});

test('Một listener dùng chung và trạng thái mất hiệu lực khi dừng', async () => {
  const server = await serveStatus(() => ({ phase: 'syncing' }), { host: '127.0.0.1', port: 0 });
  const address = { host: '127.0.0.1', port: server.address().port };
  try {
    assert.deepEqual(await readStatus(address), { phase: 'syncing' });
    await assert.rejects(serveStatus(() => ({}), address), { code: 'EADDRINUSE' });
  } finally { await new Promise(resolve => server.close(resolve)); }
  assert.deepEqual(await readStatus(address), { phase: 'offline' });
});
