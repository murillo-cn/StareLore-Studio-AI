import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
export const versao = () => JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).version;
export const git = (...args) => execFileSync('git', args, { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
export const temGit = () => { try { return existsSync(join(raiz, '.git')) && !!git('rev-parse', 'HEAD'); } catch { return false; } };
/** Versões publicadas: os commits "vX.Y.Z: …" da linha principal, da mais nova para a mais antiga. */
export function versoes() {
  for (const linha of ['origin/main', 'main']) try { return git('log', '--format=%H %s', linha).split('\n').map(texto => /^(\w+) v(\d+\.\d+\.\d+): (.*)$/.exec(texto)).filter(Boolean).map(([, commit, numero, mudou]) => ({ commit, numero, mudou })); } catch { /* Sem GitHub: usa a linha local. */ }
  return [];
}
/** npm no Windows é um .cmd: precisa do shell. Os argumentos são sempre fixos. */
export function npm(...args) { const result = process.platform === 'win32' ? spawnSync(`npm ${args.join(' ')}`, { cwd: raiz, stdio: 'inherit', shell: true }) : spawnSync('npm', args, { cwd: raiz, stdio: 'inherit' }); if (result.status !== 0) throw new Error(`npm ${args.join(' ')} falhou.`); }
/** Mesma regra de server/index.ts. */
export function pasta() {
  if (process.env.ESTUDIO_PASTA) return resolve(process.env.ESTUDIO_PASTA);
  try { const { path } = JSON.parse(readFileSync(join(resolve(raiz, process.env.ONUN_DATA_DIR || '.onun'), 'workspace.json'), 'utf8')); if (path) return resolve(path); } catch { /* Primeira abertura. */ }
  // Quem já usava a pasta StareLore Studio continua nela.
  const padrao = join(homedir(), 'Estudio IA'), starelore = join(homedir(), 'StareLore Studio');
  return !existsSync(padrao) && existsSync(starelore) ? starelore : padrao;
}
/** Guarda o programa inteiro da versão atual em <pasta>/Versoes. Nunca substitui um backup. */
export function guardarVersao(ref = 'HEAD') {
  const destino = join(pasta(), 'Versoes'); mkdirSync(destino, { recursive: true });
  const numero = JSON.parse(git('show', `${ref}:package.json`)).version, arquivo = join(destino, `starelore-studio-v${numero}-${git('rev-parse', '--short', ref)}.zip`);
  if (existsSync(arquivo)) return arquivo;
  const temporario = `${arquivo}.parcial`;
  try { git('archive', '--format=zip', `--output=${temporario}`, ref); renameSync(temporario, arquivo); } finally { rmSync(temporario, { force: true }); }
  return arquivo;
}
