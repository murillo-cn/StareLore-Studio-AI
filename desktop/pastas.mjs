import { existsSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { posix, win32 } from 'node:path';

const NOME = 'Estudio IA', RAIZES = ['Meu Drive', 'My Drive'];
const disco = { existe: existsSync, listar: pasta => { try { return readdirSync(pasta); } catch { return []; } } };
export const livre = porta => new Promise(pronto => { const teste = createServer(); teste.once('error', () => pronto(false)); teste.listen(porta, '127.0.0.1', () => teste.close(() => pronto(true))); });
const caminho = plataforma => plataforma === 'win32' ? win32 : posix;

/** Pasta vazia ou que já é do Estúdio é usada direto; nas outras, os projetos ficam numa subpasta. */
export function pastaFinal(pasta, plataforma = process.platform, { existe, listar } = disco) {
  const { join, basename } = caminho(plataforma);
  return existe(join(pasta, 'Clientes')) || [NOME, 'StareLore Studio'].includes(basename(pasta)) || basename(pasta) && existe(pasta) && !listar(pasta).length ? pasta : join(pasta, NOME);
}
/** Google Drive para computador: unidade própria no Windows, CloudStorage no Mac, ou pasta espelhada. */
export function sugestoes(plataforma, casa, acesso = disco) {
  const { join } = caminho(plataforma), { existe, listar } = acesso, drives = [];
  if (plataforma === 'win32') for (const letra of 'DEFGHIJKLMNOPQRSTUVWXYZ') for (const raiz of RAIZES) drives.push(`${letra}:\\${raiz}`);
  if (plataforma === 'darwin') { const nuvem = join(casa, 'Library', 'CloudStorage'); for (const conta of listar(nuvem).filter(nome => nome.startsWith('GoogleDrive-'))) for (const raiz of RAIZES) drives.push(join(nuvem, conta, raiz)); }
  for (const raiz of [...RAIZES, 'Google Drive']) drives.push(join(casa, raiz));
  const lista = [NOME, 'StareLore Studio'].map(nome => join(casa, nome)).filter(pasta => existe(join(pasta, 'Clientes'))).map(pasta => ({ tipo: 'usada', pasta }));
  for (const drive of drives.filter(existe)) lista.push({ tipo: 'drive', pasta: pastaFinal(drive, plataforma, acesso) });
  if (!lista.some(item => item.pasta === join(casa, NOME))) lista.push({ tipo: 'local', pasta: join(casa, NOME) });
  return lista;
}
