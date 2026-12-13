// Runs against an unpacked extension by default. MOCK_CHROME=1 uses a
// loopback fixture for headless shells built without extensions.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve, extname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { readFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { otp } from '../src/Services/authenticator.ts'
import { fillForm, fillCodeField } from '../src/Services/autofill.ts'
const dist = resolve('dist')
const manifest = JSON.parse(await readFile(join(dist, 'manifest.json'), 'utf8'))
const id = createHash('sha256')
  .update(Buffer.from(manifest.key, 'base64'))
  .digest('hex')
  .slice(0, 32)
  .replace(/./g, (c) => String.fromCharCode(parseInt(c, 16) + 97))
const mock = process.env.MOCK_CHROME === '1'
let server
let base = 'chrome-extension://' + id
if (mock) {
  server = createServer(async (req, res) => {
    const name = new URL(req.url, 'http://127.0.0.1').pathname
    if (!/^\/(icons\/|assets\/)?[\w.-]+$/.test(name)) {
      res.writeHead(404).end()
      return
    }
    try {
      const file = await readFile(join(dist, name))
      res.setHeader(
        'Content-Type',
        {
          '.png': 'image/png',
          '.html': 'text/html',
          '.css': 'text/css',
          '.js': 'text/javascript',
          '.woff2': 'font/woff2',
          '.svg': 'image/svg+xml',
        }[extname(name)] || 'text/plain',
      )
      res.setHeader('Content-Security-Policy', manifest.content_security_policy.extension_pages)
      res.end(file)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = 'http://127.0.0.1:' + server.address().port
}
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  executablePath: process.env.CHROMIUM_PATH,
  ignoreDefaultArgs: ['--disable-extensions'],
  args: ['--disable-gpu', '--disable-extensions-except=' + dist, '--load-extension=' + dist],
  viewport: { width: 410, height: 592 },
  acceptDownloads: true,
})
ctx.setDefaultTimeout(5000)
const page = ctx.pages()[0]
const issues = []
page.on('pageerror', (e) => issues.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') issues.push(m.text())
})
const get = (name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first()
const click = (name) => get(name).click()
const field = (name, value) => page.getByLabel(name, { exact: true }).fill(value)
const text = (t) => page.getByText(t, { exact: true }).first().waitFor()
const title = (t) => page.getByRole('heading', { name: t }).first().waitFor()
const screenshot = async (name) => {
  if (process.env.SCREENSHOTS) {
    await mkdir(process.env.SCREENSHOTS, { recursive: true })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: join(process.env.SCREENSHOTS, name + '.png'), animations: 'disabled' })
  }
}
const secret = 'green hills make bright mornings!'
const email = 'owner@example.test'
async function login(password = secret, address = email) {
  await field('Email', address)
  await field('Password', password)
  await click('Login')
}
async function register(address, password) {
  await field('Email', address)
  await field('Password', password)
  await field('Confirm password', password)
  await click('Register')
}

