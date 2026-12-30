import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error O aplicativo é JavaScript puro.
import { criarAtualizador } from '../desktop/atualizacao.mjs';

function montar(respostas: number[], updater: Record<string, unknown> = {}) {
  const perguntas: { message: string; detail: string }[] = [], feito: string[] = [];
  const procurar = criarAtualizador({
    versao: '1.7.0', progresso: () => undefined, reiniciar: async () => { feito.push('reiniciou'); }, perguntar: async (opcoes: { message: string; detail: string }) => { perguntas.push(opcoes); return respostas.shift(); },
    updater: { on: () => undefined, checkForUpdates: async () => ({ isUpdateAvailable: true, updateInfo: { version: '1.8.0', releaseNotes: '<ul><li>Fio solto</li></ul><p>Baixe <strong>Estudio-IA-Instalador-1.8.0.exe</strong> e abra.</p>' } }), downloadUpdate: async () => { feito.push('baixou'); }, ...updater },
  }) as (manual?: boolean) => Promise<string>;
  return { procurar, perguntas, feito };
}
test('Só baixa a versão nova depois do sim, e reinicia quando a pessoa aceita', async () => {
  const { procurar, perguntas, feito } = montar([0, 0]); await procurar();
  assert.deepEqual(feito, ['baixou', 'reiniciou']); assert.equal(perguntas[0].message, 'Versão 1.8.0 disponível'); assert.equal(perguntas[0].detail, 'Fio solto\n\nVocê está na 1.7.0.');
});
test('Lembrar depois não insiste na mesma sessão, mas o botão de procurar pergunta de novo', async () => {
  const { procurar, perguntas, feito } = montar([1, 1]); await procurar(); await procurar(); assert.equal(perguntas.length, 1);
  await procurar(true); assert.equal(perguntas.length, 2); assert.deepEqual(feito, []);
});
test('Sem internet, sem novidade ou com download falho, nada muda', async () => {
  const fora = montar([], { checkForUpdates: async () => { throw new Error('offline'); } }); assert.match(await fora.procurar(true), /Não consegui/);
  const igual = montar([], { checkForUpdates: async () => ({ isUpdateAvailable: false }) }); assert.match(await igual.procurar(true), /mais nova, 1\.7\.0/);
  const caiu = montar([0, 0], { downloadUpdate: async () => { throw new Error('caiu'); } }); assert.match(await caiu.procurar(), /Nada mudou/); assert.deepEqual(caiu.feito, []);
});
