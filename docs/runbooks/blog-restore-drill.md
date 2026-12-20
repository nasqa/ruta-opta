# Blog restore drill

Prove that the newest backup can be decrypted and restored, and that what comes back is the blog. Do it once before real content exists, then every quarter and after any change to the backup job, the age key or the Neon project. Takes about half an hour. The backup design is in `docs/runbooks/blog-infra.md` (Backups).

You need: the age **private** key (offline, yours alone), `age` 1.4 or newer (an older one cannot open a post-quantum key), `pg_restore` and `psql` at least as new as the `pg_dump` the backup job printed in its log (19 today; an older `pg_restore` may refuse a newer archive, so a laptop with an older libpq needs `docker run --rm -i postgres:<that major> pg_restore ...` or a newer install), a restore target of that major or newer, `aws` (any version, with the checksum setting below), the backup bucket's token, and the Neon console. Nothing here goes into a ticket, a chat or a commit: set the variables in your shell without echoing them.

```sh
read -rs AWS_ACCESS_KEY_ID; export AWS_ACCESS_KEY_ID          # backup token, read access is enough
read -rs AWS_SECRET_ACCESS_KEY; export AWS_SECRET_ACCESS_KEY
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
read -r ACCOUNT_ID; read -r BACKUP_BUCKET                      # not secrets, but not for the chat either
ENDPOINT="https://${ACCOUNT_ID}.r2.cloudflarestorage.com"
```

## 1. Take the newest backup

```sh
aws s3 ls "s3://${BACKUP_BUCKET}/backups/" --endpoint-url "$ENDPOINT" | sort | tail -3
```

The newest object must be less than 36 hours old; if it is not, the nightly job stopped (see the 60-day rule in `blog-infra.md`) and that is the first finding of this drill. Take its name:

```sh
BACKUP=blog-<timestamp>.dump.age
aws s3 cp "s3://${BACKUP_BUCKET}/backups/${BACKUP}" "$HOME/${BACKUP}" --endpoint-url "$ENDPOINT" --only-show-errors
head -c 21 "$HOME/${BACKUP}"; echo                              # age-encryption.org/v1
```

## 2. Make a throwaway database to restore into

In the Neon console, create a **branch** of the project named `restore-drill-<YYYY-MM-DD>` (the free plan allows 10 including the root), open its connection details and copy the direct URL of the owner role. Make an empty database in it, so nothing restores over the copied data:

```sh
read -rs RESTORE_ADMIN_URL                                     # the branch's direct URL
psql "$RESTORE_ADMIN_URL" -c 'create database restore_check'
read -rs RESTORE_URL                                           # the same URL with the database name changed to restore_check
```

## 3. Decrypt and restore, without writing the plaintext to disk

```sh
set -o pipefail
age --decrypt --identity ~/blog-backup.key < "$HOME/${BACKUP}" | pg_restore --no-owner --no-acl --exit-on-error --dbname "$RESTORE_URL"
echo "pg_restore exit: $?"
```

Exit 0 is the first pass. A wrong key stops at the `age` step with "no identity matched": then the key you hold is not the recipient of that backup, which is a drill failure, not a typo.

## 4. Compare with the live database

```sh
counts() { for t in $(psql "$1" -Atc "select tablename from pg_tables where schemaname='public' order by 1"); do printf '%s %s\n' "$t" "$(psql "$1" -Atc "select count(*) from \"$t\"")"; done; }
read -rs LIVE_URL                                              # direct URL, read-only is enough
counts "$LIVE_URL" > /tmp/live.counts; counts "$RESTORE_URL" > /tmp/restored.counts
diff /tmp/live.counts /tmp/restored.counts
```

Same table names, same counts for the tables that change slowly (`users`, `authors`, `posts`, `post_revisions`, `terms`, `media_assets`, `slug_history`). Counts may differ for what changes by the hour (`sessions`, `verifications`, `auth_rate_limits`, `reactions`, `audit_events`, `generations`) and for anything written since the dump's timestamp. A missing table, a table at zero that is not zero live, or an error in step 3 is a failure. Then look at the content, not just the numbers:

```sh
psql "$RESTORE_URL" -c "select slug, locale, status from posts order by created_at desc limit 3"
psql "$RESTORE_URL" -c "select handle, display_name from authors order by handle limit 3"
```

Real people's names and slugs appear on your screen: do not paste the output anywhere.

## 5. Clean up, then record the drill

```sh
shred -u /tmp/live.counts /tmp/restored.counts 2>/dev/null || rm -f /tmp/live.counts /tmp/restored.counts
rm -f "$HOME/${BACKUP}"
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY RESTORE_ADMIN_URL RESTORE_URL LIVE_URL
```

Delete the Neon branch `restore-drill-<date>` (it holds a full copy of personal data), and the encrypted file from your disk is already gone. Then add a row below in a pull request: date, the backup file's name (a timestamp, not personal data), `pass` or what failed, and how long it took.

**If anything failed:** the backup is not a backup yet. Fix the cause, run `blog-backup` again by hand, and repeat the drill before you say the data is safe.

**After a real restore** (not a drill): the dump is older than now. Apply again every account deletion and privacy request processed after the dump's date (`docs/privacy/workbook.md`, requests log, and the live database's audit table if it still exists), and re-run `blog-migrate` if the schema moved on.

## Drill log

| Date | Backup | Result | Notes |
|---|---|---|---|
| never run | - | - | No backup exists until the secrets in `blog-infra.md` are set |
