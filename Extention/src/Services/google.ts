// Public Google web client from v1. Register the new extension redirect in
// Google Cloud. A client secret or refresh token must never enter a build.
export const googleClient = '39063674742-fchrcdvkro4de4iqburbe3viuracq9qb.apps.googleusercontent.com'
const userScope = 'https://www.googleapis.com/auth/userinfo.email'
const gmail = 'https://gmail.googleapis.com/gmail/v1/users/me/'
const cacheFor = (account: string) => 'vaultx.gmail.' + account
export type Grant = { email: string; token: string; expires: number }
export function redirectURL() {
  return chrome.identity.getRedirectURL('oauth2')
}

async function googleFetch(url: string, token: string, body?: string) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body,
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok)
    throw new Error(
      response.status === 401
        ? 'Reconnect your Google account.'
        : 'Gmail request failed. Check account permissions and the Gmail API setup.',
    )
  return response.json()
}
async function authorize(scope: 'readonly' | 'send', hint?: string, interactive = true): Promise<Grant> {
  const redirect = redirectURL()
  const state = crypto.randomUUID()
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: googleClient,
    redirect_uri: redirect,
    scope: userScope + ' https://www.googleapis.com/auth/gmail.' + scope,
    response_type: 'token',
    state,
    prompt: interactive ? 'select_account' : 'none',
    ...(hint ? { login_hint: hint } : {}),
  }).toString()
  let callback: string | undefined
  try {
    callback = await chrome.identity.launchWebAuthFlow({ url: url.href, interactive })
  } catch {
    throw new Error(
      'Google sign-in closed or was blocked. If Google showed 403, check Test users below.',
    )
  }
  if (!callback) throw new Error('Google sign-in was cancelled.')
  const result = new URL(callback)
  const params = new URLSearchParams(result.hash.slice(1))
  const token = params.get('access_token')
  if (
    result.origin + result.pathname !== redirect ||
    params.get('state') !== state ||
    (!token && !params.has('error'))
  )
    throw new Error('Google authorization failed. Check the selected account and permissions.')
  if (params.get('error') === 'access_denied')
    throw new Error(
      'Google denied access. If you saw 403, ask the project owner to add your Google account as a test user.',
    )
  if (!token || params.has('error')) throw new Error('Google authorization failed. Check permissions.')
  const user = await googleFetch('https://www.googleapis.com/oauth2/v2/userinfo', token)
  if (
    user.verified_email !== true ||
    typeof user.email !== 'string' ||
    !/^[^\s@<>]+@[^\s@<>]+$/.test(user.email) ||
    (hint && hint.toLowerCase() !== user.email.toLowerCase())
  )
    throw new Error('Select the same verified Google account.')
  return {
    email: user.email,
    token,
    expires: Date.now() + Math.max(0, Math.min(Number(params.get('expires_in')) || 0, 3600) - 90) * 1000,
  }
}

export async function connectGmail() {
  return authorize('readonly')
}
export async function rememberGmail(account: string, grant: Grant) {
  await chrome.storage.session.set({ [cacheFor(account)]: grant })
}
export async function forgetGmail(account: string) {
  const cacheKey = cacheFor(account)
  await chrome.storage.session.remove(cacheKey)
}

export async function sendRecovery(code: string, isActive: () => Promise<boolean>) {
  const { email, token } = await authorize('send')
  if (!(await isActive())) throw new Error('Recovery setup expired or was cancelled.')
  const mail = [
    'To: ' + email,
    'Subject: VaultX - Private recovery key',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    'Keep this email private. This key allows a password reset with your local vault file.',
    '',
    code,
    '',
    'Enter it only in the VaultX extension. Never send it to support.',
    'Changing or resetting the VaultX password invalidates this key for the updated vault.',
  ].join('\r\n')
  const bytes = new TextEncoder().encode(mail)
  const raw = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
  await googleFetch(gmail + 'messages/send', token, JSON.stringify({ raw }))
  return email
}

export interface MailCode {
  from: string
  code: string
  expires: number
}
export function detectCode(
  message: {
    internalDate: string
    snippet: string
    payload?: { headers?: { name: string; value: string }[] }
  },
  now = Date.now(),
): MailCode | null {
  const ts = Number(message.internalDate)
  if (!Number.isFinite(ts) || ts > now + 5000 || now - ts >= 180000) return null
  const header = (name: string) =>
    message.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value || ''
  const from = header('from')
    .match(/[^\s<>"@]+@[^\s<>"@]+/g)
    ?.at(-1)
  if (!from) return null
  const text = header('subject') + ' ' + (message.snippet ?? '')
  if (/VaultX/i.test(text)) return null
  const label =
    '(?:\\botp\\b|one[ -]?time (?:password|code)|verification code|sign[ -]?in code|security code|login code)'
  const number = '\\b([0-9]{4,8})\\b'
  const match =
    text.match(new RegExp(label + '[^0-9]{0,32}' + number, 'i')) ??
    text.match(new RegExp(number + '[^0-9]{0,32}' + label, 'i'))
  return match ? { from, code: match[1], expires: ts + 180000 } : null
}

// One recent candidate from the user's connected inbox. No background
// monitoring, mailbox history, content script or persistent code storage.
export async function checkInbox(email: string, account: string): Promise<MailCode | null> {
  const cacheKey = cacheFor(account)
  let grant = (await chrome.storage.session.get(cacheKey))[cacheKey] as Grant | undefined
  if (!grant || grant.email !== email || grant.expires <= Date.now()) {
    grant = await authorize('readonly', email, false)
    await chrome.storage.session.set({ [cacheKey]: grant })
  }
  const q =
    'in:inbox -from:me -subject:VaultX after:' +
    Math.floor((Date.now() - 180000) / 1000) +
    ' {OTP "one-time password" "one-time code" "verification code" "security code" "sign-in code" "login code"}'
  const result = await googleFetch(
    gmail + 'messages?' + new URLSearchParams({ q, maxResults: '1', fields: 'messages(id)' }),
    grant.token,
  )
  const id = result.messages?.[0]?.id
  if (!id) return null
  const fields = 'internalDate,snippet,payload(headers)'
  const msg = await googleFetch(
    gmail + 'messages/' + encodeURIComponent(id) + '?format=full&fields=' + encodeURIComponent(fields),
    grant.token,
  )
  return detectCode(msg)
}
