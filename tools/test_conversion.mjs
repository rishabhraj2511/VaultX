// Integration test with synthetic data. Requires Python and cryptography.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { unlock } from '../Extention/src/Services/crypto.ts'
const result = execFileSync(
  process.env.PYTHON || 'python3',
  [
    '-B',
    '-c',
    `
from convert_v1 import convert, Fernet, InvalidToken
import sys
key=Fernet.generate_key()
data={"vaults":[{"id":1,"name":"Personal","user_id":123}],
      "credentials":[{"vault_id":1,"title":"College","website_url":"example.test",
        "encrypted_password":Fernet(key).encrypt(b"test-only value").decode()}]}
sys.stdout.buffer.write(convert(data,key,"Testing strong passphrase 1"))
try:
    convert(data,Fernet.generate_key(),"Testing strong passphrase 1")
    raise Exception("Invalid key accepted")
except InvalidToken:
    pass
data["vaults"].append({"id":2,"name":"Work","user_id":456})
try:
    convert(data,key,"Testing strong passphrase 1")
    raise Exception("Multiple owners accepted")
except ValueError:
    pass
`,
  ],
  { cwd: new URL('.', import.meta.url), encoding: 'utf8' },
)
assert(!result.includes('test-only value'))
const session = await unlock('Testing strong passphrase 1', JSON.parse(result))
assert.equal(session.data.items[0].password, 'test-only value')
assert.equal(session.data.items[0].website, 'https://example.test')
assert.equal(session.data.items[0].vaultId, session.data.vaults[0].id)
console.log('PASS • v1 synthetic conversion decrypts in v2. Wrong keys and mixed owners rejected.')
