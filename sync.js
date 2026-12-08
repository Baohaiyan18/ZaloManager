import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CloseReason, LoginQRCallbackEventType, SyncDeviceStatus, Zalo } from 'zca-js';
import { record } from './db.js';
import { serveStatus } from './status.js';

const windowMs = 30 * 24 * 60 * 60 * 1000;

function authRejected(error) {
  return /đăng nhập thất bại|session expired|invalid cookie|unauthorized|phiên đăng nhập.*hết hạn/i.test(error?.message);
}

async function login(zalo, store, publish, forceQR) {
  await mkdir('data', { recursive: true, mode: 0o700 });
  if (!forceQR) {
    let credentials;
    try { credentials = JSON.parse(await readFile('data/session.json', 'utf8')); }
    catch (err) { if (err.code !== 'ENOENT') throw err; }
    if (credentials) {
      try { return { api: await zalo.login(credentials), fresh: false }; }
      catch (err) {
        if (!authRejected(err)) throw err;
        console.error('Zalo yêu cầu đăng nhập lại.');
      }
    }
  }
  const qr = resolve('data/qr-zalo.png');
  try {
    const api = await zalo.loginQR({}, event => {
      if (event.type === LoginQRCallbackEventType.QRCodeGenerated) {
        writeFileSync(qr, Buffer.from(event.data.image, 'base64'), { mode: 0o600 });
        publish({ phase: 'qr', qr, generatedAt: Date.now() });
        console.error('Quét mã đăng nhập tại ' + qr);
      } else if (event.type === LoginQRCallbackEventType.QRCodeExpired) {
        publish({ phase: 'login' });
        event.actions.retry();
      } else if (event.type === LoginQRCallbackEventType.QRCodeDeclined) {
        event.actions.abort();
      } else if (event.type === LoginQRCallbackEventType.QRCodeScanned) {
        publish({ phase: 'confirm_login' });
      }
    });
    const { imei, userAgent } = api.getContext();
    await store.resetCheckpoint(String(api.getOwnId()));
    const credentials = { imei, userAgent, cookie: api.getCookie().toJSON().cookies };
    await writeFile('data/session.tmp', JSON.stringify(credentials), { mode: 0o600 });
    await rename('data/session.tmp', 'data/session.json');
    return { api, fresh: true };
  } finally { await rm(qr, { force: true }); }
}

async function catchUp(api, store, account, from, publish, active, flushPending) {
  publish({ phase: 'syncing', from });
  const result = await api.syncMessages({
    from, deviceName: 'ZaloManager',
    onProgress(event) {
      if (!active() || event.type !== 'device_status') return;
      const waiting = event.status === SyncDeviceStatus.WaitingConfirm;
      publish({ phase: waiting ? 'confirm_sync' : 'syncing', from });
      if (waiting) console.error('Hãy xác nhận đồng bộ trong Zalo trên điện thoại.');
    }
  });
  if (result.errors.length) throw Error('Điện thoại chỉ gửi được một phần lịch sử. Cần chạy lại sync.');
  if (!active()) return;
  await flushPending();
  for (const conversation of result.conversations) {
    const { type, threadId, messages } = conversation;
    if (!threadId && messages.length) throw Error('Chưa xác định được hội thoại. Cần chạy lại sync.');
    for (const data of messages) {
      if (!active()) return;
      if (data.ts >= from) await store.save(record(account, 'message', { threadId, type, data }));
    }
  }
}

export async function listen(api, store, full, publish, snapshotBarrier) {
  const account = String(api.getOwnId());
  const previous = await store.checkpoint(account);
  const listener = api.listener;
  let stopped = false, timer, backfill, failure;
  let queue = Promise.resolve();
  let pending = [];
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  function stop(error) {
    if (stopped) return;
    stopped = true;
    failure = error;
    publish({ phase: 'stopping' });
    clearInterval(timer);
    finish();
  }
  function enqueue(task) {
    queue = queue.then(task);
    queue.catch(stop);
  }
  snapshotBarrier(() => queue);
  for (const kind of ['message', 'undo', 'reaction']) {
    listener.on(kind, msg => {
      if (stopped) return;
      const save = () => store.save(record(account, kind, msg));
      if (pending) pending.push(save);
      else enqueue(save);
    });
  }
  listener.once('cipher_key', () => {
    if (stopped) return;
    const start = Date.now();
    const from = full || previous === null ? start - windowMs : previous;
    backfill = (async () => {
      await catchUp(api, store, account, from, publish, () => !stopped, () => {
        for (const save of pending) enqueue(save);
        pending = null;
        return queue;
      });
      await queue;
      if (stopped) return;
      await store.markSynced(account, start);
      if (stopped) return;
      publish({ phase: 'live', account });
      console.error('Đã đồng bộ. Đang nhận tin mới.');
      timer = setInterval(() => {
        const through = Date.now();
        enqueue(() => store.markSynced(account, through));
      }, 60000);
    })().catch(stop);
  });
  listener.on('error', stop);
  listener.on('closed', (code, reason) => {
    const err = Error('Kết nối Zalo đã đóng (' + code + ').');
    err.relogin = code === CloseReason.KickConnection || authRejected({ message: reason });
    stop(err);
  });
  const interrupt = () => stop();
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  try {
    publish({ phase: 'connecting' });
    await listener.start({ retryOnClose: false });
    await done;
  } finally {
    listener.stop();
    clearInterval(timer);
    await Promise.allSettled([backfill, queue]);
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    snapshotBarrier(() => Promise.resolve());
  }
  if (failure) throw failure;
}

export async function sync(store, recent) {
  let status = { phase: 'login' };
  let barrier = () => Promise.resolve();
  const publish = next => { status = next; };
  const server = await serveStatus(async () => {
    if (status.phase === 'live') await barrier();
    return status;
  });
  try {
    let forceQR = false;
    for (;;) {
      publish({ phase: 'login' });
      const { api, fresh } = await login(new Zalo({ selfListen: true, logging: false }), store, publish, forceQR);
      try {
        await listen(api, store, fresh || recent, publish, fn => { barrier = fn; });
        return;
      } catch (err) {
        if (!err.relogin && !authRejected(err)) throw err;
        forceQR = true;
      }
    }
  } finally { server.close(); }
}
