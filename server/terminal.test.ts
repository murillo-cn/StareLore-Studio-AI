import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Assistants } from './assistants.js';
import { setupScript } from './terminal.js';

test('Conectar Claude e GPT: abre só o instalador ou o login oficial, sem chave de API no ambiente', { skip: process.platform === 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), "conectar d'agua-"));
  try {
    for (const id of ['claude', 'gpt'] as const) execFileSync('bash', ['-n'], { input: setupScript('linux', id, 'instalar') });
    const program = join(root, 'claude'); await writeFile(program, '#!/bin/sh\necho "args:$*:${ANTHROPIC_API_KEY}:"\n'); await chmod(program, 0o755);
    const opened: string[] = [], assistants = new Assistants({ ESTUDIO_CLAUDE: program, ESTUDIO_CODEX: '/nao/existe' }, async script => { opened.push(script); });
    await assistants.setup('claude', 'entrar');
    const path = join(root, 'conectar'); await writeFile(path, opened[0]);
    const output = await new Promise<string>(resolve => { execFile('bash', [path], { env: { ...process.env, ANTHROPIC_API_KEY: 'nao-usar' } }, (_, text) => resolve(text)).stdin!.end('\n'); });
    assert.match(output, /args:auth login::/); assert.match(output, /Pronto/);
    await assert.rejects(assistants.setup('gpt', 'entrar'), /Instale o GPT primeiro/);
    await assistants.setup('gpt', 'instalar'); assert.match(opened[1], /https:\/\/chatgpt\.com\/codex\/install\.sh/); assert.equal(opened.length, 2);
    const windows = setupScript('win32', 'gpt', 'entrar', 'C:\\Usuários\\100% eu\\codex.cmd');
    assert.ok(windows.includes('call "C:\\Usuários\\100%% eu\\codex.cmd" login\r\n')); assert.ok(windows.includes('set "OPENAI_API_KEY="'));
  } finally { await rm(root, { recursive: true, force: true }); }
});
