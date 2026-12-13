import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'

const iconSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1024" y2="1024" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#0A1A38"/>
      <stop offset="0.55" stop-color="#123A5C"/>
      <stop offset="1" stop-color="#0D9488"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <circle cx="180" cy="150" r="280" fill="#3B82F6" opacity="0.14"/>
  <circle cx="900" cy="910" r="320" fill="#14B8A6" opacity="0.18"/>
  <g fill="#FFFFFF">
    <rect x="402" y="222" width="220" height="580" rx="30"/>
    <rect x="222" y="402" width="580" height="220" rx="30"/>
  </g>
</svg>`

const splashSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732">
  <defs>
    <radialGradient id="glowA" cx="0.2" cy="0.12" r="0.7">
      <stop offset="0" stop-color="#1E40AF" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#0F172A" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="0.85" cy="0.9" r="0.65">
      <stop offset="0" stop-color="#0D9488" stop-opacity="0.45"/>
      <stop offset="1" stop-color="#0F172A" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="2732" height="2732" fill="#0F172A"/>
  <rect width="2732" height="2732" fill="url(#glowA)"/>
  <rect width="2732" height="2732" fill="url(#glowB)"/>
  <g fill="#FFFFFF" transform="translate(1366 1366) scale(0.78) translate(-512 -512)">
    <rect x="402" y="222" width="220" height="580" rx="30"/>
    <rect x="222" y="402" width="580" height="220" rx="30"/>
  </g>
</svg>`

await mkdir('assets', { recursive: true })
await mkdir('public/icons', { recursive: true })

await sharp(Buffer.from(iconSvg)).png().toFile('assets/icon-only.png')
await sharp(Buffer.from(splashSvg)).png().toFile('assets/splash.png')

for (const size of [192, 512, 180]) {
  await sharp(Buffer.from(iconSvg)).resize(size, size).png().toFile(`public/icons/icon-${size}.png`)
}

const maskable = await sharp(Buffer.from(iconSvg)).resize(410, 410).png().toBuffer()
await sharp({
  create: { width: 512, height: 512, channels: 3, background: '#0F172A' },
})
  .composite([{ input: maskable, gravity: 'center' }])
  .png()
  .toFile('public/icons/icon-maskable-512.png')

await sharp(Buffer.from(iconSvg)).resize(512, 512).flatten({ background: '#0F172A' }).png().toFile('assets/play-icon-512.png')

console.log('Brand assets rendered: icon-only.png, splash.png, Play icon, PWA icons.')
