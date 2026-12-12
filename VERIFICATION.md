# Verification for VaultX 2.1.0

[GitHub Actions](https://github.com/rishabhraj2511/VaultX/actions/runs/49010415815) verified and published the [Chrome ZIP](https://github.com/rishabhraj2511/VaultX/releases/tag/v2.1.0) for [source commit f004ee4](https://github.com/rishabhraj2511/VaultX/commit/f004ee428413479f52d4ed956e69be9cedcab24d). Its SHA-256 digest is `fa0a8c1419c5d809cdcca067e7bd101209fe07b2990681f7c2ce2a2c196735d8`. This report includes the native test run completed after the local report inside the ZIP was written.

All test data was synthetic. No real passwords, Gmail inbox or original server records were accessed.

| Check | Result |
| --- | --- |
| TypeScript and Vite production build | Passed |
| ESLint | Passed |
| Node automated suite | 18 passed, 0 failed |
| Email registration and login | Separate registration and login, password confirmation, wrong email or password, duplicate registration, independent accounts, password rotation and logout passed in the browser fixture. |
| Upgrade from v2.0 | A sample generated with the previous version opened in v2.1. Linking preserved logins, PIN, authenticator, Gmail preferences and the existing recovery key. Entering a wrong password left the original vault intact. |
| Extension identity | The manifest key still produces the v2.0 extension ID and redirect URI. The OAuth request uses the existing public client ID. An incorrect callback state was rejected. |
| Original v1 format to v2 conversion | Passed with synthetic Fernet data. The v2 reader opened the converted file. Wrong keys and multiple owners were rejected. |
| Chromium UI workflow | Passed using a headless Chromium shell and simulated Chrome extension APIs. The screens ran from the production build. |
| Local-only workflow | No outbound requests observed during registration, login, password change, vault management, editing, search, backup, lock and Authenticator checks. |
| Simulated Gmail | Sign-in callback, recovery email, key confirmation, reset with TOTP, fresh restore using recovery key, and recent inbox detection passed with test responses. No real email was sent. |
| Form handling | Sample login and one-time-code fields filled in a controlled HTTPS page. Wrong origins and cross-origin form actions were rejected. Actual activeTab permission dispatch remains unverified. |
| Full native unpacked extension | Passed in GitHub Actions. Playwright loaded the extracted ZIP in Chromium on Linux with native extension APIs. The test covered local registration, sign-in, password change, vault operations, PIN, backups, logout, inactivity timeout and TOTP. |
| Real Google sign-in, email delivery and a real third-party site | Pending Google Cloud configuration and an authorized live account. |
| Independent security review | Pending. Automated tests do not certify a password manager for production use. |

## Before using real data

- Extract the Chrome ZIP and load its root folder in a clean test profile. Register a test email, log in, create a sample credential, restart Chrome, unlock and confirm the login is intact. Verify the popup, expanded view, idle timeout and manual lock.
- Use a disposable test account to check the extension button on the correct HTTPS site. Verify the form remains untouched when the origin changes or filling is disabled.
- Confirm PIN prompts, Authenticator enrollment and wrong-code rejection. Keep the Authenticator setup key separately.
- Follow the Google setup guide for the live Gmail and recovery checks. Verify a backup in a second clean profile before removing an installation or moving devices.
