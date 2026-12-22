export interface Photo {
  id: string
  url: string
  name: string
  thumb?: string
}
export async function thumbnail(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  const scale = Math.min(1, 180 / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}
export function releasePictures(entries: import('./shared').Entry[]) {
  for (const entry of entries)
    for (const p of entry.pictures || []) if (p.url?.startsWith('blob:')) URL.revokeObjectURL(p.url)
}
export async function stage(owner: string, file: File): Promise<Photo> {
  if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type))
    throw Error('Use a PNG, JPEG, GIF or WebP image. For animated images Claude sees the first frame.')
  if (file.size > 5 * 1024 * 1024) throw Error('Image exceeds 5 MiB. Resize it before attaching.')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      throw Error('This image could not be decoded. Try another file.')
    }
    if (img.naturalHeight > 8000 || img.naturalWidth > 8000)
      throw Error('Resize the image to 8000 pixels or smaller on each side.')
    const thumb = await thumbnail(url)
    const id = await window.base.image(owner, new Uint8Array(await file.arrayBuffer()))
    return { url, id, name: file.name || 'Pasted image', thumb }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}
export function discard(owner: string, photo: Photo) {
  URL.revokeObjectURL(photo.url)
  void window.base.removeImage(owner, photo.id)
}
