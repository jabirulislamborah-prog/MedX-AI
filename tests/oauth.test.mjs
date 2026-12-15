import test from 'node:test'
import assert from 'node:assert/strict'
import { mustResetPassword, safeNext } from '../lib/auth/oauth.js'

const user = (providers, app_metadata = {}) => ({ identities: providers.map((provider) => ({ provider })), app_metadata })

test('the callback only redirects within the site', () => {
  assert.equal(safeNext('/reset-password'), '/reset-password')
  for (const bad of [null, '', '@evil.example', '//evil.example', '/\\evil.example', 'https://evil.example']) {
    assert.equal(safeNext(bad), '/dashboard')
  }
})

test('linking a provider to an unproven password account locks the password', () => {
  assert.equal(mustResetPassword(user(['email', 'google'])), true)
  assert.equal(mustResetPassword(user(['email', 'google'], { email_proven: true })), false)
  assert.equal(mustResetPassword(user(['google'])), false)
  assert.equal(mustResetPassword(user(['email'])), false)
})
