import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error O aplicativo é JavaScript puro.
import { pastaFinal, sugestoes } from '../desktop/pastas.mjs';

const disco = (arvore: Record<string, string[]>) => ({ existe: (pasta: string) => pasta in arvore, listar: (pasta: string) => arvore[pasta] ?? [] });

test('A primeira abertura acha o Google Drive no Windows e no Mac', () => {
  const windows = disco({ 'G:\\Meu Drive': ['Fotos'] });
  assert.deepEqual(sugestoes('win32', 'C:\\Users\\ana', windows), [{ tipo: 'drive', pasta: 'G:\\Meu Drive\\Estudio IA' }, { tipo: 'local', pasta: 'C:\\Users\\ana\\Estudio IA' }]);
  const nuvem = '/Users/ana/Library/CloudStorage', mac = disco({ [nuvem]: ['GoogleDrive-conta', 'Dropbox'], [`${nuvem}/GoogleDrive-conta/My Drive`]: ['a'] });
  assert.equal(sugestoes('darwin', '/Users/ana', mac)[0].pasta, `${nuvem}/GoogleDrive-conta/My Drive/Estudio IA`);
});
test('Quem já usava o Estúdio continua na mesma pasta', () => {
  const lista = sugestoes('win32', 'C:\\Users\\ana', disco({ 'C:\\Users\\ana\\Estudio IA\\Clientes': [] }));
  assert.deepEqual(lista, [{ tipo: 'usada', pasta: 'C:\\Users\\ana\\Estudio IA' }]);
});
test('Pasta com outros arquivos ganha subpasta; vazia ou do Estúdio é usada direto', () => {
  const pastas = disco({ 'D:\\Videos': ['a.mp4'], 'D:\\Nova': [], 'D:\\Antiga': ['Clientes'], 'D:\\Antiga\\Clientes': [], 'D:\\': [] });
  const final = (pasta: string) => pastaFinal(pasta, 'win32', pastas);
  assert.equal(final('D:\\Videos'), 'D:\\Videos\\Estudio IA'); assert.equal(final('D:\\Nova'), 'D:\\Nova'); assert.equal(final('D:\\Antiga'), 'D:\\Antiga'); assert.equal(final('D:\\'), 'D:\\Estudio IA');
});
