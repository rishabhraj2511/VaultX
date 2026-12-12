# VaultX 2.0

A local Chrome password manager. VaultX uses an encrypted vault in the current Chrome profile. It runs without FastAPI, PostgreSQL, Render, an account server or a subscription. A master password unlocks the vault. Google is optional for Gmail assistance and emailing a recovery key.

## Install the ready-to-load build

1. Extract the extension ZIP into a permanent folder.
2. Open `chrome://extensions` in Chrome 116 or later and enable **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Pin VaultX. Create a long, unique master password, or choose **Restore encrypted backup**.
5. Add a test login. Close the popup, reopen it, unlock, and confirm the login is there. The expand button opens a separate full tab with its own unlock screen.
6. Open **Settings → Export encrypted backup** and keep a separate copy. Create a new backup after important changes.

**Protect your data.** Removing the extension or losing the Chrome profile can erase the only local copy. Chrome sync does not sync this vault. When updating an unpacked installation, back up first, replace the extension files in the same directory, then click **Reload**. Keep the manifest key stable. Use a separate Chrome profile for a separate owner.

## Everyday use

| Task | Where to go |
| --- | --- |
| Save, edit or delete a login | **Vault → New login** or open an existing login. Add its exact website to use click-to-fill. |
| Organize | Use **Settings → Manage vaults**. Move logins using **Edit login**. Only empty vaults can be deleted. |
| Find a login | Search by site, title or username. Filter by vault or favorite. Use **Ctrl+K** or **Cmd+K** to focus search. |
| Fill a login | Open the extension from the intended HTTPS tab and click **Fill**. Verify the site first. The saved scheme, host and port must match. Cross-origin form actions, hidden fields, multiple password fields and frames are unsupported. VaultX sends no submit command. |
| Generate a password | Open **Generator**, select 12–64 characters and choose the character groups. You can also generate in the editor. |
| Review | **Security** checks strength and exact reuse locally. It does not contact breach databases. Update the actual website password before editing its saved copy. |
| Lock | Use the lock icon, close the view, or let the idle timer expire. Explicit locking also locks other open VaultX views. The default idle limit is five minutes. |
| Add a PIN | **Settings → Password PIN** adds a six-digit prompt for sensitive actions. Three failed attempts lock the vault. |
| Transfer | Export an encrypted backup, then restore it in a fresh profile. **Settings → Import encrypted backup** merges into an existing vault. Existing settings stay in place. Exact duplicate logins are skipped. Distinct passwords for the same account are preserved. |

No local password manager can prevent a malicious site from reading values you choose to fill there. Verify the site and code sender. Copied data may remain in your system clipboard or its history. Passwords and notes revealed in details are hidden after 20 seconds or on loss of focus.

## Authenticator and recovery

- **Settings → Two-factor authentication** shows a QR code and setup key for Google Authenticator and compatible TOTP apps. Save a private copy of the setup key separately before confirming. The check works offline and uses your device clock. Set the correct time on both devices.
- This local verification step runs after decryption. A person who knows the master password or recovery key and has a copied vault file could bypass the interface. It does not provide independent server enforcement. Keep exported files private. The PIN is also a local interface control.
- **Settings → Email recovery** requests Google permission to send a private, randomly generated recovery key to your own verified Gmail address. Enter the emailed key to activate it. Protect that mailbox separately. Anyone with the recovery key and a vault file can decrypt that copy.
- **Forgot master password?** appears after setup. Use the key already in Gmail, choose a new master password, and enter your authenticator code if enabled. A fresh reset link cannot be issued after lockout. Reset removes the PIN and invalidates the recovery key for the updated vault. Set them up again.
- Changing the master password also rotates the data key. Previous backups still require their original password or their original recovery key. In a fresh profile use **Restore encrypted backup → Use emailed recovery key instead** if applicable.
- If you lose both the master password and the previously enabled recovery key, VaultX cannot recover your encrypted data. Email recovery does not replace a backup and cannot turn off your authenticator.

## Optional Google features

See [Google setup](GOOGLE_SETUP.md) before testing. Google sign-in and Gmail require internet access, user consent and a configured Google Cloud OAuth client. No VaultX web app or API needs to be hosted.

**Gmail OTP assistant** checks the connected inbox while the unlocked login list is visible. It looks at the newest matching inbox message from the last three minutes, across services. It recognizes common English OTP phrases and 4–8 digit codes in the subject or preview. It can miss codes in images, truncated messages, unusual layouts or other languages. Confirm the sender and destination before choosing **Copy code** or **Fill on …**. Some sites submit a form themselves when the last digit is entered.

## Moving from v1

The previous server stored vault records and encrypted passwords. The v1 extension stored login tokens, which cannot recreate those records. There is no automatic transfer. New local setup does not modify the old service or its database.

If you have your own v1 encrypted records and the original server encryption key, the optional [offline conversion guide](tools/README.md) explains how to create an encrypted v2 backup. If you have no records, restore a separate backup or add logins manually. Old account passwords, tokens, PINs, Google permissions and TOTP settings do not migrate. Reconfigure protection after import.

## Security design

- The local storage entry `vaultx.v2` contains a versioned envelope with random salt, nonces, wrapped keys and ciphertext. All login fields, vault names, preferences, PIN verifier and TOTP seed are encrypted. The main password is never saved by VaultX.
- Web Crypto derives an AES-256 wrapping key using PBKDF2-HMAC-SHA-256 with 600,000 iterations and a random 16-byte salt. A random 256-bit data key encrypts the payload with AES-GCM and a new 96-bit nonce on every write. Authenticated metadata binds the wrapping configuration. The optional recovery path wraps the data key using a separate 192-bit random email key.
- The active data key is a non-extractable CryptoKey held in the open view. JavaScript cannot guarantee full memory erasure. Use a trusted browser and device. Compromised devices, malicious extensions, clipboard managers and rollback to an older valid encrypted file are outside this protection.
- Cross-window writes use a Web Lock and compare the last saved envelope. Stale views lock instead of silently overwriting newer data. Invalid vaults and quota failures are reported. Backups are limited to 9 MiB.
- There is no always-running content script, background worker or analytics. The extension uses storage, identity, activeTab and scripting. Google API host access is limited to the Gmail and user profile endpoints' hosts. An optional short-lived inbox token is cached in Chrome session memory. The extension does not save Google refresh tokens or client secrets.
- This project has automated tests. It has not had an independent security audit. Evaluate it with sample logins first.

## Development

Use Node.js 24 and npm. The historical directory spelling `Extention` is preserved.

```sh
cd Extention
npm ci
npm run lint
npm test
npm run build
```

Load `Extention/dist` as the unpacked extension. The Chrome APIs are needed at runtime. Opening the HTML file directly or starting a Vite server does not supply those APIs.

For the browser suite, install Playwright Chromium and run the following commands from `Extention`.

```sh
npx playwright install chromium
npm run test:browser
```

A compatible local Chromium executable can be selected via `CHROMIUM_PATH`. The default suite expects a real extension-capable Chromium. For a headless shell without extension support, set `MOCK_CHROME=1` and `CHROMIUM_PATH`. This fixture uses loopback, simulated Chrome storage and identity, and synthetic Google responses. It never contacts a real mailbox. See [verification](VERIFICATION.md) for scope and manual checks.

## References

- [Chrome extension storage](https://developer.chrome.com/docs/extensions/reference/api/storage)
- [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)
- [Web Crypto AES-GCM parameters](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams)
- [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238)
