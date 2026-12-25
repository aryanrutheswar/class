"""Generate an Argon2id password hash for SUPER_ADMIN_PASSWORD_HASH.

Usage:
    python scripts/hash_super_admin_password.py
"""
import getpass
import sys

from argon2 import PasswordHasher


def main() -> int:
    ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4)
    password = getpass.getpass("Enter Super Admin password (min 12 chars): ")
    if len(password) < 12:
        print("Error: Password must be at least 12 characters long.", file=sys.stderr)
        return 1
    confirm = getpass.getpass("Confirm Super Admin password: ")
    if password != confirm:
        print("Error: Passwords do not match.", file=sys.stderr)
        return 1

    print("\nAdd this to your backend environment (e.g. backend/.env or Vercel env vars):")
    print(f"SUPER_ADMIN_PASSWORD_HASH={ph.hash(password)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
