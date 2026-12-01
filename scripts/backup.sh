#!/bin/sh
# Back-up van het Proefwerkenarchief: database-dump + alle documenten.
# Gebruik (vanuit de projectmap):   ./scripts/backup.sh            → ./backups/JJJJ-MM-DD_UUMM/
#                                   KEEP_DAYS=30 ./scripts/backup.sh  (oudere back-ups opruimen)
# Plan dit dagelijks in (Synology: Configuratiescherm → Taakplanner → door gebruiker gedefinieerd script).
set -eu
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && . ./.env && set +a

DB_NAME="${DB_NAME:-proefwerken}"
STAMP="$(date +%Y-%m-%d_%H%M)"
DEST="${BACKUP_DIR:-./backups}/$STAMP"
mkdir -p "$DEST"

echo "[backup] database → $DEST/database.sql.gz"
docker compose exec -T db sh -c \
  "mariadb-dump --single-transaction --routines --triggers -u root -p\"\$MARIADB_ROOT_PASSWORD\" $DB_NAME" \
  | gzip > "$DEST/database.sql.gz"

echo "[backup] documenten → $DEST/files.tar.gz"
tar -czf "$DEST/files.tar.gz" -C ./data files

# versie en controle
docker compose exec -T app node -e "console.log(require('./package.json').version)" > "$DEST/app-version.txt" 2>/dev/null || true
( cd "$DEST" && sha256sum database.sql.gz files.tar.gz > SHA256SUMS )

if [ -n "${KEEP_DAYS:-}" ]; then
  find "${BACKUP_DIR:-./backups}" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +
  echo "[backup] back-ups ouder dan $KEEP_DAYS dagen opgeruimd"
fi
echo "[backup] klaar: $DEST ($(du -sh "$DEST" | cut -f1))"
