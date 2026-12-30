import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTheme, shades } from '../src/lib/theme';

test('a fresh install opens as Estúdio IA and an existing one keeps Starelore', () => {
  assert.equal(parseTheme(null, false).brand, 'estudio'); assert.equal(parseTheme(null, true).brand, 'starelore');
  assert.equal(parseTheme('{"brand":"estudio"}', true).brand, 'estudio'); assert.equal(parseTheme('quebrado', false).accents.estudio, '#D1FE17');
  const saved = parseTheme('{"brand":"starelore","accents":{"starelore":"#00aaff","estudio":"red;}"}}', false);
  assert.deepEqual(saved.accents, { estudio: '#D1FE17', starelore: '#00aaff' });
});
test('any accent stays readable', () => {
  assert.equal(shades('#D1FE17').on, '#0A0A0B'); assert.equal(shades('#D1FE17').text, '#D1FE17'); assert.equal(shades('#FF1F5A').text, '#FF1F5A');
  assert.equal(shades('#101060').on, '#FFFFFF'); assert.notEqual(shades('#101060').text, '#101060');
});
