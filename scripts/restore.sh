#!/bin/sh
# Zet een back-up terug. OVERSCHRIJFT de huidige database en documenten!
# Gebruik:  ./scripts/restore.sh ./backups/2026-12-01_0200
set -eu
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && . ./.env && set +a
SRC="${1:?Geef de back-upmap op, bv. ./backups/2026-12-01_0200}"
DB_NAME="${DB_NAME:-proefwerken}"

[ -f "$SRC/database.sql.gz" ] && [ -f "$SRC/files.tar.gz" ] || { echo "Geen geldige back-up in $SRC"; exit 1; }
( cd "$SRC" && sha256sum -c SHA256SUMS ) || { echo "Controlesom klopt niet — back-up beschadigd?"; exit 1; }

printf "Dit overschrijft de huidige database en documenten met %s. Typ HERSTEL om verder te gaan: " "$SRC"
read -r ok
[ "$ok" = "HERSTEL" ] || { echo "Afgebroken."; exit 1; }

echo "[restore] app stoppen"
docker compose stop app

echo "[restore] veiligheidskopie van de huidige toestand"
SAFETY="./backups/voor-restore_$(date +%Y-%m-%d_%H%M)"
mkdir -p "$SAFETY"
docker compose exec -T db sh -c "mariadb-dump --single-transaction -u root -p\"\$MARIADB_ROOT_PASSWORD\" $DB_NAME" | gzip > "$SAFETY/database.sql.gz"
tar -czf "$SAFETY/files.tar.gz" -C ./data files

echo "[restore] database"
docker compose exec -T db sh -c "mariadb -u root -p\"\$MARIADB_ROOT_PASSWORD\" -e 'DROP DATABASE IF EXISTS $DB_NAME; CREATE DATABASE $DB_NAME CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON $DB_NAME.* TO \"'\$MARIADB_USER'\"@\"%\";'"
gunzip -c "$SRC/database.sql.gz" | docker compose exec -T db sh -c "mariadb -u root -p\"\$MARIADB_ROOT_PASSWORD\" $DB_NAME"

echo "[restore] documenten"
rm -rf ./data/files.restore-tmp && mkdir -p ./data/files.restore-tmp
tar -xzf "$SRC/files.tar.gz" -C ./data/files.restore-tmp
rm -rf ./data/files && mv ./data/files.restore-tmp/files ./data/files && rmdir ./data/files.restore-tmp

echo "[restore] app starten (migraties lopen automatisch)"
docker compose start app
echo "[restore] klaar. Veiligheidskopie van de vorige toestand: $SAFETY"
