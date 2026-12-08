import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore, record } from './db.js';

test('Lưu đầy đủ payload, chống trùng và tách đúng tài khoản, hội thoại', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'zalo-db-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const env = { DB_KIND:'sqlite', SQLITE_FILE:join(dir,'history.sqlite') };
  const writer = await openStore(env, true);
  const message = { threadId:'17', type:0, isSelf:true, data:{ msgId:'199', ts:42, content:{ title:'Ảnh', href:'https://example.org/image' } } };
  for (const account of ['a','a','b']) await writer.save(record(account, 'message', message));
  await writer.save(record('a', 'undo', message));
  await writer.save(record('a', 'message', { ...message, type:1 }));
  await writer.close();
  const reader = await openStore(env);
  try {
    assert.equal((await reader.threads()).length, 3);
    const rows = await reader.history('a','0','17');
    assert.equal(rows.length, 2);
    assert.deepEqual(JSON.parse(rows[0].payload), message);
    assert.deepEqual(await reader.history('a','0','17',1,1), [rows[1]]);
    assert.deepEqual(await reader.history('a','0',"' OR 1=1 --"), []);
  } finally { await reader.close(); }
});
