const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

test('parseSvd indexes peripherals/registers/fields', async () => {
  const { parseSvd } = await import('../out/svd.js');
  const xml = fs.readFileSync(path.join(__dirname, 'fixtures', 'mcu.svd'), 'utf8');
  const idx = parseSvd(xml, 'mcu.svd');
  assert.strictEqual(idx.peripherals.size, 2);
  const gpio = idx.peripherals.get('GPIOA');
  assert.ok(gpio);
  assert.strictEqual(gpio.registers.length, 2);
  const odr = idx.registers.get('GPIOA.ODR');
  assert.ok(odr);
  assert.ok(odr.reg.fields.some((f) => f.name === 'OD0'));
  assert.strictEqual(odr.reg.fields[0].lsb, 0);
});
