# VaultX Chrome extension

See the [installation and upgrade guide](../README.md) for the prebuilt ZIP, local email accounts, encrypted backups and password changes. The [Google setup guide](../GOOGLE_SETUP.md) covers optional Gmail permissions.

## Build from this directory

Use Node.js 24 and npm.

```sh
npm ci
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Open `chrome://extensions`, enable Developer mode, select **Load unpacked** and choose `dist`. When updating an existing installation, keep the installed folder and extension ID stable. Back up each local account first.

The [verification report](../VERIFICATION.md) distinguishes the browser fixture from a real Chrome installation and Google sign-in.
