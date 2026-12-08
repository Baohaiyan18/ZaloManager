import { createServer, createConnection } from 'node:net';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';

// Mỗi checkout có một đầu mối cục bộ, được hệ điều hành giải phóng khi sync dừng.
const root = realpathSync.native('.');
const id = createHash('sha256').update(process.platform === 'win32' ? root.toLowerCase() : root).digest('hex');
const endpoint = process.platform === 'win32' ? { path: '\\\\.\\pipe\\zalomanager-' + id } :
  { host: '127.0.0.1', port: 49152 + parseInt(id.slice(0, 4), 16) % 16384 };

export async function serveStatus(snapshot, address = endpoint) {
  const server = createServer(async socket => {
    socket.on('error', () => {});
    try { socket.end(JSON.stringify({ id, ...await snapshot() }) + '\n'); }
    catch { socket.destroy(); }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(address, resolve);
  });
  return server;
}

export function readStatus(address = endpoint) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(address);
    let data = '';
    socket.setEncoding('utf8');
    socket.setTimeout(10000, () => socket.destroy(Error('Tiến trình sync chưa phản hồi.')));
    socket.on('data', chunk => { data += chunk; });
    socket.on('end', () => {
      try {
        const { id: owner, ...status } = JSON.parse(data);
        if (owner !== id) throw Error('Đầu mối sync đang được ứng dụng khác sử dụng.');
        resolve(status);
      } catch (err) { reject(err); }
    });
    socket.on('error', err => {
      if (['ENOENT', 'ECONNREFUSED'].includes(err.code)) resolve({ phase: 'offline' });
      else reject(err);
    });
  });
}
