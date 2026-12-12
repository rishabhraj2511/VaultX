# Verification for the local VaultX 2.0 build

This revision is based on the GitHub source snapshot at `a52d97bf008f8a80a00efa039ea53508a1b4268a`. All test data was synthetic. No real passwords, Gmail inbox or original server records were accessed.

| Check | Result |
| --- | --- |
| TypeScript and Vite production build | Passed |
| ESLint | Passed |
| Node automated suite | 13 passed, 0 failed |
| Original v1 format to v2 conversion | Passed with synthetic Fernet data. The v2 reader opened the converted file. Wrong keys and multiple owners were rejected. |
| Chromium UI workflow | Passed using a headless Chromium shell and simulated Chrome extension APIs. The screens ran from the production build. |
| Local-only workflow | No outbound requests observed during initial setup, vault management, editing, search, backup, lock and Authenticator checks. |
| Simulated Gmail | Sign-in callback, recovery email, key confirmation, reset with TOTP, fresh restore using recovery key, and recent inbox detection passed with test responses. No real email was sent. |
| Form handling | Sample login and one-time-code fields filled in a controlled HTTPS page. Wrong origins and cross-origin form actions were rejected. Actual activeTab permission dispatch remains unverified. |
| Full native unpacked extension | Pending. The available full Chromium build could not create its required process socket in this test environment. |
| Real Google sign-in, email delivery and a real third-party site | Pending Google Cloud configuration and an authorized live account. |
| Independent security review | Pending. Automated tests do not certify a password manager for production use. |

## Before using real data

- Load the unpacked ZIP in a clean test profile. Create a sample login, restart Chrome, unlock and confirm the login is intact. Verify the popup, expanded view, idle timeout and manual lock.
- Use a disposable test account to check the extension button on the correct HTTPS site. Verify the form remains untouched when the origin changes or filling is disabled.
- Confirm PIN prompts, Authenticator enrollment and wrong-code rejection. Keep the Authenticator setup key separately.
- Follow the Google setup guide for the live Gmail and recovery checks. Verify a backup in a second clean profile before removing an installation or moving devices.
