// Подготовка фото профиля на клиенте: проверка файла, обрезка по центру в квадрат и сжатие через canvas.

export const AVATAR_SIZE = 256
export const AVATAR_QUALITY = 0.85
export const AVATAR_MAX_SOURCE_BYTES = 10 * 1024 * 1024
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Текст ошибки по-русски или '' если файл подходит. */
export function validateAvatarFile(file) {
  if (!file) return 'Выберите файл изображения'
  if (!AVATAR_TYPES.includes(file.type)) return 'Подходят только изображения JPEG, PNG или WebP'
  if (file.size > AVATAR_MAX_SOURCE_BYTES) return 'Файл слишком большой: максимум 10 МБ'
  return ''
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('decode'))
    }
    image.src = url
  })
}

/** Файл → data URL JPEG 256×256 (центральный квадрат исходного изображения). */
export async function fileToAvatarDataUrl(file) {
  let image
  try {
    image = await loadImage(file)
  } catch {
    throw new Error('Не удалось прочитать изображение. Выберите другой файл.')
  }
  const side = Math.min(image.naturalWidth, image.naturalHeight)
  if (!side) throw new Error('Не удалось прочитать изображение. Выберите другой файл.')

  const canvas = document.createElement('canvas')
  canvas.width = AVATAR_SIZE
  canvas.height = AVATAR_SIZE
  const context = canvas.getContext('2d')
  // JPEG без прозрачности: подложка под прозрачные PNG/WebP
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE)
  context.imageSmoothingQuality = 'high'
  const sx = (image.naturalWidth - side) / 2
  const sy = (image.naturalHeight - side) / 2
  context.drawImage(image, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE)

  const dataUrl = canvas.toDataURL('image/jpeg', AVATAR_QUALITY)
  if (!dataUrl.startsWith('data:image/jpeg')) throw new Error('Не удалось обработать изображение.')
  return dataUrl
}
