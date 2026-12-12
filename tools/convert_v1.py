"""Convert one owner's exported VaultX v1 records to an encrypted v2 backup offline.

Usage: python tools/convert_v1.py my-export.json vaultx-v2.json
Input is a single-account JSON export. No database connection is used.
"""

import argparse
import base64
import getpass
import hashlib
import json
import os
import sys
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def b64(value):
    return base64.b64encode(value).decode("ascii")


def compact(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode("utf8")


def seal(key, value, context):
    iv = os.urandom(12)
    return {"iv": b64(iv), "ciphertext": b64(AESGCM(key).encrypt(iv, value, context))}


def encrypt_backup(data, password):
    if len(password.strip()) < 12 or len(set(password)) < 6 or len(password) > 512:
        raise ValueError("Use a strong, unique new master password.")
    salt, raw = os.urandom(16), os.urandom(32)
    wrapping = hashlib.pbkdf2_hmac("sha256", password.encode("utf8"), salt, 600000, 32)
    wrapped = seal(wrapping, raw, b"VaultX/v2/PBKDF2-SHA256/600000/AES-256-GCM")
    header = compact(["VaultX/data/2", b64(salt), wrapped, None])
    envelope = {
        "format": "VaultX", "version": 2, "salt": b64(salt),
        "wrapped": wrapped, "recovery": None, **seal(raw, compact(data), header),
    }
    result = compact(envelope)
    if len(result) > 9 * 1024 * 1024:
        raise ValueError("The export exceeds the backup size limit. Split it by vault.")
    return result


def convert(export, key, password):
    vaults, rows = export["vaults"], export["credentials"]
    if not vaults or len({v["user_id"] for v in vaults}) != 1:
        raise ValueError("Provide only one owner's exported vaults.")
    if any(not isinstance(v["user_id"], int) for v in vaults):
        raise ValueError("Missing owner in the export.")
    old_cipher = Fernet(key)
    mapping, names, groups, logins = {}, set(), [], []
    for v in vaults:
        name = v["name"].strip()
        if not name or len(name.encode("utf-16-le")) > 100 or name.lower() in names or v["id"] in mapping:
            raise ValueError("Check for duplicate vaults and names longer than 50 characters.")
        names.add(name.lower())
        mapping[v["id"]] = str(uuid.uuid4())
        groups.append({"id": mapping[v["id"]], "name": name})
    for row in rows:
        if row["vault_id"] not in mapping:
            raise ValueError("Found a login outside the selected owner's vaults.")
        if not row.get("encrypted_password") or not row["title"].strip():
            raise ValueError("A login has no password or title. Review your export.")
        secret = old_cipher.decrypt(row["encrypted_password"].encode("ascii")).decode("utf8")
        website = (row.get("website_url") or "").strip()
        notes = row.get("notes") or ""
        if website:
            if "://" not in website:
                website = "https://" + website
            url = urlsplit(website)
            if url.scheme not in ("http", "https") or not url.hostname or url.username or url.password:
                raise ValueError("Invalid website in the export.")
        login = {
            "id": str(uuid.uuid4()), "vaultId": mapping[row["vault_id"]],
            "title": row["title"].strip(), "username": row.get("username") or "",
            "password": secret, "website": website, "notes": notes,
            "updated": int(time.time() * 1000), "favorite": False,
        }
        limits = {"title": 150, "username": 500, "password": 4096, "website": 2048, "notes": 20000}
        if not secret or any(len(login[k].encode("utf-16-le")) > 2 * n for k, n in limits.items()):
            raise ValueError("A login contains an empty password or a field beyond the v2 limits.")
        logins.append(login)
    return encrypt_backup({
        "vaults": groups, "items": logins, "minutes": 5, "autofill": True,
        "pin": None, "otpSeed": None, "gmail": None, "recoveryEmail": None,
    }, password)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if not sys.stdin.isatty():
        sys.exit("Run from an interactive terminal. Do not pass keys on the command line.")
    try:
        if args.source.stat().st_size > 32 * 1024 * 1024:
            sys.exit("Input exceeds 32 MB. Split the export by vault.")
        export = json.loads(args.source.read_text(encoding="utf-8-sig"))
        old_key = getpass.getpass("Original v1 ENCRYPTION_KEY (hidden) ")
        password = getpass.getpass("New v2 master password (hidden) ")
        if password != getpass.getpass("Confirm new master password (hidden) "):
            sys.exit("Passwords do not match.")
        output = convert(export, old_key, password)
        fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as stream:
            stream.write(output)
        print("Encrypted backup created. Verify it in VaultX before removing your original copy.")
    except FileExistsError:
        sys.exit("Choose a new output filename. Existing files are never overwritten.")
    except InvalidToken:
        sys.exit("The original encryption key or an encrypted record is invalid.")
    except (KeyError, TypeError, ValueError, AttributeError, OSError):
        sys.exit("Cannot convert. Check file access, the v1 export format, field limits and key.")


if __name__ == "__main__":
    main()
