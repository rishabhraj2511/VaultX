import { validateData, type Data } from './model.ts'

const encoder = new TextEncoder()
const KDF = { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000 } as const
const header = encoder.encode('VaultX/v2/PBKDF2-SHA256/600000/AES-256-GCM')
export const maxBackupBytes = 9 * 1024 * 1024

interface Wrap {
  iv: string
  ciphertext: string
}
export interface Envelope {
  wrapped: Wrap
  recovery: Wrap | null
  format: 'VaultX'
  version: 2
  salt: string
  iv: string
  ciphertext: string
}
export interface Session {
  key: CryptoKey
  envelope: Envelope
  data: Data
}

function encode(bytes: Uint8Array) {
  let binary = ''
  for (let pos = 0; pos < bytes.length; pos += 8192)
    binary += String.fromCharCode(...bytes.subarray(pos, pos + 8192))
  return btoa(binary)
}
function decode(text: string) {
  const binary = atob(text)
  const result = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) result[i] = binary.charCodeAt(i)
  if (encode(result) !== text) throw new Error('Invalid encoding.')
  return result
}

function checkWrap(w: Wrap): Wrap {
  if (
    typeof w.iv !== 'string' ||
    w.iv.length !== 16 ||
    decode(w.iv).length !== 12 ||
    typeof w.ciphertext !== 'string' ||
    w.ciphertext.length !== 64 ||
    decode(w.ciphertext).length !== 48
  )
    throw new Error('Invalid key wrapper.')
  return { iv: w.iv, ciphertext: w.ciphertext }
}

export function checkEnvelope(input: unknown): Envelope {
  const e = input as Envelope
  try {
    if (
      e.format === 'VaultX' &&
      e.version === 2 &&
      typeof e.iv === 'string' &&
      e.iv.length === 16 &&
      typeof e.salt === 'string' &&
      e.salt.length === 24 &&
      typeof e.ciphertext === 'string' &&
      e.ciphertext.length >= 24 &&
      e.ciphertext.length < maxBackupBytes &&
      decode(e.iv).length === 12 &&
      decode(e.salt).length === 16
    )
      return {
        format: 'VaultX',
        version: 2,
        wrapped: checkWrap(e.wrapped),
        recovery: e.recovery === null ? null : checkWrap(e.recovery),
        salt: e.salt,
        iv: e.iv,
        ciphertext: e.ciphertext,
      }
  } catch {
    /* malformed file */
  }
  throw new Error('Invalid or unsupported VaultX file. Your saved data is unchanged.')
}

async function importSecret(secret: string, usage: KeyUsage) {
  const bytes = encoder.encode(secret)
  try {
    return await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, [usage])
  } finally {
    bytes.fill(0)
  }
}
async function deriveKey(secret: string, salt: string) {
  return crypto.subtle.deriveKey(
    { ...KDF, salt: decode(salt) },
    await importSecret(secret, 'deriveKey'),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function makePin(pin: string, salt = encode(crypto.getRandomValues(new Uint8Array(16)))) {
  if (!/^\d{6}$/.test(pin)) throw new Error('Use a six-digit PIN.')
  const hash = await crypto.subtle.deriveBits(
    { ...KDF, salt: decode(salt) },
    await importSecret(pin, 'deriveBits'),
    256,
  )
  return { salt, hash: encode(new Uint8Array(hash)) }
}

type Access = Pick<Envelope, 'salt' | 'wrapped' | 'recovery'>
function aad({ salt, wrapped, recovery }: Access) {
  return encoder.encode(JSON.stringify(['VaultX/data/2', salt, wrapped, recovery]))
}

async function wrap(key: CryptoKey, raw: Uint8Array<ArrayBuffer>): Promise<Wrap> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: header },
    key,
    raw,
  )
  return { iv: encode(iv), ciphertext: encode(new Uint8Array(encrypted)) }
}
async function unwrap(key: CryptoKey, w: Wrap) {
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: decode(w.iv), additionalData: header },
        key,
        decode(w.ciphertext),
      ),
    )
  } catch {
    throw new Error('Incorrect password, recovery key or damaged vault.')
  }
}
async function dataKey(raw: Uint8Array<ArrayBuffer>) {
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
export async function encrypt(key: CryptoKey, access: Access, data: Data): Promise<Session> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const bytes = encoder.encode(JSON.stringify(validateData(data)))
  try {
    if ((bytes.length * 4) / 3 + 1024 > maxBackupBytes)
      throw new Error('Vault is too large to save. Export a backup and reduce the size of your notes.')
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad(access) },
      key,
      bytes,
    )
    const { salt, wrapped, recovery } = access
    return {
      key,
      data,
      envelope: {
        format: 'VaultX',
        version: 2,
        salt,
        wrapped,
        recovery,
        iv: encode(iv),
        ciphertext: encode(new Uint8Array(encrypted)),
      },
    }
  } finally {
    bytes.fill(0)
  }
}

export async function create(secret: string, data: Data) {
  if (secret.trim().length < 12 || secret.length > 1024)
    throw new Error('Use at least 12 characters for your master password.')
  const salt = encode(crypto.getRandomValues(new Uint8Array(16)))
  const raw = crypto.getRandomValues(new Uint8Array(32))
  try {
    const wrapped = await wrap(await deriveKey(secret, salt), raw)
    return await encrypt(
      await dataKey(raw),
      { salt, wrapped, recovery: null },
      { ...data, recoveryEmail: null },
    )
  } finally {
    raw.fill(0)
  }
}

export function recoveryCode() {
  return encode(crypto.getRandomValues(new Uint8Array(24)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
}
export async function enableRecovery(session: Session, secret: string, code: string, email: string) {
  const { key, envelope, data } = session
  const raw = await unwrap(await deriveKey(secret, envelope.salt), envelope.wrapped)
  try {
    const recovery = await wrap(await deriveKey('recovery:' + code, envelope.salt), raw)
    return await encrypt(key, { ...envelope, recovery }, { ...data, recoveryEmail: email })
  } finally {
    raw.fill(0)
  }
}

export async function unlock(secret: string, input: unknown, recover = false): Promise<Session> {
  const envelope = checkEnvelope(input)
  const w = recover ? envelope.recovery : envelope.wrapped
  if (!w) throw new Error('Email recovery was not enabled for this vault.')
  const raw = await unwrap(
    await deriveKey(recover ? 'recovery:' + secret.trim() : secret, envelope.salt),
    w,
  )
  const key = await dataKey(raw)
  raw.fill(0)
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: decode(envelope.iv), additionalData: aad(envelope) },
        key,
        decode(envelope.ciphertext),
      ),
    )
  } catch {
    throw new Error('Damaged vault. Check your backup.')
  }
  try {
    const data = validateData(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
    return { key, envelope, data }
  } finally {
    bytes.fill(0)
  }
}

export async function openBackup(file: File, password: string, recover = false) {
  if (!file.size || file.size > maxBackupBytes) throw new Error('Choose a VaultX backup under 9 MB.')
  let input: unknown
  try {
    input = JSON.parse(await file.text())
  } catch {
    throw new Error('This file is not a valid VaultX backup.')
  }
  return unlock(password, input, recover)
}
