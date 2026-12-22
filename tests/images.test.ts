import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Images } from '../src/images'
test('staging encrypts, isolates, authenticates and removes only owned images', (t) => {
  const path = mkdtempSync(join(tmpdir(), 'cb-images-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  const store = new Images(path)
  const data = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('private content')])
  const id = store.put('a', data)
  const file = join(path, id + '.cbimg')
  assert(!readFileSync(file).includes(data))
  assert.deepEqual(store.take('a', [id]), [{ media_type: 'image/png', data: data.toString('base64') }])
  assert.throws(() => store.take('b', [id]))
  assert.throws(() => store.take('a', [id, id]))
  assert.throws(() => store.put('a', Buffer.from('<svg/>')))
  assert.throws(() => store.put('a', Buffer.alloc(5 * 1024 * 1024 + 1)))
  writeFileSync(file, Buffer.alloc(data.length + 28))
  assert.throws(() => store.take('a', [id]))
  store.remove('a', id)
  assert.equal(readdirSync(path).length, 0)
  for (let i = 0; i < 8; i++) store.put('a', data)
  assert.throws(() => store.put('a', data))
  writeFileSync(join(path, 'keep.txt'), 'user data')
  new Images(path)
  assert.deepEqual(readdirSync(path), ['keep.txt'])
})
