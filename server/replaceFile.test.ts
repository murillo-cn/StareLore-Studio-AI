import test from 'node:test';
import assert from 'node:assert/strict';
import { whenFree } from './replaceFile.js';

const failing = (code: string, times: number) => { let calls = 0; return { action: async () => { if (calls++ < times) throw Object.assign(new Error(code), { code }); return 'ok'; }, calls: () => calls }; };

test('arquivo ocupado no Windows: insiste e termina; outros erros aparecem na hora', async () => {
  const busy = failing('EPERM', 3), missing = failing('ENOENT', 1);
  if (process.platform === 'win32') { assert.equal(await whenFree(busy.action), 'ok'); assert.equal(busy.calls(), 4); } else await assert.rejects(whenFree(busy.action), /EPERM/);
  await assert.rejects(whenFree(missing.action), /ENOENT/); assert.equal(missing.calls(), 1);
});
