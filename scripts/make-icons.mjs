// Draws the app icons: a white "U" on Umiya red. Run after changing the design:
//   node scripts/make-icons.mjs
//
// The "U" is a stroked path rather than text, so the result does not depend on installed fonts.
import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const RED = '#C62828'

// A 100 × 100 drawing. `scale` shrinks the letter (maskable icons keep it inside the safe circle);
// `corner` rounds the red square (0 = full bleed, for icons the phone masks itself).
function svg({ corner, scale = 1 }) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="${corner}" fill="${RED}"/>
  <g transform="translate(50 50) scale(${scale}) translate(-50 -50)">
    <path d="M34 24.5 V53.5 A16 16 0 0 0 66 53.5 V24.5" fill="none" stroke="#fff" stroke-width="12"/>
  </g>
</svg>`)
}

const png = (size, drawing) => sharp(drawing, { density: 72 * Math.ceil(size / 100) }).resize(size, size).png().toBuffer()

// favicon.ico holding PNG images (every current browser reads PNG inside ICO).
function ico(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(1, 2) // type: icon
  header.writeUInt16LE(images.length, 4)
  const entries = Buffer.alloc(16 * images.length)
  let offset = header.length + entries.length
  images.forEach(({ size, data }, i) => {
    const at = i * 16
    entries.writeUInt8(size % 256, at) // 0 means 256
    entries.writeUInt8(size % 256, at + 1)
    entries.writeUInt16LE(1, at + 4) // colour planes
    entries.writeUInt16LE(32, at + 6) // bits per pixel
    entries.writeUInt32LE(data.length, at + 8)
    entries.writeUInt32LE(offset, at + 12)
    offset += data.length
  })
  return Buffer.concat([header, entries, ...images.map((image) => image.data)])
}

const rounded = svg({ corner: 22 })
const fullBleed = svg({ corner: 0 })
const maskable = svg({ corner: 0, scale: 0.8 })

const files = {
  'public/icons/icon-192.png': await png(192, rounded),
  'public/icons/icon-512.png': await png(512, rounded),
  'public/icons/icon-maskable-512.png': await png(512, maskable),
  'src/app/icon.png': await png(192, rounded),
  // iOS rounds the corners itself and turns transparent pixels black, so this one is full bleed.
  'src/app/apple-icon.png': await png(180, fullBleed),
  'src/app/favicon.ico': ico(
    await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(size, rounded) }))),
  ),
}

for (const [path, data] of Object.entries(files)) {
  await writeFile(path, data)
  console.log(`${path}  ${data.length} bytes`)
}
