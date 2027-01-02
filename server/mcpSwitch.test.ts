import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Assistants } from './assistants.js';
import { MCP_NAME, mcpConfig } from './mcpConfig.js';

// Programas de mentira que guardam a lista num arquivo, como os oficiais. Rodam no Windows pelo `.cmd`, com espaço no caminho.
const CODE = `const fs=require('fs'),path=require('path'),file=path.join(__dirname,'lista.json'),gpt=__filename.includes('codex');
const all=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{},a=process.argv.slice(3),act=process.argv[3];
const save=()=>fs.writeFileSync(file,JSON.stringify(all)),name='${MCP_NAME}';
if(act==='get'){const s=all[name];if(!s)process.exit(1);
 if(gpt)console.log(JSON.stringify({name,enabled:s.enabled!==false,transport:{type:'stdio',...s}},null,2));
 else console.log([name+':','  Scope: User config','  Command: '+s.command,'  Args: '+s.args.join(' '),'  Environment:',...Object.entries(s.env).map(([k,v])=>'    '+k+'='+v)].join('\\n'));}
if(act==='remove'){delete all[name];save();}
if(act==='add'){if(fs.existsSync(path.join(__dirname,'recusa')))process.exit(1);const end=a.indexOf('--'),env={};a.slice(0,end).forEach((v,i)=>{if(v==='-e'||v==='--env'){const [k,...r]=a[i+1].split('=');env[k]=r.join('=');}});
 if(!gpt&&a[a.indexOf('-s')+1]!=='user')process.exit(2);all[name]={command:a[end+1],args:a.slice(end+2),env};save();}`;

test('Ativar e desativar o Estúdio no Claude e no GPT pelos comandos oficiais', async () => {
  const root = await mkdtemp(join(tmpdir(), 'operar o estudio-')), windows = process.platform === 'win32';
  try {
    const program = async (name: string) => {
      const folder = join(root, name); await mkdir(folder); const script = join(folder, `${name}.cjs`); await writeFile(script, CODE);
      const path = join(folder, windows ? `${name}.cmd` : name); await writeFile(path, windows ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`); await chmod(path, 0o755); return path;
    };
    const assistants = new Assistants({ ...process.env, ESTUDIO_CLAUDE: await program('claude'), ESTUDIO_CODEX: await program('codex') });
    const config = { command: join(root, 'Estudio IA', 'Estudio IA.exe'), args: [join(root, 'Estudio IA', 'mcp.js')], env: { ELECTRON_RUN_AS_NODE: '1', ONUN_RUNTIME_URL: 'http://127.0.0.1:4318' } };
    for (const id of ['claude', 'gpt'] as const) {
      const file = join(root, id === 'gpt' ? 'codex' : 'claude', 'lista.json');
      assert.deepEqual(await assistants.mcp(id, config), { id, installed: true, state: 'desligado' });
      assert.equal((await assistants.setMcp(id, true, config)).state, 'ligado'); assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { [MCP_NAME]: config });
      // Outra instalação: avisa, e ativar troca para esta sem duplicar
      const other = { ...config, command: join(root, 'Outro', 'Estudio IA.exe') };
      assert.equal((await assistants.mcp(id, other)).state, 'outro'); assert.equal((await assistants.setMcp(id, true, other)).state, 'ligado'); assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { [MCP_NAME]: other });
      assert.equal((await assistants.setMcp(id, false, other)).state, 'desligado'); assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), {});
    }
    await writeFile(join(root, 'codex', 'recusa'), ''); await assert.rejects(assistants.setMcp('gpt', true, config), /não aceitou ativar/);
    const none = new Assistants({ ESTUDIO_CLAUDE: join(root, 'nada'), ESTUDIO_CODEX: join(root, 'nada') });
    assert.deepEqual(await none.mcp('gpt', config), { id: 'gpt', installed: false, state: 'desligado' }); await assert.rejects(none.setMcp('gpt', true, config), /Instale o GPT primeiro/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('No aplicativo, o MCP abre pelo próprio executável', () => {
  assert.equal(mcpConfig({ ESTUDIO_DESKTOP: '1' }).env.ELECTRON_RUN_AS_NODE, '1'); assert.equal(mcpConfig({ ONUN_PORT: '5000' }).env.ONUN_RUNTIME_URL, 'http://127.0.0.1:5000');
});
