# ბაზის სარეზერვო ასლი

ყოველ ღამე 04:30 თბილისის დროით GitHub Actions (`.github/workflows/backup.yml`) იღებს Supabase-ის ბაზის
ასლს (`public`, `auth`, `supabase_migrations`), შიფრავს AES256-ით და ინახავს 14 დღე
(Actions → „ბაზის სარეზერვო ასლი“ → გაშვება → Artifacts).

## ერთჯერადი ჩართვა (გაგა)

1. Supabase → Connect → **Session pooler** → connection string (პაროლით).
2. GitHub → Settings → Secrets and variables → Actions → New repository secret:
   - `BACKUP_DB_URL` — ზემოთ აღებული მისამართი;
   - `BACKUP_PASSPHRASE` — გრძელი შემთხვევითი ფრაზა. შეინახე პაროლების მენეჯერში: მის გარეშე ასლი ვერ გაიხსნება.
3. Actions → „ბაზის სარეზერვო ასლი“ → Run workflow — პირველი ასლის შესამოწმებლად.

## აღდგენა

```sh
gpg --decrypt reports-db-YYYYMMDD-HHMM.dump.gpg > reports.dump
pg_restore --list reports.dump | head          # შიგთავსის შემოწმება
pg_restore --no-owner --no-privileges -d "<ახალი ბაზის connection string>" reports.dump
```

აღდგენა ჯერ ცალკე (სატესტო) Supabase პროექტში, არა ცოცხალზე.
