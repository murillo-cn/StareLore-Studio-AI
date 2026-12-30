/** Abre o StareLore Studio. Usado por Iniciar.bat e Iniciar.command.
 *  node scripts/estudio.mjs               atualiza (com backup), prepara e abre
 *  node scripts/estudio.mjs versoes       lista as versões
 *  node scripts/estudio.mjs voltar 1.0.0  volta e fica nessa versão
 *  node scripts/estudio.mjs atual         volta a acompanhar a mais nova */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, guardarVersao, npm, pasta, raiz, temGit, versao, versoes } from './comum.mjs';

const [comando, alvo] = process.argv.slice(2), estado = join(raiz, '.onun'), marca = join(estado, 'preparado');
const diga = texto => console.log(`\n${texto}`);
const limpo = () => !git('status', '--porcelain', '--untracked-files=no');
const fixada = () => { try { git('symbolic-ref', '-q', 'HEAD'); return false; } catch { return true; } };
const [maior, menor] = process.versions.node.split('.').map(Number);
if (maior < 22 || maior === 22 && menor < 16) { console.error(`Node ${process.versions.node} é antigo. Instale o Node 22.16 ou mais novo em https://nodejs.org`); process.exit(1); }
process.chdir(raiz); mkdirSync(estado, { recursive: true });

function trocar(ref, ...extra) { if (!limpo()) throw new Error('Há arquivos do programa alterados e não salvos no Git. Nada foi trocado.'); diga(`Backup da versão ${versao()}: ${guardarVersao()}`); git('checkout', ...extra, ref); }
async function atualizar() {
  if (!temGit()) return diga('Pasta sem Git: abrindo sem procurar atualização.');
  if (fixada()) return diga(`Fixado na versão ${versao()}. Para voltar à mais nova: node scripts/estudio.mjs atual`);
  let remoto; try { remoto = git('rev-parse', '--abbrev-ref', '@{upstream}'); } catch { return; }
  try { const processo = spawn('git', ['fetch', '--quiet'], { cwd: raiz, stdio: 'inherit', timeout: 45000 }); await new Promise((pronto, falhou) => { processo.on('error', falhou); processo.on('exit', codigo => codigo === 0 ? pronto() : falhou(new Error())); }); } catch { return diga('Sem acesso ao GitHub agora. Abrindo a versão que está aqui.'); }
  if (git('rev-list', '--count', `HEAD..${remoto}`) === '0') return;
  if (!limpo() || git('rev-list', '--count', `${remoto}..HEAD`) !== '0') return diga('Há atualização, mas esta cópia tem mudanças próprias. Nada foi alterado.');
  const antes = versao(); diga(`Backup da versão ${antes}: ${guardarVersao()}`); git('merge', '--ff-only', remoto); diga(`Atualizado: ${antes} → ${versao()}`);
}
/** Só instala e compila quando o programa mudou. */
function preparar() {
  const trava = createHash('sha256').update(readFileSync('package-lock.json')).digest('hex'), codigo = temGit() ? git('rev-parse', 'HEAD') + (limpo() ? '' : Date.now()) : versao();
  let antes = {}; try { antes = JSON.parse(readFileSync(marca, 'utf8')); } catch { /* Primeira vez. */ }
  // --ignore-scripts: nenhum pacote baixado executa código durante a instalação.
  if (antes.trava !== trava || !existsSync('node_modules')) { diga('Instalando componentes…'); npm('ci', '--ignore-scripts', '--no-audit', '--no-fund'); }
  if (antes.codigo !== codigo || antes.trava !== trava || !existsSync('dist/index.html')) { diga('Preparando a interface…'); npm('run', 'build'); }
  writeFileSync(marca, JSON.stringify({ trava, codigo }));
}
function abrirNavegador(url) {
  if (process.env.ESTUDIO_SEM_NAVEGADOR) return;
  const [programa, argumentos] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const processo = spawn(programa, argumentos, { stdio: 'ignore', detached: true }); processo.on('error', () => diga(`Abra ${url}`)); processo.unref();
}
try {
  if (comando === 'versoes') { console.log(`Atual: ${versao()}${fixada() ? ' (fixada)' : ''}\nDisponíveis:\n${versoes().map(item => `  ${item.numero}  ${item.mudou}`).join('\n') || '  nenhuma'}\nBackups: ${join(pasta(), 'Versoes')}`); process.exit(); }
  if (comando === 'voltar') { if (!/^v?\d+\.\d+\.\d+$/.test(alvo ?? '')) throw new Error('Diga a versão. Exemplo: node scripts/estudio.mjs voltar 1.0.0'); const achada = versoes().find(item => item.numero === alvo.replace(/^v/, '')); if (!achada) throw new Error(`Não achei a versão ${alvo}. Veja a lista: node scripts/estudio.mjs versoes`); trocar(achada.commit, '--detach'); diga(`Agora na versão ${versao()}. Abra pelo Iniciar.`); process.exit(); }
  if (comando === 'atual') { trocar('main'); diga('Acompanhando a versão mais nova. Abra pelo Iniciar.'); process.exit(); }
  if (comando) throw new Error(`Comando desconhecido: ${comando}`);
  try { process.loadEnvFile(); } catch { /* .env é opcional. */ }
  const url = `http://127.0.0.1:${process.env.ONUN_PORT ?? 4318}`;
  const vivo = async () => { try { return (await fetch(`${url}/api/studio/overview`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } };
  if (await vivo()) { diga('O Estúdio já está aberto.'); abrirNavegador(url); process.exit(); }
  await atualizar(); preparar();
  const servidor = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { cwd: raiz, stdio: 'inherit' });
  servidor.on('exit', codigo => process.exit(codigo ?? 0)); for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => servidor.kill(sinal));
  for (let tentativa = 0; tentativa < 60 && !await vivo(); tentativa++) await new Promise(pronto => setTimeout(pronto, 250));
  abrirNavegador(url); diga('StareLore Studio aberto. Deixe esta janela aberta enquanto usa; feche para encerrar.');
} catch (erro) { console.error(`\n${erro.message}`); process.exit(1); }
