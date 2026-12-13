import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyData,
  normalizeEmail,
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
import { commit, storageKey, read, lookup, parseStored } from '../src/Services/storage.ts'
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
  const address = 'author@example.test'
  await commit(address, null, envelope)
  await commit(address, envelope, envelope)
  const { envelope: second } = await encrypt(live.key, envelope, data)
  await assert.rejects(commit(address, null, second))
  chrome.storage.local.set = async () => {
    throw new Error('QUOTA')
  }
  await assert.rejects(commit(address, envelope, second))
  assert.deepEqual(await lookup(await read(), address), envelope)
})
test('Popup-only manifest uses a dedicated Google worker and no site-wide scripts or legacy hosts', async () => {
  const manifest = JSON.parse(await readFile('public/manifest.json', 'utf8'))
  assert.equal(manifest.manifest_version, 3)
  assert.equal(manifest.content_scripts, undefined)
  assert.deepEqual(manifest.background, { service_worker: 'google-worker.js', type: 'module' })
  assert.equal(manifest.action.default_popup, 'index.html')
  assert.equal(manifest.options_ui, undefined)
  assert.equal(manifest.options_page, undefined)
  assert(!manifest.permissions.includes('tabs'))
  assert.deepEqual(manifest.host_permissions, [
    'https://gmail.googleapis.com/*',
    'https://www.googleapis.com/*',
  ])
  assert(!JSON.stringify(manifest).includes('onrender.com'))
})

test('Local account normalization rejects malformed and ambiguous addresses', () => {
  assert.equal(normalizeEmail('  Mixed.Case+tag@Example.Test '), 'mixed.case+tag@example.test')
  for (const invalid of [
    '.abc@demo.test',
    'a..b@demo.test',
    'a@demo',
    'name',
    'a@b@c.test',
    'a b@example.test',
    'a@b.test.',
  ])
    assert.throws(() => normalizeEmail(invalid))
})
test('Version 2.0 upgrades require the original envelope and preserve saved logins', async () => {
  let store = { [storageKey]: envelope }
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => store,
        set: async (v) => {
          store = structuredClone(v)
        },
      },
    },
  }
  const email = 'first@example.test'
  const second = 'second@example.test'
  const linked = await encrypt(live.key, envelope, { ...data, loginEmail: email })
  await assert.rejects(commit(email, null, linked.envelope))
  assert.deepEqual(await read(), envelope)
  const upgraded = await commit(email, envelope, linked.envelope)
  assert(!JSON.stringify(store).includes(email))
  const login = await unlock(secret, await lookup(upgraded, email.toUpperCase()))
  assert.equal(login.data.loginEmail, email)
  assert.deepEqual(login.data.items, data.items)
  await assert.rejects(commit(email.toUpperCase(), null, envelope))
  assert.equal(await lookup(upgraded, second), null)
})
test('Each account is isolated during registration, password rotation and concurrent updates', async () => {
  let store = {}
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => structuredClone(store),
        set: async (v) => {
          store = structuredClone(v)
        },
      },
    },
  }
  const email = 'owner@example.test'
  const second = 'second@example.test'
  const first = await create(secret, { ...data, loginEmail: email })
  const other = await create(secret + '2', { ...emptyData(), loginEmail: second })
  await commit(email, null, first.envelope)
  await commit(second, null, other.envelope)
  const changed = await create(secret + '3', first.data)
  await commit(email, first.envelope, changed.envelope)
  await assert.rejects(commit(email, first.envelope, first.envelope))
  const saved = await read()
  assert.equal(Object.keys(saved.profiles).length, 2)
  await assert.rejects(unlock(secret, await lookup(saved, email)))
  assert.equal((await unlock(secret + '3', await lookup(saved, email))).data.items.length, 1)
  assert.equal((await unlock(secret + '2', await lookup(saved, second))).data.items.length, 0)
  assert(!JSON.stringify(saved).includes('@example.test'))
  assert.throws(() => parseStored({ ...saved, version: 7 }))
})
test('Google connection uses the original public ID and validates the OAuth callback state', async () => {
  const { connectGmail, googleClient } = await import('../src/Services/google.ts')
  assert.equal(googleClient, '39063674742-fchrcdvkro4de4iqburbe3viuracq9qb.apps.googleusercontent.com')
  const url = 'https://fcpmlemkhonoeeohifpdhfddildokohd.chromiumapp.org/oauth2'
  globalThis.chrome = {
    identity: {
      getRedirectURL: () => url,
      launchWebAuthFlow: async (req) => {
        const request = new URL(req.url)
        assert.equal(request.searchParams.get('client_id'), googleClient)
        assert.equal(request.searchParams.get('redirect_uri'), url)
        assert(!request.searchParams.has('client_secret'))
        return url + '#state=invalid&access_token=fake'
      },
    },
  }
  await assert.rejects(connectGmail(), /Google authorization failed/)
})

