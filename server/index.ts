import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createApp } from './app.js';

try { process.loadEnvFile(); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
const port = Number(process.env.ONUN_PORT ?? 4318);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('ONUN_PORT deve ser uma porta entre 1024 e 65535.');
// As chaves ficam em `.onun`, sempre neste computador. Só a pasta de trabalho pode ir para o Drive.
const dataDirectory = resolve(process.env.ONUN_DATA_DIR || '.onun');
function workspaceDirectory() {
  if (process.env.ESTUDIO_PASTA) return resolve(process.env.ESTUDIO_PASTA);
  try { const saved = JSON.parse(readFileSync(join(dataDirectory, 'workspace.json'), 'utf8')) as { path?: unknown }; if (typeof saved.path === 'string' && saved.path) return resolve(saved.path); } catch { /* Primeira abertura. */ }
  // Quem já usava a pasta StareLore Studio continua nela.
  const padrao = join(homedir(), 'Estudio IA'), starelore = join(homedir(), 'StareLore Studio');
  return !existsSync(padrao) && existsSync(starelore) ? starelore : padrao;
}
const app = createApp({ dataDirectory, workspaceDirectory: workspaceDirectory(), staticDirectory: process.env.ONUN_STATIC_DIR ? resolve(process.env.ONUN_STATIC_DIR) : resolve('dist') });
app.server.listen(port, '127.0.0.1', () => process.stdout.write(`Estúdio em http://127.0.0.1:${port}\nPasta: ${app.projects.directory}\n`));
app.server.on('error', error => { process.stderr.write(`Não foi possível iniciar: ${error.message}\n`); process.exitCode = 1; });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { app.server.close(); setTimeout(() => process.exit(0), 2000).unref(); });
