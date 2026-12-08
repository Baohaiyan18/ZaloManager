import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function record(account, kind, message) {
  const payload = JSON.stringify(message);
  const data = message.data ?? {};
  const thread = String(message.threadId ?? '');
  const type = String(message.type ?? '');
  const id = kind === 'message' && data.msgId && String(data.msgId) !== '0'
    ? String(data.msgId) : payload;
  const key = createHash('sha256').update(JSON.stringify([account, type, thread, kind, id])).digest('hex');
  const ts = Number(data.ts);
  return [key, account, type, thread, kind, Number.isSafeInteger(ts) ? ts : Date.now(), payload];
}

const fields = 'event_key, account_id, thread_type, thread_id, kind, sent_at, payload';

export async function openStore(env = process.env, init = false) {
  const dialect = env.DB_KIND;
  let run, close;
  if (dialect === 'sqlite') {
    if (!env.SQLITE_FILE) throw Error('Thiếu SQLITE_FILE trong .env');
    if (init) mkdirSync(dirname(env.SQLITE_FILE), { recursive: true });
    let db;
    if (env.SQLITE_DRIVER === 'better-sqlite3') {
      const { default: Database } = await import('better-sqlite3');
      db = new Database(env.SQLITE_FILE, { readonly: !init });
    } else {
      const { DatabaseSync } = await import('node:sqlite');
      db = new DatabaseSync(env.SQLITE_FILE, { readOnly: !init });
    }
    db.exec('PRAGMA busy_timeout=10000');
    if (init) db.exec('PRAGMA journal_mode=WAL');
    run = async (sql, params = [], read = false) => db.prepare(sql)[read ? 'all' : 'run'](...params);
    close = () => db.close();
  } else {
    if (!['mysql', 'mssql'].includes(dialect)) throw Error('DB_KIND phải là sqlite, mysql hoặc mssql');
    for (const name of ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
      if (!env[name]) throw Error('Thiếu ' + name + ' trong .env');
    }
    const config = { user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME };
    if (env.DB_PORT) config.port = Number(env.DB_PORT);
    if (dialect === 'mysql') {
      const mysql = await import('mysql2/promise');
      const pool = mysql.createPool({ ...config, host: env.DB_HOST, charset: 'utf8mb4',
        ssl: env.DB_TLS === 'true' ? {} : undefined });
      run = async (sql, params = []) => (await pool.execute(sql, params))[0];
      close = () => pool.end();
    } else {
      const { default: mssql } = await import('mssql');
      const pool = await new mssql.ConnectionPool({ ...config, server: env.DB_HOST,
        options: { encrypt: env.DB_TLS !== 'false' } }).connect();
      run = async (sql, params = []) => {
        const request = pool.request();
        let i = 0;
        const query = sql.replace(/\?/g, () => {
          const name = 'p' + i;
          const value = params[i++];
          request.input(name, typeof value === 'number' ? mssql.BigInt : mssql.NVarChar(mssql.MAX), value);
          return '@' + name;
        });
        return (await request.query(query)).recordset;
      };
      close = () => pool.close();
    }
  }
  const ms = dialect === 'mssql';
  const table = 'zalo_events';
  if (init) {
    const cols = '(event_key CHAR(64) PRIMARY KEY, account_id VARCHAR(80) NOT NULL, thread_type VARCHAR(16) NOT NULL, thread_id VARCHAR(80) NOT NULL, kind VARCHAR(20) NOT NULL, sent_at BIGINT NOT NULL, payload ' +
      (ms ? 'NVARCHAR(MAX)' : dialect === 'mysql' ? 'LONGTEXT' : 'TEXT') + ' NOT NULL)';
    try {
      await run((ms ? "IF OBJECT_ID('zalo_events','U') IS NULL CREATE TABLE " : 'CREATE TABLE IF NOT EXISTS ') + table + cols + (dialect === 'mysql' ? ' DEFAULT CHARSET=utf8mb4' : ''));
      await run((ms ? "IF OBJECT_ID('zalo_sync','U') IS NULL CREATE TABLE " : 'CREATE TABLE IF NOT EXISTS ') +
        'zalo_sync (account_id VARCHAR(80) PRIMARY KEY, synced_at BIGINT NOT NULL)');
      const index = 'zalo_history ON zalo_events(account_id,thread_type,thread_id,sent_at,event_key)';
      if (dialect === 'mysql') {
        try { await run('CREATE INDEX ' + index); }
        catch (err) { if (err.code !== 'ER_DUP_KEYNAME') throw err; }
      } else {
        await run((ms ? "IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('zalo_events') AND name='zalo_history') CREATE INDEX " : 'CREATE INDEX IF NOT EXISTS ') + index);
      }
    } catch (err) { await close(); throw err; }
  }
  return {
    close,
    resetCheckpoint(account) {
      return run('DELETE FROM zalo_sync WHERE account_id=?', [account]);
    },
    async checkpoint(account) {
      const rows = await run('SELECT synced_at FROM zalo_sync WHERE account_id=?', [account], true);
      return rows.length ? Number(rows[0].synced_at) : null;
    },
    async markSynced(account, time) {
      const sql = ms
        ? 'MERGE zalo_sync WITH (HOLDLOCK) AS t USING (SELECT ? AS account_id, ? AS synced_at) AS s ON t.account_id=s.account_id WHEN MATCHED THEN UPDATE SET synced_at=s.synced_at WHEN NOT MATCHED THEN INSERT (account_id,synced_at) VALUES(s.account_id,s.synced_at);'
        : 'INSERT INTO zalo_sync (account_id,synced_at) VALUES (?,?) ' + (dialect === 'mysql'
          ? 'ON DUPLICATE KEY UPDATE synced_at=VALUES(synced_at)'
          : 'ON CONFLICT(account_id) DO UPDATE SET synced_at=excluded.synced_at');
      await run(sql, [account, time]);
    },
    async save(values) {
      const insert = 'INSERT INTO ' + table + ' (' + fields + ') VALUES (?,?,?,?,?,?,?)';
      if (ms) {
        try { await run(insert, values); }
        catch (e) { if (![2601,2627].includes(e.number)) throw e; }
      } else {
        await run(insert + (dialect === 'mysql' ? ' ON DUPLICATE KEY UPDATE event_key=event_key' :
          ' ON CONFLICT(event_key) DO NOTHING'), values);
      }
    },
    threads() {
      return run('SELECT account_id, thread_type, thread_id, COUNT(*) AS event_count, MAX(sent_at) AS latest FROM zalo_events GROUP BY account_id, thread_type, thread_id ORDER BY latest DESC', [], true);
    },
    history(account, type, thread, limit = 100, offset = 0) {
      if (![limit, offset].every(Number.isSafeInteger) || limit < 1 || limit > 1000 || offset < 0) throw Error('limit 1–1000, offset >= 0');
      const page = ms ? ' OFFSET ' + offset + ' ROWS FETCH NEXT ' + limit + ' ROWS ONLY' : ' LIMIT ' + limit + ' OFFSET ' + offset;
      return run('SELECT kind, sent_at, payload FROM zalo_events WHERE account_id=? AND thread_type=? AND thread_id=? ORDER BY sent_at DESC,event_key DESC' + page, [account, type, thread], true);
    }
  };
}
