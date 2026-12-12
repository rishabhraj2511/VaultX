# Optional offline v1 conversion

This tool is separate from the extension. It needs Python 3 and the Python `cryptography` package only while converting. It does not start a server or connect to a database. Use it only with your own single-account export.

1. Keep a private copy of the old backup. Export only your own vault rows and their associated credential rows into one local JSON file. Do not include the users table, tokens or other accounts. The format is shown below with placeholders.
2. Locate your original v1 Fernet `ENCRYPTION_KEY` privately. Your v1 login password is a different value. If the records or the original key are unavailable, the extension cannot reconstruct them.
3. In a private working directory, install the conversion dependency and run the converter. Keep the input file outside the Git project.

```json
{
  "vaults": [{"id": 1, "user_id": 7, "name": "Personal"}],
  "credentials": [{
    "vault_id": 1,
    "title": "Sample login",
    "username": "demo@example.test",
    "encrypted_password": "ORIGINAL_FERNET_VALUE_HERE",
    "website_url": "https://example.test",
    "notes": ""
  }]
}
```

```sh
python -m pip install cryptography
python tools/convert_v1.py /private/path/my-export.json /private/path/VaultX-converted.json
```

4. Enter the original Fernet key at the hidden prompt, then set a strong, unique password for the converted file. The tool will not overwrite an existing output file. It writes an encrypted v2 backup. It refuses records from multiple owners, missing vault references and invalid encrypted passwords.
5. In a new installation use **Restore encrypted backup**. Choose a local login email for this converted file and log in after restoration. In an existing vault use **Settings → Import encrypted backup**. Enter the new password chosen for the converted file. Verify account names, vault counts and representative entries. Configure your PIN, Authenticator and Google preferences again.

The v1 export can contain plaintext names, websites and notes. Keep it off shared drives. Do not send keys or real records to anyone. A database dump by itself is not a v2 backup. The converter requires the JSON structure above. It preserves login fields, assigns new IDs and uses conversion time for the updated timestamp.

The synthetic interoperability test runs from the project root with `node --experimental-strip-types tools/test_conversion.mjs`. Set the `PYTHON` environment variable to the Python executable if `python3` is unavailable.
