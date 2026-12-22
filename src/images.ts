import { randomUUID, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { mkdirSync, lstatSync, readdirSync, unlinkSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Run } from './shared'
type ImageBlock = NonNullable<Run['images']>[number]
type Format = ImageBlock['media_type']
const MB = 1024 * 1024
function format(data: Buffer): Format {
  if (data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png'
  if (data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg'
  if (['GIF87a', 'GIF89a'].includes(data.toString('ascii', 0, 6))) return 'image/gif'
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  throw Error('Choose a PNG, JPEG, GIF or WebP image.')
}
// Only ciphertext touches the temporary directory. This per-process key is
// never persisted. Claude owns the actual content after native submission.
export class Images {
  private key = randomBytes(32)
  private items = new Map<string, { owner: string; size: number; media_type: Format }>()
  constructor(private dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    this.cleanup()
  }
  private verify() {
    const stat = lstatSync(this.dir)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Unsafe image staging directory.')
  }
  cleanup() {
    this.verify()
    for (const f of readdirSync(this.dir))
      if (/^[0-9a-f-]{36}\.cbimg$/.test(f)) {
        try {
          unlinkSync(join(this.dir, f))
        } catch {}
      }
    this.items.clear()
  }
  put(owner: string, bytes: Uint8Array) {
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.byteLength > 5 * MB)
      throw Error('Choose an image up to 5 MiB.')
    const all = [...this.items.values()],
      mine = all.filter((x) => x.owner === owner)
    if (
      mine.length >= 8 ||
      mine.reduce((n, x) => n + x.size, bytes.byteLength) > 15 * MB ||
      all.reduce((n, x) => n + x.size, bytes.byteLength) > 80 * MB
    )
      throw Error('Too many images. Use up to 8 images and 15 MiB per message, or remove other drafts.')
    this.verify()
    const data = Buffer.from(bytes),
      media_type = format(data),
      id = randomUUID()
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', this.key, iv)
    const encrypted = Buffer.concat([iv, cipher.update(data), cipher.final(), cipher.getAuthTag()])
    writeFileSync(join(this.dir, id + '.cbimg'), encrypted, { flag: 'wx', mode: 0o600 })
    this.items.set(id, { owner, size: data.length, media_type })
    return id
  }
  take(owner: string, ids: string[]): ImageBlock[] {
    if (!Array.isArray(ids) || ids.length > 8 || new Set(ids).size !== ids.length)
      throw Error('Invalid image list.')
    this.verify()
    return ids.map((id) => {
      const item = this.items.get(id)
      if (item?.owner !== owner) throw Error('Attachment expired. Attach it again.')
      const file = join(this.dir, id + '.cbimg'),
        s = lstatSync(file)
      if (!s.isFile() || s.size !== item.size + 28) throw Error('Image changed. Attach it again.')
      const data = readFileSync(file),
        dec = createDecipheriv('aes-256-gcm', this.key, data.subarray(0, 12))
      dec.setAuthTag(data.subarray(-16))
      const raw = Buffer.concat([dec.update(data.subarray(12, -16)), dec.final()])
      return { media_type: item.media_type, data: raw.toString('base64') }
    })
  }
  remove(owner: string, id: string) {
    if (this.items.get(id)?.owner !== owner) return
    this.verify()
    try {
      unlinkSync(join(this.dir, id + '.cbimg'))
    } finally {
      this.items.delete(id)
    }
  }
}
