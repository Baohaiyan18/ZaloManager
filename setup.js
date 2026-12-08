import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { openStore } from './db.js';

const prompt = createInterface({ input: process.stdin, output: process.stdout });
try {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const kind = process.argv[2] || process.env.DB_KIND ||
    (await prompt.question('Chọn database (sqlite/mysql/mssql): ')).trim();
  if (!['sqlite','mysql','mssql'].includes(kind)) throw Error('Database không hợp lệ');
  if (existsSync('.env') && process.env.DB_KIND !== kind) throw Error('Hãy chỉnh DB_KIND trong .env hiện có rồi chạy lại.');
  let config = readFileSync('.env.example','utf8').replace(/^DB_KIND=$/m, 'DB_KIND=' + kind);
  if (kind === 'sqlite') {
    if (!process.argv.includes('--accept-sqlite') &&
        !/^y(es)?$/i.test((await prompt.question('Cho phép thiết lập SQLite và tải driver nếu thiếu? [y/N] ')).trim())) {
      throw Error('Đã dừng thiết lập SQLite.');
    }
    try { await import('node:sqlite'); }
    catch {
      if (!process.env.npm_execpath) throw Error('Hãy chạy qua npm run setup.');
      const result = spawnSync(process.execPath, [process.env.npm_execpath, 'install', '--no-save', 'better-sqlite3@12'], { stdio: 'inherit' });
      if (result.status !== 0) throw Error('Cài driver SQLite thất bại.');
      process.env.SQLITE_DRIVER = 'better-sqlite3';
      config += '\nSQLITE_DRIVER=better-sqlite3\n';
      if (existsSync('.env') && !/^SQLITE_DRIVER=better-sqlite3$/m.test(readFileSync('.env','utf8'))) {
        throw Error('Thêm SQLITE_DRIVER=better-sqlite3 vào .env rồi chạy lại.');
      }
    }
  }
  if (!existsSync('.env')) writeFileSync('.env', config, { flag:'wx', mode:0o600 });
  process.loadEnvFile('.env');
  const store = await openStore(process.env, true);
  await store.close();
  console.log('Database đã sẵn sàng.');
} catch (err) { console.error(err.message); process.exitCode = 1; }
finally { prompt.close(); }