test('Extension identity and the Google redirect stay stable on upgrade', async () => {
  const { createHash } = await import('node:crypto')
  const manifest = JSON.parse(await readFile('public/manifest.json', 'utf8'))
  const pkg = JSON.parse(await readFile('package.json', 'utf8'))
  assert.equal(pkg.version, manifest.version)
  const id = createHash('sha256')
    .update(Buffer.from(manifest.key, 'base64'))
    .digest('hex')
    .slice(0, 32)
    .replace(/./g, (c) => String.fromCharCode(parseInt(c, 16) + 97))
  assert.equal(id, 'fcpmlemkhonoeeohifpdhfddildokohd')
  const { redirectURL } = await import('../src/Services/google.ts')
  globalThis.chrome = {
    identity: { getRedirectURL: (path) => 'https://' + id + '.chromiumapp.org/' + path },
  }
  assert.equal(redirectURL(), 'https://fcpmlemkhonoeeohifpdhfddildokohd.chromiumapp.org/oauth2')
})

test('A denied consent response shows actionable 403 help and keeps the inbox disconnected', async () => {
  const { connectGmail } = await import('../src/Services/google.ts')
  const redirect = 'https://fixture.chromiumapp.org/oauth2'
  globalThis.chrome = {
    identity: {
      getRedirectURL: () => redirect,
      launchWebAuthFlow: async ({ url }) => {
        const state = new URL(url).searchParams.get('state')
        return redirect + '#error=access_denied&state=' + state
      },
    },
  }
  await assert.rejects(connectGmail(), /403.*test user/)
})

test('Pending setup is isolated, expires and cannot be removed by a stale popup', async () => {
  const { setupKey, readSetup, clearSetup, keyDigest } = await import('../src/Services/setup.ts')
  const store = {}
  globalThis.chrome = {
    storage: {
      session: {
        get: async () => store,
        remove: async (k) => {
          delete store[k]
        },
      },
    },
  }
  const current = {
    kind: 'recovery',
    stage: 'sent',
    id: 'pending',
    expires: Date.now() + 60_000,
    digest: await keyDigest('new key'),
  }
  store[setupKey('first')] = current
  await clearSetup('first', 'old')
  assert.deepEqual(await readSetup('first'), current)
  assert.equal(await readSetup('other'), null)
  assert.notEqual(await keyDigest('old key'), current.digest)
  assert.equal(await keyDigest(' new key '), current.digest)
  current.expires = Date.now() - 1
  assert.equal(await readSetup('first'), null)
  await clearSetup('first', 'pending')
  assert.equal(Object.keys(store).length, 0)
})

test('The worker only accepts popup requests and a closed popup can resume Google setup', async () => {
  const { readSetup, clearSetup } = await import('../src/Services/setup.ts')
  const store = {}
  const sender = { id: 'fixture', url: 'chrome-extension://fixture/index.html' }
  let popupAttempts = 0
  let release, signal
  const approval = new Promise((r) => {
    release = r
  })
  const started = new Promise((r) => {
    signal = r
  })
  const redirect = 'https://fixture.chromiumapp.org/oauth2'
  globalThis.chrome = {
    runtime: {
      id: sender.id,
      getURL: (p) => 'chrome-extension://fixture/' + p,
      onMessage: { addListener() {} },
    },
    identity: {
      getRedirectURL: () => redirect,
      launchWebAuthFlow: async ({ url }) => {
        signal()
        await approval
        return redirect + '#error=access_denied&state=' + new URL(url).searchParams.get('state')
      },
    },
    storage: {
      session: {
        get: async () => store,
        set: async (v) => Object.assign(store, v),
        remove: async (k) => {
          delete store[k]
        },
      },
    },
    action: {
      openPopup: async () => {
        popupAttempts++
        throw new Error('Manually reopen')
      },
    },
  }
  const { runSetup, validRequest } = await import('../src/google-worker.ts')
  const input = { action: 'vaultx.authorize', kind: 'mail', account: envelope.salt }
  assert(validRequest(input, sender))
  assert(!validRequest(input, { ...sender, id: 'unknown' }))
  assert(!validRequest(input, { ...sender, url: 'https://unrelated.test/' }))
  assert(!validRequest({ ...input, account: 'invalid' }, sender))
  const running = runSetup(input)
  await started
  assert.equal((await readSetup(input.account)).stage, 'waiting')
  await assert.rejects(runSetup(input), /already in progress/)
  release()
  await running
  const result = await readSetup(input.account)
  assert.equal(result.stage, 'failed')
  assert.match(result.message, /403/)
  assert.equal(popupAttempts, 1)
  await clearSetup(input.account, result.id)
  assert.equal(await readSetup(input.account), null)
})

test('Popup UI and worker contain no tab launchers', async () => {
  const { readdir } = await import('node:fs/promises')
  for (const name of await readdir('src', { recursive: true })) {
    if (!/\.(ts|tsx|css)$/.test(name)) continue
    const src = await readFile('src/' + name, 'utf8')
    assert.doesNotMatch(
      src,
      /view=full|openOptionsPage|open_in_tab|tabs\.create|windows\.create|window\.open\(|_blank|\.full\s|Open full tab/,
      name,
    )
  }
})
