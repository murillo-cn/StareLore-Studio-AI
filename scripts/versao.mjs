/** Fecha uma versão: npm run versao -- 1.1.0 "O que mudou"
 *  Testa, guarda o backup da versão anterior, atualiza número e CHANGELOG, faz commit. Não envia ao GitHub. */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { git, guardarVersao, raiz, temGit, versao } from './comum.mjs';

const [nova, ...texto] = process.argv.slice(2), mudou = texto.join(' ').trim(), atual = versao(), partes = valor => valor.split('.').map(Number);
try {
  if (!/^\d+\.\d+\.\d+$/.test(nova ?? '') || !mudou) throw new Error('Uso: npm run versao -- 1.1.0 "O que mudou"');
  if (!temGit()) throw new Error('Esta pasta não tem Git.');
  const [a, b] = [partes(nova), partes(atual)], indice = a.findIndex((valor, posicao) => valor !== b[posicao]);
  if (indice < 0 || a[indice] < b[indice]) throw new Error(`A versão precisa ser maior que ${atual}.`);
  process.chdir(raiz);
  // Conferências independentes rodam juntas; a de tela precisa do build pronto.
  const rodar = tarefa => new Promise((certo, falha) => { const windows = process.platform === 'win32', filho = windows ? spawn(`npm run ${tarefa}`, { stdio: 'inherit', shell: true }) : spawn('npm', ['run', tarefa], { stdio: 'inherit' }); filho.on('error', falha); filho.on('close', codigo => codigo === 0 ? certo() : falha(new Error(`npm run ${tarefa} falhou.`))); });
  const falhou = (await Promise.allSettled([rodar('lint'), rodar('test'), rodar('build').then(async () => { const telas = (await Promise.allSettled([rodar('test:estudio'), rodar('test:space')])).find(item => item.status === 'rejected'); if (telas) throw telas.reason; })])).find(item => item.status === 'rejected'); if (falhou) throw falhou.reason;
  console.log(`Backup da ${atual}: ${guardarVersao()}`);
  for (const arquivo of ['package.json', 'package-lock.json', 'desktop/package.json', 'desktop/package-lock.json']) { const dados = JSON.parse(readFileSync(arquivo, 'utf8')); dados.version = nova; if (dados.packages) dados.packages[''].version = nova; writeFileSync(arquivo, `${JSON.stringify(dados, null, 2)}\n`); }
  const registro = readFileSync('CHANGELOG.md', 'utf8'), inicio = registro.indexOf('\n## '), entrada = `\n## ${nova} (${new Date().toISOString().slice(0, 10)})\n\n- ${mudou}\n`;
  writeFileSync('CHANGELOG.md', inicio < 0 ? registro + entrada : registro.slice(0, inicio) + entrada + registro.slice(inicio));
  git('add', '-A'); git('commit', '-m', `v${nova}: ${mudou}`);
  console.log(`Versão ${nova} pronta. Para publicar: git push origin main`);
} catch (erro) { console.error(erro.message); process.exit(1); }
