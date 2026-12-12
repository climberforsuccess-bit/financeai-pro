// Genera los iconos PWA (192/512) en cada build: barras cian/naranja
// sobre marino, sin dependencias (PNG con zlib de Node).
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(size) {
  const navy = [8, 20, 38]
  const cyan = [103, 232, 249]
  const orange = [249, 115, 22]
  const bars = [
    { x: 0.22, h: 0.32, color: cyan },
    { x: 0.42, h: 0.44, color: cyan },
    { x: 0.62, h: 0.56, color: orange },
  ]
  const bw = size * 0.13
  const base = size * 0.82
  const rows = []
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3)
    for (let x = 0; x < size; x++) {
      let color = navy
      for (const b of bars) {
        if (x >= size * b.x && x < size * b.x + bw && y >= base - size * b.h && y < base) color = b.color
      }
      row.set(color, 1 + x * 3)
    }
    rows.push(row)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

mkdirSync(new URL('../public', import.meta.url), { recursive: true })
for (const size of [192, 512]) {
  writeFileSync(new URL(`../public/pwa-${size}x${size}.png`, import.meta.url), png(size))
  console.log(`icono ${size} generado`)
}
