import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyData,
  generate,
  alphabets,
  defaults,
  matchesSite,
  mergeBackup,
  health,
  validateData,
  websiteURL,
} from '../src/Services/model.ts'
import {
  create,
  unlock,
  encrypt,
  makePin,
  enableRecovery,
  recoveryCode,
  openBackup,
  checkEnvelope,
} from '../src/Services/crypto.ts'
import { newSeed, otp, verifyCode } from '../src/Services/authenticator.ts'
import { detectCode } from '../src/Services/google.ts'
import { commit, storageKey } from '../src/Services/storage.ts'
import { readFile } from 'node:fs/promises'
const secret = 'Testing a unique long passphrase!'
const data = emptyData()
const item = {
  id: 'first',
  title: 'Private entry',
  username: 'name@example.test',
  website: 'https://abc.example.test/login',
  password: 'Sample:password7%',
  notes: 'Only for testing',
  vaultId: data.vaults[0].id,
  updated: 123,
  favorite: true,
}
data.items.push(item)
const live = await create(secret, data)
const { envelope } = live
test('Encrypts all vault fields with an unexportable in-memory key', async () => {
  assert.equal(live.key.extractable, false)
  for (const text of [
    secret,
    'Personal',
    item.title,
    item.password,
    item.notes,
    item.username,
    item.website,
  ])
    assert(!JSON.stringify(envelope).includes(text))
  assert.deepEqual((await unlock(secret, envelope)).data, data)
  assert.deepEqual(
    (await openBackup(new File([JSON.stringify(envelope)], 'test.json'), secret)).data,
    data,
  )
})
test('Wrong secrets, edited headers, corrupted ciphertext and unknown versions fail closed', async () => {
  await assert.rejects(unlock('bad', envelope))
  await assert.rejects(
    unlock(secret, { ...envelope, wrapped: { ...envelope.wrapped, iv: envelope.iv } }),
  )
  const edited = envelope.ciphertext[0] === 'A' ? 'B' : 'A'
  await assert.rejects(
    unlock(secret, { ...envelope, ciphertext: edited + envelope.ciphertext.slice(1) }),
  )
  assert.throws(() => checkEnvelope({ ...envelope, version: 50 }))
  await assert.rejects(openBackup(new File(['not JSON'], 'test.json'), secret))
})
test('Fresh nonces for saves and independent salt for password rotation', async () => {
  const next = await encrypt(live.key, envelope, data)
  assert.notEqual(envelope.iv, next.envelope.iv)
  assert.notEqual(envelope.ciphertext, next.envelope.ciphertext)
  const changed = await create(secret + '2', data)
  assert.notEqual(changed.envelope.salt, envelope.salt)
  await assert.rejects(unlock(secret, changed.envelope))
  assert.deepEqual((await unlock(secret + '2', changed.envelope)).data, data)
})
test('Email key survives edits, resets the original data, and expires on rotation', async () => {
  const code = recoveryCode()
  const recovered = await enableRecovery(live, secret, code, 'test@example.test')
  const updated = await encrypt(recovered.key, recovered.envelope, { ...recovered.data, minutes: 15 })
  assert(!JSON.stringify(updated.envelope).includes(code))
  await assert.rejects(unlock(recoveryCode(), updated.envelope, true))
  const restored = await unlock(code, updated.envelope, true)
  assert.equal(restored.data.minutes, 15)
  const rotated = await create(secret + '2', restored.data)
  await assert.rejects(unlock(code, rotated.envelope, true))
  assert.deepEqual((await unlock(secret + '2', rotated.envelope)).data.items, data.items)
})
test('RFC 6238 SHA-1 six-digit vectors and expiry', async () => {
  const seed = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  for (const [sec, value] of [
    [59, '287082'],
    [1111111109, '081804'],
    [1234567890, '005924'],
    [20000000000, '353130'],
  ]) {
    assert.equal(await otp(seed, Math.floor(sec / 30)), value)
    assert(await verifyCode(seed, value, sec * 1000))
    assert(!(await verifyCode(seed, value, (sec + 90) * 1000)))
  }
  assert.notEqual(newSeed(), newSeed())
})
test('PINs have unique salts and require six digits', async () => {
  const pin = await makePin('234567')
  assert.notEqual(pin.hash, (await makePin('234567')).hash)
  assert.equal(pin.hash, (await makePin('234567', pin.salt)).hash)
  await assert.rejects(makePin('123'))
})
test('Generator uses every selected class with no omitted class', () => {
  for (let mask = 1; mask < 16; mask++) {
    const choices = { ...defaults }
    Object.keys(choices).forEach((k, i) => (choices[k] = !!(mask & (1 << i))))
    for (const size of [12, 20, 64]) {
      const value = generate(size, choices)
      assert.equal(size, value.length)
      for (const [group, letters] of Object.entries(alphabets))
        assert.equal(
          [...value].some((ch) => letters.includes(ch)),
          choices[group],
        )
    }
  }
  assert.throws(() => generate(11))
})
test('Only exact HTTPS origins qualify for click to fill', () => {
  assert(matchesSite(item, 'https://abc.example.test'))
  for (const value of [
    'https://abc.example.test.bad.test',
    'https://example.test',
    'https://abc.example.test:8443',
    'http://abc.example.test',
  ])
    assert(!matchesSite(item, value))
  for (const value of [
    'data:text/plain,no',
    'javascript:alert(1)',
    'https://abc.example.test@bad.test',
    'file:///etc',
  ])
    assert.equal(websiteURL(value), null)
})
test('Merge preserves different passwords, deduplicates and retains local settings', () => {
  const incoming = { ...data, minutes: 30, items: [item, { ...item, id: 'second', password: 'bad' }] }
  const merged = mergeBackup(data, incoming)
  assert.equal(merged.items.length, 2)
  assert.equal(merged.minutes, 5)
  assert.equal(mergeBackup(merged, incoming).items.length, 2)
  assert.throws(() => validateData({ ...data, items: [{ ...item, vaultId: 'bad' }] }))
})
test('Weak and duplicate findings count each login once', () => {
  const risk = health([item, { ...item, id: 'duplicate' }, { ...item, id: 'weak', password: '12345' }])
  assert.equal(risk.reused.length, 2)
  assert.equal(risk.weak.length, 1)
  assert.equal(risk.percent, 0)
  assert.equal(health([]).percent, null)
})
test('Gmail detects a recent labeled code and ignores unrelated, expired and VaultX mail', () => {
  const m = {
    internalDate: '500000',
    snippet: 'Your OTP is 024911.',
    payload: { headers: [{ name: 'From', value: 'Portal <portal@example.test>' }] },
  }
  assert.equal(detectCode(m, 510000).code, '024911')
  assert.equal(detectCode({ ...m, snippet: '123456 is your verification code' }, 510000).code, '123456')
  assert.equal(detectCode(m, 700000), null)
  assert.equal(detectCode({ ...m, snippet: 'Order 234567 has shipped' }, 510000), null)
  assert.equal(detectCode({ ...m, snippet: 'VaultX OTP 123456' }, 510000), null)
})
test('Stale writes and quota failures preserve the last commit', async () => {
  let store = {}
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => store,
        set: async (value) => {
          store = value
        },
      },
    },
  }
  if (!navigator.locks)
    Object.defineProperty(navigator, 'locks', { value: { request: (_, task) => task() } })
  await commit(null, envelope)
  await commit(envelope, envelope)
  const { envelope: second } = await encrypt(live.key, envelope, data)
  await assert.rejects(commit(null, second))
  chrome.storage.local.set = async () => {
    throw new Error('QUOTA')
  }
  await assert.rejects(commit(envelope, second))
  assert.deepEqual(store[storageKey], envelope)
})
test('Manifest contains no site-wide scripts, background service, or legacy hosts', async () => {
  const manifest = JSON.parse(await readFile('public/manifest.json', 'utf8'))
  assert.equal(manifest.manifest_version, 3)
  assert.equal(manifest.content_scripts, undefined)
  assert.equal(manifest.background, undefined)
  assert.deepEqual(manifest.host_permissions, [
    'https://gmail.googleapis.com/*',
    'https://www.googleapis.com/*',
  ])
  assert(!JSON.stringify(manifest).includes('onrender.com'))
})
