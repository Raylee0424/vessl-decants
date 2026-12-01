import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFragranticaUrl as parse } from '../shared/fragrantica.js'

const ok = 'https://www.fragrantica.com/perfume/Dior/Sauvage-31861.html'

test('valid links', () => {
  assert.deepEqual(parse(ok), { brand: 'Dior', name: 'Sauvage', id: '31861', url: ok })
  assert.equal(parse('https://fragrantica.com/perfume/Dior/Sauvage-31861.html').brand, 'Dior')
  assert.equal(parse(`  ${ok}  `).name, 'Sauvage')
  const r = parse('https://www.fragrantica.com/perfume/Maison-Francis-Kurkdjian/Baccarat-Rouge-540-33519.html')
  assert.equal(r.brand, 'Maison Francis Kurkdjian')
  assert.equal(r.name, 'Baccarat Rouge 540')
  assert.equal(r.id, '33519')
  assert.equal(parse(ok + '?x=1#y').id, '31861')
})

test('encoded characters', () => {
  const r = parse('https://www.fragrantica.com/perfume/Yves%20Saint%20Laurent/Y%20Eau%20de%20Parfum-50521.html')
  assert.equal(r.brand, 'Yves Saint Laurent')
  assert.equal(r.name, 'Y Eau de Parfum')
  assert.equal(parse('https://www.fragrantica.com/perfume/Hermès/Terre-d%27Hermès-1.html').name, "Terre d'Hermès")
  assert.equal(parse('https://www.fragrantica.com/perfume/Creed/Aventus%00-1.html').name, 'Aventus')
  assert.equal(parse('https://www.fragrantica.com/perfume/Bad%E0%A4%A/Name-1.html'), null)
})

test('other hosts and schemes', () => {
  assert.equal(parse('http://www.fragrantica.com/perfume/Dior/Sauvage-31861.html'), null)
  assert.equal(parse('https://www.fragrantica.com.evil.com/perfume/Dior/Sauvage-31861.html'), null)
  assert.equal(parse('https://evilfragrantica.com/perfume/Dior/Sauvage-31861.html'), null)
  assert.equal(parse('https://fragrantica.com@evil.com/perfume/Dior/Sauvage-31861.html'), null)
  assert.equal(parse('https://user:pw@www.fragrantica.com/perfume/Dior/Sauvage-31861.html'), null)
  assert.equal(parse('https://www.fragrantica.com:8443/perfume/Dior/Sauvage-31861.html'), null)
  assert.equal(parse('https://www.fragrantica.es/perfume/Dior/Sauvage-31861.html'), null)
  assert.equal(parse('javascript:alert(1)'), null)
})

test('malformed', () => {
  for (const v of ['', 'not a url', 'https://www.fragrantica.com/', 'https://www.fragrantica.com/perfume/Dior/Sauvage.html',
    'https://www.fragrantica.com/perfume/Dior/-31861.html', 'https://www.fragrantica.com/perfume/Dior/Sauvage-abc.html',
    'https://www.fragrantica.com/designers/Dior.html', 'https://www.fragrantica.com/perfume/Dior/Sauvage-1.html/extra',
    null, undefined, 42, {}]) assert.equal(parse(v), null, String(v))
})
