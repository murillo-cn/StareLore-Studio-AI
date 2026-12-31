import test from 'node:test';
import assert from 'node:assert/strict';
import { higgsfieldCost, priceFromText, ratesIn } from './higgsfieldPricing.js';
import { openRouterImageCost, openRouterVideoCost } from './openrouterPricing.js';
import { Providers, generationSchema } from './providers.js';
import { Credentials } from './credentials.js';
import { HttpError } from './errors.js';

const code = (value: string) => (error: unknown) => error instanceof HttpError && error.code === value;

test('lê as tarifas do Higgsfield escritas em texto', () => {
  assert.deepEqual(ratesIn('480p: $0.05, 720p: $0.10'), { '480p': .05, '720p': .1 });
  assert.equal(ratesIn('Costs $0.15 at 720p and $0.30 at 1080p')['1080p'], .3);
  assert.equal(priceFromText('Per output second. 480p: $0.05, 720p: $0.10.', { resolution: '720p', duration: 5 })!.usd, .5);
  assert.equal(priceFromText('Per output second. 480p: $0.05, 720p: $0.10.', { resolution: '1080p', duration: 5 }), null, 'qualidade fora da tabela não vira preço');
  assert.equal(priceFromText('Nada útil aqui.', { resolution: '720p', duration: 5 }), null);
});

test('outros formatos de tarifa do Higgsfield', () => {
  assert.equal(priceFromText('USD 0.08/sec', { resolution: '1080p', duration: 5 })!.usd, .4);
  assert.equal(priceFromText('Price per second (output): 480p — $0.0739; 720p — $0.1471.', { resolution: '720p', video_url: 'x' }, 10)!.usd, 1.471);
  assert.equal(priceFromText('Base rates per second in USD. 720p $0.3, 1080p $0.7. The source duration is rounded up to whole seconds for billing.', { resolution: '720p', video_url: 'x' }, 5.2)!.usd, 1.8);
  assert.equal(priceFromText('2K output costs $0.13 per generated second. The first five reference images are included; each additional reference image costs $0.08.', { resolution: '2K', duration: 5, image_urls: Array(6).fill('x') })!.usd, .73);
  const kling = '720p: without input video, $0.09 per output second. With input video, $0.06 per billable second. Billable duration = output duration + max(total input video duration, output duration).';
  assert.equal(priceFromText(kling, { resolution: '720p', duration: 10 })!.usd, .9); assert.equal(priceFromText(kling, { resolution: '720p', duration: 10, video_urls: ['x'] }, 5)!.usd, 1.2);
  assert.equal(priceFromText(kling, { resolution: '1080p', duration: 10 }), null);
});

test('preço por token de vídeo soma o vídeo de referência só quando ele existe', () => {
  const text = 'At 480p or 720p, each 1,000 video tokens cost $0.02 without video input or $0.01 with video input.';
  const body = { resolution: '720p', aspect_ratio: '16:9', duration: 5 };
  const plain = priceFromText(text, body)!.usd!;
  assert.ok(Math.abs(plain - 2.16) < .01, String(plain));
  assert.ok(Math.abs(priceFromText(text, { ...body, video_urls: ['x'] }, 5)!.usd! - 2.16) < .01);
  assert.throws(() => higgsfieldCost({ pricing_description: text }, { ...body, video_urls: ['x'] }), code('price_needs_length'));
  assert.throws(() => higgsfieldCost({ pricing_description: 'Cobrança por uso.' }, body), code('price_by_usage'));
  assert.deepEqual(higgsfieldCost({ credits: '4', usd: '0.25' }, body), { credits: 4, usd: .25, estimated: true });
});

test('OpenRouter: níveis, megapixel e tokens conhecidos têm preço; o resto não é inventado', () => {
  const image = generationSchema.parse({ provider: 'openrouter', kind: 'image', model: 'google/gemini-3-pro-image', prompt: 'x', resolution: '2K' });
  const priced = (pricing: object[]) => ({ endpoints: [{ pricing }] });
  assert.equal(openRouterImageCost(priced([{ billable: 'output_image', unit: 'image', variant: 'low_2k', cost_usd: .02 }, { billable: 'output_image', unit: 'image', variant: 'high_2k', cost_usd: .08 }]), image)!.usd, .08);
  assert.equal(openRouterImageCost(priced([{ billable: 'output_image', unit: 'megapixel', cost_usd: .03 }]), image)!.usd, .03);
  assert.equal(openRouterImageCost(priced([{ billable: 'output_image', unit: 'token', cost_usd: .00012 }]), image)!.usd, .1344);
  assert.equal(openRouterImageCost(priced([{ billable: 'output_image', unit: 'token', cost_usd: .00012 }]), { ...image, model: 'outra/imagem' }), null);
  const video = generationSchema.parse({ provider: 'openrouter', kind: 'video', model: 'a/b', prompt: 'x', resolution: '720p', duration: 5 });
  const table = { cents_per_second_output_low_720p: '10', cents_per_second_output_high_720p: '12', cents_per_second_reference_low_720p: '11', cents_per_second_reference_high_720p: '13' };
  assert.equal(openRouterVideoCost(table, video)!.usd, .6);
  assert.equal(openRouterVideoCost(table, { ...video, references: ['https://example.com/a.png'] })!.usd, .65);
});

test('a mesma cotação é perguntada uma vez, e um 429 é repetido em vez de virar "sem preço"', async () => {
  let calls = 0;
  const providers = new Providers(new Credentials({ HF_KEY: 'chave-falsa' }), async () => ++calls === 1 ? new Response(null, { status: 429 }) : Response.json({ credits: '4', usd: '0.25' }));
  providers.waits = [0, 0, 0];
  const input = generationSchema.parse({ provider: 'higgsfield', kind: 'image', model: 'higgsfield-ai/soul/standard', prompt: 'um', resolution: '720p' });
  const [first, second] = await Promise.all([providers.estimate(input), providers.estimate({ ...input, prompt: 'dois' })]);
  assert.equal(first!.usd, .25); assert.deepEqual(first, second); assert.equal(calls, 2);
});
