import test from 'node:test';
import assert from 'node:assert/strict';
import { dropMention, mentionsIn, missingMention, writeMentions } from '../shared/mentions.js';
import { routeFor } from '../src/features/studio/options.js';
import { HiggsfieldCatalog, buildHiggsfieldInput, selectHiggsfield } from '../server/higgsfield.js';
import { buildVidLabInput } from '../server/vidlab.js';
import { generationSchema } from '../server/providers.js';

const text = 'A pessoa de @imagem1 anda como em @video1, na rua de @Imagem2.', picture = 'https://example.com/a.png';

test('cada modelo recebe a citação na forma que entende', () => {
  assert.equal(writeMentions(text, 'vidlab', 'seedance-2.5'), 'A pessoa de @Image1 anda como em @Video1, na rua de @Image2.');
  assert.equal(writeMentions(text, 'higgsfield', 'kling-video/v4.0/reference-to-video'), 'A pessoa de @image_1 anda como em @video_1, na rua de @image_2.');
  assert.equal(writeMentions(text, 'magnific', 'flux-2'), 'A pessoa de reference image 1 anda como em reference video 1, na rua de reference image 2.');
  assert.equal(writeMentions('fale com joao@imagem1.com e @perfil', 'vidlab', 'x'), 'fale com joao@imagem1.com e @perfil');
});

test('citação sem arquivo avisa, e remover uma referência renumera as outras', () => {
  assert.equal(missingMention(text, 2, 1), ''); assert.match(missingMention(text, 1, 1), /@imagem2/); assert.match(missingMention(text, 2, 0), /@video1/);
  assert.equal(dropMention('@imagem1 com @imagem2 e @video1', 'image', 1), ' com @imagem1 e @video1');
  assert.equal(mentionsIn('sem nada @').length, 0);
});

test('uma imagem citada vira referência, não primeiro quadro', async () => {
  const { entries } = await new HiggsfieldCatalog().entries(), id = 'bytedance/seedance-2.5/image-to-video';
  assert.equal(selectHiggsfield(entries, id, 'video', 1).id, id);
  const cited = selectHiggsfield(entries, id, 'video', 1, 0, true); assert.equal(cited.id, 'bytedance/seedance-2.5/reference-to-video');
  assert.match(String(buildHiggsfieldInput(cited, { prompt: 'A pessoa de @imagem1', aspectRatio: '16:9', resolution: '720p', duration: 5, count: 1, references: [picture] }).prompt), /@Image1/);
  const routes = ['text-to', 'image-to', 'reference-to'].map(name => ({ id: `a/b/${name}-video`, supported: true }));
  assert.equal(routeFor(routes, 'a/b/text-to-video', 1)!.id, 'a/b/image-to-video'); assert.equal(routeFor(routes, 'a/b/text-to-video', 1, 0, true)!.id, 'a/b/reference-to-video');
  const model = { id: 'seedance-2.5', name: 'Seedance 2.5', kind: 'video' as const, params: { prompt: { required: true }, images: { max: 9 }, image_mode: { values: ['first_frame', 'reference'] } } };
  const ask = (prompt: string) => buildVidLabInput(model, generationSchema.parse({ provider: 'vidlab', kind: 'video', model: model.id, prompt, references: [picture] })).input.image_mode;
  assert.equal(ask('anda'), 'first_frame'); assert.equal(ask('@imagem1 anda'), 'reference');
});
