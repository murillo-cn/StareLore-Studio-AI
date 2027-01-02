/** Abre o aplicativo de verdade numa pasta temporária: primeira vez, reabertura e pasta sumida.
 *  Uso: node desktop/teste.mjs [caminho do executável instalado] */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url)), exigir = createRequire(join(aqui, 'package.json')), { _electron } = exigir('playwright');
const pronto = process.argv[2] && resolve(process.argv[2]), fotos = join(dirname(aqui), 'artifacts'); mkdirSync(fotos, { recursive: true });
const casa = mkdtempSync(join(tmpdir(), 'estudio-app-')), perfil = join(casa, 'perfil'), drive = join(casa, 'Meu Drive'), pasta = join(drive, 'Estudio IA'), arquivo = join(perfil, '.onun', 'workspace.json');
mkdirSync(drive); mkdirSync(join(drive, 'Outra coisa'));
const abrir = () => _electron.launch({ executablePath: pronto || exigir('electron'), args: [...(pronto ? [] : [aqui]), `--user-data-dir=${perfil}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], env: { ...process.env, HOME: casa, USERPROFILE: casa, NODE_OPTIONS: '' }, timeout: 45000 });
const foto = (tela, nome) => tela.screenshot({ path: join(fotos, `${nome}.png`) });
let app;
try {
  app = await abrir(); let tela = await app.firstWindow();
  await tela.getByRole('radio', { name: 'Google Drive' }).filter({ hasText: basename(casa) }).click(); /* O PC pode ter Drives de verdade: só o de teste serve. */ assert.match(await tela.locator('.op[aria-checked=true] small').innerText(), /Meu Drive.Estudio IA$/); await foto(tela, 'app-1-pasta');
  await tela.getByRole('button', { name: 'Usar esta pasta' }).click(); await tela.getByText('Crie o primeiro projeto').waitFor({ timeout: 30000 }); await foto(tela, 'app-2-inicio');
  assert.equal(JSON.parse(readFileSync(arquivo, 'utf8')).path, pasta); assert.ok(existsSync(join(pasta, 'Clientes', 'Sem cliente', 'Projeto pessoal', 'Imagens')));
  assert.deepEqual(await tela.evaluate(() => [typeof window.require, typeof window.process, Object.keys(window.estudioApp)]), ['undefined', 'undefined', ['trocarPasta', 'procurarAtualizacao']]);
  // O MCP do aplicativo responde usando o próprio executável.
  const { mcpServers } = await tela.evaluate(() => fetch('/api/mcp/config').then(resposta => resposta.json())), { command, args, env } = mcpServers['starelore-studio'];
  const pedido = [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'teste', version: '1' } } }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'studio_overview', arguments: {} } }];
  const mcp = spawn(command, args, { env: { ...process.env, ...env, NODE_OPTIONS: '' }, stdio: ['pipe', 'pipe', 'ignore'] }); let resposta = '';
  await new Promise((certo, falha) => { const limite = setTimeout(() => falha(new Error(`MCP sem resposta: ${resposta}`)), 15000); mcp.on('error', falha); mcp.stdout.on('data', texto => { resposta += texto; if (resposta.includes('"id":2')) { clearTimeout(limite); certo(); } }); for (const linha of pedido) mcp.stdin.write(`${JSON.stringify(linha)}\n`); }).finally(() => mcp.kill());
  assert.match(resposta, /Projeto pessoal/);
  // Chamado para o MCP sem o ELECTRON_RUN_AS_NODE, responde do mesmo jeito e não abre janela nem perfil.
  const outro = join(casa, 'perfil-mcp'), { ELECTRON_RUN_AS_NODE: _, ...semSinal } = { ...process.env, ...env, NODE_OPTIONS: '' }, direto = spawn(command, [...(pronto ? [] : [aqui]), ...args, `--user-data-dir=${outro}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], { env: semSinal, stdio: ['pipe', 'pipe', 'ignore'] }); let semJanela = '';
  const acabou = new Promise(certo => direto.once('exit', certo));
  await new Promise((certo, falha) => { const limite = setTimeout(() => falha(new Error(`MCP sem o sinal não respondeu: ${semJanela}`)), 20000); direto.on('error', falha); direto.stdout.on('data', texto => { semJanela += texto; if (semJanela.includes('"id":2')) { clearTimeout(limite); certo(); } }); direto.stdin.write(pedido.map(item => JSON.stringify(item)).join('\n') + '\n'); });
  assert.match(semJanela, /Projeto pessoal/); assert.equal(existsSync(join(outro, '.onun')), false, 'não ligou o aplicativo'); assert.equal(existsSync(join(outro, 'Session Storage')), false, 'não abriu janela');
  direto.stdin.end(); await Promise.race([acabou, new Promise((_, falha) => setTimeout(() => falha(new Error('o MCP continuou aberto depois de o assistente sair')), 8000))]);
  // Trocar pasta e cancelar volta para o Estúdio
  await tela.evaluate(() => window.estudioApp.trocarPasta()); await tela.getByText('Pasta em uso').waitFor(); await tela.getByRole('button', { name: 'Cancelar' }).click(); await tela.getByText('Crie o primeiro projeto').waitFor();
  await app.close();
  app = await abrir(); tela = await app.firstWindow(); await tela.getByText('Crie o primeiro projeto').waitFor({ timeout: 30000 }); await app.close();
  // Drive fechado: avisa, não cria outra pasta
  renameSync(drive, `${drive} fora`); app = await abrir(); tela = await app.firstWindow(); await tela.getByText('Não achei a pasta').waitFor({ timeout: 30000 }); await foto(tela, 'app-3-sumiu'); assert.equal(existsSync(pasta), false); await app.close(); app = null;
  console.log('Aplicativo ok: primeira pasta, projeto pessoal, MCP, troca, reabertura e Drive fechado.');
} finally { await app?.close().catch(() => undefined); try { rmSync(casa, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* O Windows pode segurar um arquivo por instantes. */ } }