let recovery = ''
let googleReads = 0
let calls = 0
if (mock) {
  await ctx.addInitScript(() => {
    const listeners = new Set()
    window.chrome ??= {}
    function area(store, scope) {
      return {
        async setAccessLevel() {},
        async set(values) {
          const changed = {}
          for (const [k, value] of Object.entries(values)) {
            if (window.failSave) throw new Error('QUOTA')
            changed[k] = { newValue: value }
            store.setItem(k, JSON.stringify(value))
          }
          listeners.forEach((fn) => fn(changed, scope))
        },
        async remove(keys) {
          for (const key of [keys].flat()) {
            store.removeItem(key)
            listeners.forEach((fn) => fn({ [key]: { newValue: undefined } }, scope))
          }
        },
        async get(k) {
          return store.getItem(k) ? { [k]: JSON.parse(store.getItem(k)) } : {}
        },
      }
    }
    chrome.storage = {
      local: area(localStorage, 'local'),
      session: area(sessionStorage, 'session'),
      onChanged: {
        addListener: (fn) => listeners.add(fn),
        removeListener: (fn) => listeners.delete(fn),
      },
    }
    chrome.tabs = { query: async () => [{ id: 20, url: 'https://example.test/login' }] }
    let handler
    chrome.runtime = {
      id: 'test',
      getURL: (path) => location.origin + '/' + path,
      onMessage: {
        addListener(fn) {
          handler = fn
        },
      },
      async sendMessage(message) {
        await import('/google-worker.js')
        return new Promise((resolve, reject) => {
          const accepted = handler(message, { id: 'test', url: location.href }, resolve)
          if (!accepted) reject(new Error('Rejected popup message'))
        })
      },
    }
    chrome.action = {
      async openPopup() {
        window.resumed = true
      },
    }
    chrome.identity = {
      getRedirectURL: (path) => 'https://test.chromiumapp.org/' + path,
      launchWebAuthFlow: async ({ url }) => {
        const params = new URL(url).searchParams
        if (window.denyAccess)
          return params.get('redirect_uri') + '#state=' + params.get('state') + '&error=access_denied'
        return (
          params.get('redirect_uri') +
          '#state=' +
          params.get('state') +
          '&access_token=test-only&expires_in=3600'
        )
      },
    }
  })
}
await ctx.route('https://**/*', async (route) => {
  const url = new URL(route.request().url())
  if (url.hostname === 'example.test') {
    return route.fulfill({
      contentType: 'text/html',
      body: '<form method="post"><input type="email"><input type="password"><input autocomplete="one-time-code"></form>',
    })
  }
  calls++
  if (!mock || !['www.googleapis.com', 'gmail.googleapis.com'].includes(url.hostname))
    return route.abort()
  const reply = (json) =>
    route.fulfill({
      json,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
      },
    })
  if (route.request().method() === 'OPTIONS')
    return route.fulfill({
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
      },
    })
  if (url.pathname.endsWith('/userinfo'))
    return reply({ email: 'test@example.test', verified_email: true })
  if (url.pathname.endsWith('/messages/send')) {
    const email = Buffer.from(route.request().postDataJSON().raw, 'base64url').toString()
    assert(email.startsWith('To: test@example.test'))
    recovery = email.split('\r\n').find((x) => /^[a-zA-Z0-9_-]{32}$/.test(x))
    return reply({ id: 'test-only' })
  }
  if (url.pathname.endsWith('/messages')) return reply({ messages: [{ id: 'mock-id' }] })
  if (url.pathname.endsWith('/messages/mock-id')) {
    googleReads++
    return reply({
      internalDate: String(Date.now()),
      snippet: 'Your verification code is 126345.',
      payload: { headers: [{ name: 'From', value: 'demo@example.test' }] },
    })
  }
  return route.abort()
})
try {
  await page.goto(base + '/index.html')
  await title('Register')
  if (!mock) {
    const worker =
      ctx.serviceWorkers().find((w) => w.url().endsWith('/google-worker.js')) ??
      (await ctx.waitForEvent('serviceworker', { timeout: 10000 }))
    assert(worker.url().endsWith('/google-worker.js'))
    assert.equal(
      await worker.evaluate(() => chrome.runtime.getManifest().action.default_popup),
      'index.html',
    )
    assert.equal(await page.evaluate(async () => await chrome.action.getPopup({})), base + '/index.html')
  }
  const expectedPopupURL = page.url()
  assert.equal(await get('Open in a full tab').count(), 0)
  assert.equal(await page.evaluate(() => document.body.className), 'popup')
  const initialTabs = ctx.pages().length
  assert.equal(await page.evaluate(() => document.body.getBoundingClientRect().width), 410)
  await screenshot('start')
  await field('Email', 'owner@example.test')
  await field('Password', secret)
  await field('Confirm password', secret + 'different')
  await click('Register')
  await text('The passwords do not match.')
  await register('Owner@Example.test', secret)
  await title('Login')
  await text('Registration successful. Log in to continue.')
  assert.equal(await page.getByLabel('Email', { exact: true }).inputValue(), email)
  assert.equal(await page.getByLabel('Password', { exact: true }).inputValue(), '')
  await screenshot('registered')
  await login(secret, 'unknown@example.test')
  await text('Incorrect email or password. Check the account on this device.')
  await click('Create a new account')
  await register('OWNER@EXAMPLE.TEST', secret)
  await text('This email is already registered in this Chrome profile. Log in instead.')
  await click('Already have an account? Login')
  await login()
  await title('Overview')
  await screenshot('empty')
  await click('Credentials')
  await click('Organize vaults')
  await field('New vault', 'Work')
  await click('Create vault')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  async function add(name, username, pw) {
    await click('Add login')
    await field('Login name', name)
    await field('Username or email', username)
    await field('Website', 'https://example.test')
    await field('Password', pw)
    if (name === 'Studio') await screenshot('editor')
    await click('Save login')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await text(name)
  }
  await add('Studio', 'hello@example.test', 'demo 7* unique Passphrase')
  await add('Classroom', 'campus@example.test', 'testing')
  await add('Cloud notes', 'notes@example.test', 'testing')
  await add('Design team', 'design@example.test', 'demo 9* unique Passphrase')
  await page.getByRole('status').waitFor({ state: 'hidden' })
  await screenshot('vault')
  await click('Open Design team')
  await click('Favorite')
  await get('Unfavorite').waitFor()
  await click('Reveal password')
  await text('demo 9* unique Passphrase')
  await click('Edit login')
  await field('Login name', 'Design workspace')
  await click('Save login')
  await text('Design workspace')
  await click('Favorites')
  assert.equal(await page.locator('.loginRow').count(), 1)
  await click('Favorites')
  await field('Search logins', 'Classroom')
  assert.equal(await page.locator('.loginRow').count(), 1)
  await click('Clear search')
  await page.getByLabel('Filter by vault').selectOption({ label: 'Work' })
  await text('No matching logins')
  await click('Clear filters')
  await click('Overview')
  await page.getByRole('status').waitFor({ state: 'hidden' })
  await screenshot('overview')
  await click('Password generator')
  await page.getByRole('status').waitFor({ state: 'hidden' })
  await screenshot('generator')
  assert(
    await get('Use in new login').evaluate(
      (button) =>
        button.getBoundingClientRect().bottom <=
        document.querySelector('main').getBoundingClientRect().bottom,
    ),
  )
  const old = await page.locator('.passwordText').textContent()
  await click('Regenerate password')
  assert.notEqual(await page.locator('.passwordText').textContent(), old)
  await click('Use in new login')
  await click('Close')
  await click('Security')
  await screenshot('health')
  assert.equal(await page.locator('.risk').count(), 2)
  await click('Settings')
  await screenshot('settings')
  const download = page.waitForEvent('download')
  await page.getByText('Export encrypted backup').click()
  const path = await (await download).path()
  const backup = await readFile(path, 'utf8')
  assert(!backup.includes('example.test') && !backup.includes(secret))
  await page.getByText('Password PIN', { exact: true }).click()
  await field('Current VaultX password', secret)
  await field('New PIN', '364812')
  await field('Confirm PIN', '364812')
  await click('Save changes')
  await text('On · Change or remove PIN')
  await click('Credentials')
  await click('Open Classroom')
  await click('Delete login')
  await field('Password PIN', '111111')
  await click('Verify')
  await text('Incorrect PIN. Attempts left · 2')
  await field('Password PIN', '364812')
  await click('Verify')
  await click('Delete')
  await title('Credentials')
  assert.equal(await page.locator('.loginRow').count(), 3)
  await click('Settings')
  await page.getByText('Import encrypted backup', { exact: true }).click()
  await page.locator('input[type=file]').setInputFiles(path)
  await field('Backup password', secret)
  await click('Import logins')
  await text('Imported 1 new logins')
  await click('Credentials')
  assert.equal(await page.locator('.loginRow').count(), 4)
  await click('Log out')
  await title('Login')
  await screenshot('locked')
  await page.reload()
  await login('bad')
  await text('Incorrect email or password. Check the account on this device.')
  await login()
  await click('Credentials')
  await text('Design workspace')
  await click('Log out')
  await click('Create a new account')
  const other = 'another@example.test'
  const otherPw = 'different login phrase here'
  await register(other, secret)
  await title('Login')
  await login(secret, other)
  await click('Credentials')
  await text('Your vault is ready')
  assert.equal(await page.locator('.loginRow').count(), 0)
  await click('Settings')
  await page.getByText('Change login password', { exact: true }).click()
  await field('Current VaultX password', 'bad')
  await field('New password', otherPw)
  await field('Confirm new password', otherPw)
  await click('Save changes')
  await text('Incorrect password, recovery key or damaged vault.')
  await field('Current VaultX password', secret)
  await click('Save changes')
  await text('Login password changed')
  await click('Log out')
  await login(secret, other)
  await text('Incorrect email or password. Check the account on this device.')
  await login(otherPw, other)
  await title('Overview')
  console.log(
    'OK • register then login, wrong email, duplicate account, profile isolation, change password and logout.',
  )
  await click('Log out')
  await login()
  await title('Overview')
  await click('Credentials')
  await text('Design workspace')
  await click('Settings')
  await page.getByText('Two-factor authentication', { exact: true }).click()
  const seed = await page.locator('.seed').innerText()
  const current = async () => otp(seed, Math.floor((await page.evaluate(() => Date.now())) / 30000))
  await field('Current VaultX password', secret)
  await field('Authenticator code', await current())
  await click('Enable authenticator')
  await text('On · Local authenticator')
  await click('Log out')
  await login()
  await title('Two-step verification')
  const possible = await Promise.all(
    [-1, 0, 1].map((offset) => otp(seed, Math.floor(Date.now() / 30000) + offset)),
  )
  const wrong = ['000000', '000001', '000002', '000003'].find((code) => !possible.includes(code))
  await field('Authenticator code', wrong)
  await click('Verify code')
  await text('Invalid code. Check your authenticator and device clock.')
  await field('Authenticator code', await current())
  await click('Verify code')
  await title('Overview')
  await click('Settings')
  await page.getByLabel('Auto-lock', { exact: true }).selectOption('1')
  await text('Preferences saved')
  await page.clock.install({ time: new Date() })
  await page.clock.fastForward(61000)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await title('Login')
  await text('Locked after inactivity.')
  await login()
  await title('Two-step verification')
  await field(
    'Authenticator code',
    await otp(seed, Math.floor((await page.evaluate(() => Date.now())) / 30000)),
  )
  await click('Verify code')
  await title('Overview')
  await page.reload()
  await login()
  await title('Two-step verification')
  await field(
    'Authenticator code',
    await otp(seed, Math.floor((await page.evaluate(() => Date.now())) / 30000)),
  )
  await click('Verify code')
  await title('Overview')
  assert.equal(calls, 0)
  console.log(
    'OK • offline setup, vaults, CRUD, search, favorites, generator, health, PIN, backup, lock, reload, popup, TOTP. Zero external requests.',
  )
  if (mock) {
    await click('Settings')
    await page.getByText('Email recovery', { exact: true }).click()
    assert.equal(await get('Open full tab').count(), 0)
    await field('Current VaultX password', secret)
    await click('Email my recovery key')
    await text('Recovery email sent')
    assert(recovery)
    assert(!(await page.evaluate((k) => JSON.stringify(sessionStorage).includes(k), recovery)))
    // Opening a separate mail app closes the extension popup. Resume after unlocking.
    await page.reload()
    await login()
    await field('Authenticator code', await current())
    await click('Verify code')
    await text('Recovery email sent')
    await screenshot('recovery')
    await field('Current VaultX password', secret)
    await field('Recovery key', 'incorrect key')
    await click('Verify recovery key')
    await text('Use the newest recovery key sent to this address.')
    await field('Recovery key', recovery)
    await click('Verify recovery key')
    await text('Recovery key verified and enabled')
    const backupEvent = page.waitForEvent('download')
    await page.getByText('Export encrypted backup').click()
    await field('Password PIN', '364812')
    await click('Verify')
    const recoveryBackup = await (await backupEvent).path()
    await click('Log out')
    await click('Forgot password?')
    const changed = 'next testing passphrase 87352397'
    await field('Email', email)
    await field('Recovery key', recovery)
    await field('New password', changed)
    await field('Confirm password', changed)
    await click('Reset password')
    await field('Authenticator code', await current())
    await click('Verify code')
    await title('Login')
    await login(changed)
    await field('Authenticator code', await current())
    await click('Verify code')
    await title('Overview')
    await click('Settings')
    await page.getByText('Gmail OTP assistant', { exact: true }).click()
    await screenshot('google')
    await page.evaluate(() => {
      window.denyAccess = true
    })
    await field('Current VaultX password', changed)
    await click('Connect Google account')
    await text(
      'Google denied access. If you saw 403, ask the project owner to add your Google account as a test user.',
    )
    await screenshot('blocked')
    assert.equal(googleReads, 0)
    await page.evaluate(() => {
      window.denyAccess = false
    })
    await field('Current VaultX password', changed)
    await click('Connect Google account')
    await text('Google account selected')
    assert(await page.evaluate(() => window.resumed))
    await page.reload()
    await login(otherPw, other)
    await title('Overview')
    assert.equal(await get('Finish connection').count(), 0)
    await click('Log out')
    await login(changed)
    await field('Authenticator code', await current())
    await click('Verify code')
    await text('Google account selected')
    await screenshot('resume')
    await click('Finish connection')
    await text('Gmail connected')
    await click('Credentials')
    await text('Recent OTP · demo@example.test')
    assert.equal(googleReads, 1)
    await page.evaluate(() => {
      window.failSave = true
    })
    await click('Add login')
    await field('Login name', 'Should not save')
    await field('Password', 'offline test')
    await click('Save login')
    await text('Chrome could not save the vault. Check free space and try again.')
    await click('Close')
    await page.reload()
    await title('Login')
    assert.equal(await get('Forgot password?').count(), 0)
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await click('Restore encrypted backup')
    await page.locator('input[type=file]').setInputFiles(recoveryBackup)
    await click('Use emailed recovery key instead')
    assert.equal(await page.locator('input[type=file]').evaluate((e) => e.files.length), 1)
    await field('Email', email)
    await field('Recovery key', recovery)
    await field('New password', changed)
    await field('Confirm password', changed)
    await click('Restore backup')
    await field('Authenticator code', await current())
    await click('Verify code')
    await title('Login')
    await login(changed)
    await field('Authenticator code', await current())
    await click('Verify code')
    await title('Overview')
    await click('Credentials')
    assert.equal(await page.locator('.loginRow').count(), 4)
    console.log('OK • restored a backup after storage removal using the emailed key and TOTP.')
    console.log(
      'OK • simulated OAuth, Gmail delivery, key confirmation, reset with TOTP, inbox check, write failure.',
    )
  }
  if (mock) {
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await click('Restore encrypted backup')
    await page.locator('input[type=file]').setInputFiles(path)
    await field('Email', 'another@example.test')
    await field('Backup password', secret)
    await click('Restore backup')
    await text('Enter the original email for this backup.')
    assert.equal(await page.evaluate(() => localStorage.getItem('vaultx.v2')), null)
    await field('Email', email)
    await click('Restore backup')
    await text('Backup restored. Log in to continue.')
    await login()
    await title('Overview')
    await click('Credentials')
    assert.equal(await page.locator('.loginRow').count(), 4)
    console.log(
      'OK • rejected the wrong backup email and restored all four logins using the correct account.',
    )
    const { emptyData } = await import('../src/Services/model.ts')
    const { create } = await import('../src/Services/crypto.ts')
    const old = emptyData()
    old.vaults[0].name = 'Old personal'
    const original = (await create(secret, old)).envelope
    await page.evaluate((e) => localStorage.setItem('vaultx.v2', JSON.stringify(e)), original)
    await page.reload()
    await title('Add your login email')
    await screenshot('legacy')
    await field('Email', email)
    await field('Existing master password', 'wrong')
    await click('Link email')
    await text('Incorrect password, recovery key or damaged vault.')
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('vaultx.v2'))), original)
    await field('Existing master password', secret)
    await click('Link email')
    await title('Login')
    await login()
    await title('Overview')
    await click('Vaults')
    await text('Old personal')
    console.log(
      'OK • incorrect password preserves the original v2.0 vault, correct password links email in-place.',
    )
  }
  assert.equal(page.url(), expectedPopupURL)
  assert.equal(ctx.pages().length, initialTabs)
  console.log('OK • popup dimensions, no new tabs, no expand controls, no location changes.')
  const site = await ctx.newPage()
  await site.goto('https://example.test/login')
  const inject = (fn, args) => site.evaluate('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')')
  assert(!(await inject(fillForm, ['https://other.test', 'name', 'secret'])))
  assert(await inject(fillForm, ['https://example.test', 'name', 'secret']))
  assert.equal(await site.locator('[type=password]').inputValue(), 'secret')
  assert(await inject(fillCodeField, ['https://example.test', '123456']))
  assert.equal(await site.locator('[autocomplete=one-time-code]').inputValue(), '123456')
  await site.locator('form').evaluate((form) => (form.action = 'https://other.test'))
  assert(!(await inject(fillForm, ['https://example.test', 'name', 'secret'])))
  assert(!(await inject(fillCodeField, ['https://example.test', '123456'])))
  console.log('OK • isolated sample form, code field, wrong origin and cross-origin form actions.')
  assert.deepEqual(issues, [])
  console.log('OK • no uncaught browser errors. Chrome APIs:', mock ? 'simulated' : 'native')
} catch (e) {
  console.error(issues)
  await screenshot('failure')
  throw e
} finally {
  await ctx.close()
  server?.close()
}
