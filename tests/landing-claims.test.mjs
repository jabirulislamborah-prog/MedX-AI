// These claims were removed once and came back through a deploy from an old
// branch. Fail loudly if any of them returns.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const BANNED = [/500\+ (Med Students|PDFs)/, /12 Universities/, /2,400\+/, /Faster Retention/, /Rehman/, /A\. Hassan/, /Khoury/, /\$19\b/, /\$149/, /full-length timed mocks/i]
const PAGES = ['app/page.js', 'app/pricing/page.js', 'app/layout.js', 'app/signup/page.js', 'app/login/page.js']

test('public pages carry no made-up social proof or old prices', () => {
  for (const page of PAGES) {
    const source = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8')
    for (const claim of BANNED) assert.doesNotMatch(source, claim, `${page} contains ${claim}`)
  }
})
