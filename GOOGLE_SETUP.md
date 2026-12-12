# Google setup for VaultX 2.1

Local email registration, login, password changes, PIN, backups, generation, health checks and TOTP work without a Google account. These steps apply only to Gmail OTP assistance and emailing a recovery key. The developer configures the project once. Each user signs in and grants the requested access separately.

## Connect your Google account

The public OAuth client ID from Password-Manager is already in this build. You do not need to enter an API key or a client secret. Your local login email and your connected Gmail account can differ.

Open **Settings → Gmail OTP assistant**. If prompted, open a full tab and log in again. Enter your current VaultX password, choose **Connect Google account** and approve the requested access on Google’s own page. To enable recovery, use **Settings → Email recovery** separately and confirm the recovery key that arrives in your inbox. This is your private reset key. Never share it.

## One-time project setup for the owner

VaultX 2.1 uses the same extension ID and redirect URI as 2.0. If the client already accepts this URI and Gmail works, no new configuration is needed. The original hosted Password-Manager used a different redirect.


1. Open the [Google Cloud clients page](https://console.cloud.google.com/auth/clients) in the project that owns the VaultX web client. The public client ID is `39063674742-fchrcdvkro4de4iqburbe3viuracq9qb.apps.googleusercontent.com`.
2. Enable the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) for the project.
3. In **Google Auth Platform → Clients**, open the **Web application** OAuth client. Under **Authorized redirect URIs**, add the exact line below. Keep any older redirect needed by v1.

   ```text
   https://fcpmlemkhonoeeohifpdhfddildokohd.chromiumapp.org/oauth2
   ```

4. In **Data Access**, review the email address, Gmail read-only and Gmail send scopes listed below. Configure the consent screen. In **Audience**, add your own Gmail or college account as a test user when the app is in testing. A school administrator may need to allow the app. Public release may require Google's review of restricted or sensitive scopes.
5. Load the extension and check that its ID in `chrome://extensions` is `fcpmlemkhonoeeohifpdhfddildokohd`. After a connection error the runtime URI is shown under **Google connection help**. If the ID changes, register the actual URI. The registered URI must match exactly, including the path.
6. If you do not own the old OAuth client, create your own web client. Replace only the public client ID in `Extention/src/Services/google.ts` and rebuild. Never put a Google client secret, private key, mail password or refresh token in this extension.

## Verify permissions

Use the expand button in the extension to open the full tab. This keeps VaultX open when the Google consent window appears.

| Setting | Google access | What to verify |
| --- | --- | --- |
| Gmail OTP assistant | `userinfo.email` and `gmail.readonly` | Select your own account, approve access and open **Overview** or **Credentials**. Request an OTP for a login you control. Check the sender. The assistant checks initially, then every 20 seconds while visible. You can refresh manually. |
| Email recovery | `userinfo.email` and `gmail.send` | Choose the account that should receive the key. Open the email titled “VaultX - Private recovery key” and enter that key in VaultX to confirm receipt. Store it privately. |

Google's read permission covers the mailbox, even though VaultX only requests the latest matching preview and headers. The assistant excludes messages from yourself and VaultX recovery mail. There is no silent OTP submission. Disconnect in Settings to remove the local connection, and revoke consent in [Google Account connections](https://myaccount.google.com/connections) if needed. Removing a Google connection does not delete recovery emails.

For a reset drill, create a disposable vault with a sample login and export it. Use **Forgot password?** with the local login email, the key, a new password and your authenticator if enabled. Check that your sample login survives. Set up email recovery again and save an updated backup. Do not test a reset on the only copy of real data.

## Troubleshooting

- **redirect_uri_mismatch** usually means the exact URI is missing on the client used by this build.
- **Access blocked** can mean the account is outside the test audience, an organization restricts the scopes or app verification is incomplete.
- **Reconnect Gmail** means the temporary session could not be renewed. Sign in again from the full tab. A disconnected or unavailable Google account does not block the local password vault.
- **No recent code** can mean the code is older than three minutes, the message is outside the inbox or its preview lacks a recognized phrase. Check Gmail directly. The extension does not search the whole mailbox for historical codes.

See [Google OAuth for browser applications](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow), [Chrome identity](https://developer.chrome.com/docs/extensions/reference/api/identity) and [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes).
