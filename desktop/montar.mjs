/** Junta em desktop/programa o que o aplicativo usa: servidor compilado, interface e skills.
 *  Antes: npm run build na raiz. */
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const aqui = dirname(fileURLToPath(import.meta.url)), raiz = dirname(aqui), destino = join(aqui, 'programa'), ler = arquivo => JSON.parse(readFileSync(arquivo, 'utf8'));
const { version } = ler(join(raiz, 'package.json')), app = ler(join(aqui, 'package.json')), trava = ler(join(raiz, 'package-lock.json')).packages;
for (const [nome, numero] of Object.entries(app.dependencies)) if (trava[`node_modules/${nome}`] && trava[`node_modules/${nome}`].version !== numero) throw new Error(`${nome}: ${numero} em desktop/package.json e ${trava[`node_modules/${nome}`].version} na raiz. Deixe iguais.`);
if (!existsSync(join(raiz, 'dist/index.html'))) throw new Error('Rode npm run build antes.');
rmSync(destino, { recursive: true, force: true });
await build({ absWorkingDir: raiz, entryPoints: ['server/index.ts', 'server/mcp.ts'], outdir: join(destino, 'server'), bundle: true, packages: 'external', platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning' });
for (const arquivo of ['server/higgsfield-catalog.json', 'server/magnific-catalog.json', 'dist', 'public', 'skills', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'licencas']) cpSync(join(raiz, arquivo), join(destino, arquivo), { recursive: true });
writeFileSync(join(destino, 'package.json'), JSON.stringify({ name: 'estudio-ia', version, type: 'module', private: true }));
writeFileSync(join(aqui, 'package.json'), `${JSON.stringify({ ...app, version }, null, 2)}\n`);
console.log(`Programa ${version} montado em desktop/programa`);
