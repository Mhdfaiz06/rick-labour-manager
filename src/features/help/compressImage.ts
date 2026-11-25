// Shrinks a picked screenshot / photo on the phone before upload: at most 1600 px on the longer side, JPEG.
import { SCREENSHOT_MAX_BYTES, fitWithin } from './reportInfo'

const MAX_SIDE = 1600

async function decode(file: Blob): Promise<{ img: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    const bmp = await createImageBitmap(file)
    return { img: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
  }
  const url = URL.createObjectURL(file)
  const img = new Image()
  img.src = url
  await img.decode()
  return { img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))

/** Returns a JPEG under 5 MB, or throws Error('image') if the file can't be read as a picture. */
export async function compressImage(file: Blob): Promise<Blob> {
  let src
  try {
    src = await decode(file)
  } catch {
    throw new Error('image')
  }
  try {
    const { width, height } = fitWithin(src.width, src.height, MAX_SIDE)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('image')
    ctx.fillStyle = '#fff' // transparent PNGs become white, not black
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(src.img, 0, 0, width, height)
    for (const q of [0.82, 0.7, 0.55, 0.4]) {
      const blob = await toJpeg(canvas, q)
      if (blob && blob.size <= SCREENSHOT_MAX_BYTES) return blob
    }
    throw new Error('too-big')
  } finally {
    src.close()
  }
}
