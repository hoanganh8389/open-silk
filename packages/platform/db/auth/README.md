<!-- [2026-12-05 12:15 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — nguồn và giấy phép của danh sách mật khẩu phổ biến -->
# db/auth — common-password list

`common-passwords.txt` — 10 021 entries, one per line, already in comparison form (NFKC + lower case). Used by
`checkPassword` (`src/core/security/auth-policy.ts`, rule `common`) as required by `bizcity_users@1` 1.2.0 R-USER-24 / Q-USER-3
(≥ 10 000 entries, bundled in core, no external service, contains the vector file's `commonSample`).

- **Source:** [SecLists](https://github.com/danielmiessler/SecLists) `Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt`
  (sha256 `424a3e03a17df0a2bc2b3ca749d81b04e79d59cb7aeec8876a5a3f308d0caf51`, fetched 2026-12-05).
- **Licence:** MIT, © 2018 Daniel Miessler (SecLists). The list is data, redistributed under that licence.
- **Selection:** frequency order; keep entries with 10–128 code points after NFC (shorter ones are already rejected by `length_min`),
  fold to NFKC + lower case, de-duplicate, first 10 000; then append the standard's `commonSample` and a few Vietnamese passwords.
- **Rebuild:** `node packages/platform/db/auth/build-common-passwords.mjs <source file> > packages/platform/db/auth/common-passwords.txt`
