import { openStore } from './db.js';

const [command, ...args] = process.argv.slice(2);
let store;
try {
  if (!['sync','status','threads','history'].includes(command)) throw Error('Lệnh hợp lệ: sync, status, threads, history');
  if (command === 'history' && (args.length < 3 || args.length > 5)) throw Error('history ACCOUNT TYPE THREAD [LIMIT] [OFFSET]');
  if (command === 'sync' && args.some(arg => arg !== '--recent')) throw Error('sync [--recent]');
  if (command !== 'status') store = await openStore(process.env, command === 'sync');
  if (command === 'status') {
    const { readStatus } = await import('./status.js');
    console.log(JSON.stringify(await readStatus()));
  } else if (command === 'sync') {
    const { sync } = await import('./sync.js');
    await sync(store, args.includes('--recent'));
  } else if (command === 'threads') {
    console.log(JSON.stringify(await store.threads()));
  } else {
    const [account, type, thread, limit = '100', offset = '0'] = args;
    const rows = await store.history(account, type, thread, Number(limit), Number(offset));
    console.log(JSON.stringify(rows.map(row => ({ ...row, payload: JSON.parse(row.payload) }))));
  }
} catch (err) { console.error(err.message); process.exitCode = 1; }
finally { if (store) await store.close(); }
