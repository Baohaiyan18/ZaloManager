import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { record } from './db.js';

async function login(zalo) {
  await mkdir('data', { recursive: true, mode: 0o700 });
  let credentials;
  try { credentials = JSON.parse(await readFile('data/session.json', 'utf8')); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
  if (credentials) return zalo.login(credentials);
  console.error('Mở data/qr.png và quét mã bằng Zalo.');
  const api = await zalo.loginQR({ qrPath: 'data/qr.png' });
  const { imei, userAgent } = api.getContext();
  credentials = { imei, userAgent, cookie: api.getCookie().toJSON().cookies };
  await writeFile('data/session.tmp', JSON.stringify(credentials), { mode: 0o600 });
  await rename('data/session.tmp', 'data/session.json');
  return api;
}

export async function sync(store, recent) {
  const { Zalo, ThreadType } = await import('zca-js');
  const api = await login(new Zalo({ selfListen: true }));
  const account = String(api.getOwnId());
  const listener = api.listener;
  let queue = Promise.resolve();
  let stopped = false;
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  let failure;
  function stop(error) {
    if (stopped) return;
    stopped = true;
    failure = error;
    try { listener.stop(); } finally { finish(); }
  }
  function enqueue(kind, message) {
    if (stopped) return;
    queue = queue.then(() => store.save(record(account, kind, message))).catch(err => {
      failure = err;
      stop(err);
    });
  }
  for (const kind of ['message', 'undo', 'reaction']) {
    listener.on(kind, msg => enqueue(kind, msg));
  }
  listener.on('old_messages', messages => {
    for (const msg of messages) enqueue('message', msg);
  });
  listener.on('connected', () => console.error('Đang đồng bộ tài khoản ' + account));
  listener.on('cipher_key', () => {
    if (recent) {
      recent = false;
      try {
        listener.requestOldMessages(ThreadType.User);
        listener.requestOldMessages(ThreadType.Group);
      } catch (err) { stop(err); }
    }
  });
  listener.on('error', stop);
  listener.on('closed', () => stop(new Error('Kết nối listener đã đóng.')));
  const interrupt = () => stop();
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  try {
    await listener.start({ retryOnClose: true });
    await done;
    await queue;
    if (failure) throw failure;
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }
}
