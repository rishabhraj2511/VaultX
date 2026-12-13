# VaultX 2.2

VaultX is a local Chrome password manager with the original dark purple interface. Register with an email and a unique VaultX password, then log in to open your encrypted vault. Your Chrome profile stores the data. No hosted backend, database or subscription is needed. Google is optional for Gmail codes and email recovery.

**[VaultX releases](https://github.com/rishabhraj2511/VaultX/releases)** · [Update instructions](#update-vaultx-20-or-21) · [Google setup and error 403](GOOGLE_SETUP.md)

All VaultX screens stay in the toolbar popup. Google may display its own account and permission window. If Chrome closes the popup during consent, reopen VaultX and sign in to the same account to resume setup.

## Install the Chrome ZIP

1. Extract **VaultX-v2.2.0.zip** into a permanent folder. Use the Chrome build for installation. The source archive requires a build first.
2. Open `chrome://extensions` in Chrome 116 or later and enable **Developer mode**.
3. Click **Load unpacked**. Select the extracted **VaultX-v2.2.0** folder containing `manifest.json`. On Windows, you can highlight it in its parent folder and click **Select Folder**. If you already see `assets` and `icons`, click **Select Folder** there. Windows may hide files in this picker.
4. Pin VaultX. Choose **Register** and enter your email, a unique password of at least 12 characters and its confirmation. After registration, click **Login** with the same email and password.
5. Choose **Overview → Add credential** to add a sample login. Reopen the popup and check it in **Credentials**.
6. Save a separate copy from **Settings → Export encrypted backup** for each local account. Update backups after important changes.

## Update VaultX 2.0 or 2.1

1. Export an encrypted backup for each account. Keep the backup separately from the extension files. Leave VaultX installed and close any old VaultX tabs.
2. Extract the v2.2 Chrome ZIP and copy its contents into the same folder as the old `manifest.json`, replacing the old files. Check that the new manifest is directly inside the installed folder.
3. Go to `chrome://extensions` and click **Reload** on VaultX. The extension ID remains `fcpmlemkhonoeeohifpdhfddildokohd`.
4. For v2.1, sign in with your existing local email and password. For v2.0, in **Add your login email**, enter your chosen local email and existing v2.0 master password. Click **Link email**. Complete the authenticator check if enabled. Log in with this email and the same password.
5. Confirm the existing logins are present and export a new backup. Once linked, use v2.1 or newer for this account. v2.0 cannot read the new account directory.

**Keep the installed extension and its Chrome profile.** Removing either may erase your only local copy. If you expected an existing vault and see **Register**, check the profile and extension ID before proceeding. A separate encrypted backup can be opened via **Restore encrypted backup**.

## Local accounts

- The email identifies a local account. Registration happens offline and sends no verification email. Use a unique VaultX password separate from your email password. Google sign-in is a separate permission for optional features.
- Use **Log out → Create a new account** for another vault owner in the same profile. Email matching ignores case. Each account has separate vaults, settings, encryption keys and backups. For shared devices, use separate operating system accounts and browser profiles.
- Use **Settings → Change login password**. Enter the current VaultX password and confirm a new password twice. After changing it, set up email recovery again and export a fresh backup.
- Chrome sync does not transfer VaultX accounts. To move an account, use **Restore encrypted backup** with the original email and backup password. For a v2.0 backup, choose an email when restoring. Reconnect the Gmail assistant if needed. Restore will refuse to overwrite an existing account. Use **Settings → Import encrypted backup** to merge logins into an open account.

## Everyday use

| Task | Where to go |
| --- | --- |
| Save, edit or delete a login | **Credentials → Add login** or open an existing login. Add its exact website to use click-to-fill. |
| Organize | Use **Vaults** or **Settings → Manage vaults**. Move logins using **Edit login**. Only empty vaults can be deleted. |
| Find a login | Search by site, title or username. Filter by vault or favorite. Use **Ctrl+K** or **Cmd+K** to focus search. |
| Fill a login | Open the extension from the intended HTTPS tab and click **Fill**. Verify the site first. The saved scheme, host and port must match. Cross-origin form actions, hidden fields, multiple password fields and frames are unsupported. VaultX sends no submit command. |
| Generate a password | Open **Overview → Password generator**, select 12–64 characters and choose the character groups. You can also generate in the editor. |
| Review | **Security** checks strength and exact reuse locally. It does not contact breach databases. Update the actual website password before editing its saved copy. |
| Lock | Use **Log out**, close the view, or let the idle timer expire. Explicit locking also locks other open VaultX views. The default idle limit is five minutes. |
| Add a PIN | **Settings → Password PIN** adds a six-digit prompt for sensitive actions. Three failed attempts lock the vault. |
| Transfer | Export an encrypted backup, then restore it in a fresh profile. **Settings → Import encrypted backup** merges into an existing vault. Existing settings stay in place. Exact duplicate logins are skipped. Distinct passwords for the same account are preserved. |

No local password manager can prevent a malicious site from reading values you choose to fill there. Verify the site and code sender. Copied data may remain in your system clipboard or its history. Passwords and notes revealed in details are hidden after 20 seconds or on loss of focus.

## Authenticator and recovery

- **Settings → Two-factor authentication** shows a QR code and setup key for Google Authenticator and compatible TOTP apps. Save a private copy of the setup key separately before confirming. The check works offline and uses your device clock. Set the correct time on both devices.
- This local verification step runs after decryption. A person who knows the login password or recovery key and has a copied vault file could bypass the interface. It does not provide independent server enforcement. Keep exported files private. The PIN is also a local interface control.
- **Settings → Email recovery** requests Google permission to send a private, randomly generated recovery key to your own verified Gmail address. Reopen the extension, sign in to the same vault and enter the emailed key and your current VaultX password to activate it within 15 minutes. Protect that mailbox separately. Anyone with the recovery key and a vault file can decrypt that copy.
- **Forgot password?** appears after setup. Use your local login email and the key already in Gmail, choose a new login password, and enter your authenticator code if enabled. A fresh reset link cannot be issued after lockout. Reset removes the PIN and invalidates the recovery key for the updated vault. Set them up again.
- Changing the login password also rotates the data key. Previous backups still require their original password or their original recovery key. In a fresh profile use **Restore encrypted backup → Use emailed recovery key instead** if applicable.
- If you lose both the login password and the previously enabled recovery key, VaultX cannot recover your encrypted data. Email recovery does not replace a backup and cannot turn off your authenticator.

## Optional Google features

The Google web client ID from Password-Manager is built in. Confirm your VaultX password, choose a Google account, then select **Finish connection** in the popup. If Google shows **403 access_denied** during testing, the project owner must add the exact Google email under **Audience → Test users**. The project owner can check the redirect URI and permissions in [Google setup](GOOGLE_SETUP.md). Google sign-in and Gmail require internet access, user consent and a configured Google Cloud OAuth client. No VaultX web app or API needs to be hosted.

**Gmail OTP assistant** checks the connected inbox while **Overview** or the **Credentials** list is visible. It looks at the newest matching inbox message from the last three minutes, across services. It recognizes common English OTP phrases and 4–8 digit codes in the subject or preview. It can miss codes in images, truncated messages, unusual layouts or other languages. Confirm the sender and destination before choosing **Copy code** or **Fill on …**. Some sites submit a form themselves when the last digit is entered.

## Moving from v1

The previous server stored vault records and encrypted passwords. The v1 extension stored login tokens, which cannot recreate those records. There is no automatic transfer. New local setup does not modify the old service or its database.

If you have your own v1 encrypted records and the original server encryption key, the optional [offline conversion guide](tools/README.md) explains how to create an encrypted v2 backup. If you have no records, restore a separate backup or add logins manually. Old account passwords, tokens, PINs, Google permissions and TOTP settings do not migrate. Reconfigure protection after import.

## Security design

- The local storage entry `vaultx.v2` contains a directory of independently encrypted accounts. A salted SHA-256 hash of the normalized email locates an account. A person with a storage copy can test email guesses against the index. The email inside each encrypted account is checked after decryption. All login fields, vault names, preferences, PIN verifier and TOTP seed are encrypted. The login password is never saved by VaultX.
- Web Crypto derives an AES-256 wrapping key using PBKDF2-HMAC-SHA-256 with 600,000 iterations and a random 16-byte salt. A random 256-bit data key encrypts the payload with AES-GCM and a new 96-bit nonce on every write. Authenticated metadata binds the wrapping configuration. The optional recovery path wraps the data key using a separate 192-bit random email key.
- The active data key is a non-extractable CryptoKey held in the open view. JavaScript cannot guarantee full memory erasure. Use a trusted browser and device. Compromised devices, malicious extensions, clipboard managers and rollback to an older valid encrypted file are outside this protection.
- Cross-window writes use a Web Lock and compare the last saved envelope. Stale views lock instead of silently overwriting newer data. Invalid vaults and quota failures are reported. Backups are limited to 9 MiB.
- An on-demand service worker handles Google consent and the recovery email requested by the user. It does not monitor the inbox, receive a VaultX password or store a plaintext recovery key. There are no site-wide scripts or analytics. The extension uses storage, identity, activeTab and scripting. Google API host access is limited to the Gmail and user profile endpoints' hosts. An optional short-lived inbox token is cached in Chrome session memory. The extension does not save Google refresh tokens or client secrets.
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
