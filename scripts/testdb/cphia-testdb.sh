#!/usr/bin/env bash
# CPHIA local TEST Supabase. Runs entirely on this Mac in Docker.
# It never reads, prints or changes your .env.local values, and never contacts the live project.
#
#   bash cphia-testdb.sh setup     first time: create and start the test Supabase, apply migrations, seed
#   bash cphia-testdb.sh run       start the app on http://127.0.0.1:3003 against the test database
#   bash cphia-testdb.sh migrate   apply migration files added since the last run
#   bash cphia-testdb.sh seed      re-seed (refreshes today's test shift; run once per day of testing)
#   bash cphia-testdb.sh status    show what is running
#   bash cphia-testdb.sh stop      stop the test Supabase (data is kept)
#   bash cphia-testdb.sh reset     delete ALL test data and start again from the migrations
#   bash cphia-testdb.sh prod      build and start the app like production (for load tests)
#   bash cphia-testdb.sh load-seed 650   add 650 fictional load-test volunteers
#   bash cphia-testdb.sh load-clean      remove the load-test volunteers

set -euo pipefail
KIT="$(cd "$(dirname "$0")" && pwd)"
# Run from the repository's scripts/testdb, the app is two folders up; otherwise use the usual path.
if [ -f "$KIT/../../package.json" ]; then DEFAULT_APP="$(cd "$KIT/../.." && pwd)"; else DEFAULT_APP="$HOME/Downloads/cphia-main/.development/teddy"; fi
APP="${CPHIA_APP:-$DEFAULT_APP}"
HOME_DIR="$HOME/cphia-testdb"
ENV_FILE="$HOME_DIR/test.env"
SEED="$(cd "$(dirname "$0")" && pwd)/seed-test.sql"
PORT=3003

say() { printf '\n== %s\n' "$*"; }
die() { printf '\nSTOP: %s\n' "$*" >&2; exit 1; }

sb() {
  if command -v supabase >/dev/null 2>&1; then supabase "$@"; else npx -y supabase@2 "$@"; fi
}
need_docker() {
  command -v docker >/dev/null 2>&1 || die "Docker Desktop is not installed. Install it from https://www.docker.com/products/docker-desktop/ , open it once, then run this again."
  docker info >/dev/null 2>&1 || die "Docker Desktop is installed but not running. Open Docker Desktop, wait until it says it is running, then run this again."
}
container() {
  local name
  name=$(docker ps --format '{{.Names}}' | grep -E '^supabase_db_cphia-test(db)?$' || true)
  [ -n "$name" ] || die "The test Supabase is not running. Run: bash $0 setup   (or start it again with: cd $HOME_DIR && supabase start)"
  echo "$name"
}
psql_test() { docker exec -i "$(container)" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }

start_db() {
  need_docker
  mkdir -p "$HOME_DIR"
  cd "$HOME_DIR"
  if [ ! -f supabase/config.toml ] && [ ! -f supabase/config.jsonc ]; then
    say "Creating the test Supabase project in $HOME_DIR"
    sb init >/dev/null
  fi
  # A fixed project name keeps the test containers clearly separate.
  # Older CLIs write config.toml; 3.x writes config.jsonc and names containers after the folder.
  if [ -f supabase/config.toml ]; then
    sed -i.bak -E 's/^project_id *=.*/project_id = "cphia-test"/' supabase/config.toml && rm -f supabase/config.toml.bak
  fi
  say "Starting the test Supabase (the first start downloads several GB and can take 10+ minutes)"
  sb start
}

write_env() {
  cd "$HOME_DIR"
  local status url key
  status=$(sb status -o env 2>/dev/null) || die "Could not read the test Supabase status."
  url=$(printf '%s\n' "$status" | sed -nE 's/^API_URL="?([^"]*)"?$/\1/p')
  key=$(printf '%s\n' "$status" | sed -nE 's/^SERVICE_ROLE_KEY="?([^"]*)"?$/\1/p')
  [ -n "$key" ] || key=$(printf '%s\n' "$status" | sed -nE 's/^SECRET_KEY="?([^"]*)"?$/\1/p')
  case "$url" in http://127.0.0.1:*|http://localhost:*) ;; *) die "The test API address is not local. Nothing written.";; esac
  [ -n "$key" ] || die "Could not read the local service key."
  umask 077
  cat > "$ENV_FILE" <<EOF
NEXT_PUBLIC_SUPABASE_URL=$url
SUPABASE_SERVICE_ROLE_KEY=$key
ADMIN_SESSION_SECRET=$(openssl rand -hex 32)
PORTAL_SESSION_SECRET=$(openssl rand -hex 32)
NEXT_PUBLIC_APP_URL=http://127.0.0.1:$PORT
ALLOWED_DEV_ORIGINS=localhost
TRACKING_MODE=live
ALERT_CENTER=live
ALERT_NOTIFICATIONS=off
COURSE_NOTIFICATIONS=off
WATCHPACK_POLLING=2000
EOF
  say "Wrote $ENV_FILE (local test keys only, readable by you only)"
}

migrate() {
  [ -d "$APP/supabase/migrations" ] || die "Migrations not found in $APP"
  psql_test -c "create schema if not exists cphia_test; create table if not exists cphia_test.applied(file text primary key, at timestamptz default now());"
  local applied=0 f b
  for f in $(ls "$APP"/supabase/migrations/*.sql | sort); do
    b=$(basename "$f")
    case "$b" in
      # Contains a real account and password. Test accounts come from the seed instead.
      002_seed_superadmin.sql) continue ;;
      # A manual combination of 026–028, which are applied individually.
      _apply_*) continue ;;
    esac
    if [ "$(psql_test -At -c "select count(*) from cphia_test.applied where file='$b'")" = "1" ]; then continue; fi
    printf '  applying %s\n' "$b"
    psql_test -f /dev/stdin < "$f" >/dev/null || die "Migration $b failed. Nothing after it was applied."
    psql_test -c "insert into cphia_test.applied(file) values ('$b');"
    applied=$((applied + 1))
  done
  say "Migrations applied this run: $applied"
}

seed() {
  [ -f "$SEED" ] || die "seed-test.sql must sit next to this script."
  local pw pw2
  printf 'Choose a password for ALL test accounts (min 10 characters, test use only): '
  read -rs pw; echo
  printf 'Repeat it: '
  read -rs pw2; echo
  [ "$pw" = "$pw2" ] || die "The passwords did not match."
  docker exec -i "$(container)" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -v pw="$pw" -f /dev/stdin < "$SEED"
  cat <<'EOF'

Test sign-ins (password: the one you just chose)
  Admin:       superadmin@cphia-test.invalid      → http://127.0.0.1:3003/admin/login
  Supervisor:  supervisor@cphia-test.invalid      → http://127.0.0.1:3003/admin/login
  Captain A:   captain.a@cphia-test.invalid       → http://localhost:3003/admin/login
  Captain B:   captain.b@cphia-test.invalid       (volunteer 3 only)
Volunteer portal (no password): email volunteer1@cphia-test.invalid · phone +251900000001 · ID TEST-001
  (volunteers 1–2 report to Captain A, 3 to Captain B, 4 has no captain)
EOF
}

run_app() {
  local mode="${1:-dev}"
  [ -f "$ENV_FILE" ] || die "Run setup first."
  container >/dev/null
  cd "$APP"
  # Blank every name in .env.local (values are never read), so nothing real is reachable.
  if [ -f .env.local ]; then
    while IFS= read -r name; do export "$name="; done < <(sed -nE 's/^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)=.*/\2/p' .env.local)
  fi
  set -a; . "$ENV_FILE"; set +a
  case "$NEXT_PUBLIC_SUPABASE_URL" in http://127.0.0.1:*|http://localhost:*) ;; *) die "Refusing to start: database is not local.";; esac
  say "App on http://127.0.0.1:$PORT and http://localhost:$PORT · test database $NEXT_PUBLIC_SUPABASE_URL"
  echo "   Stop any other dev server on 127.0.0.1 first: browsers share cookies across ports."
  if [ "$mode" = prod ]; then
    npm run build || die "Build failed."
    exec npm start -- --hostname 127.0.0.1 --port "$PORT"
  fi
  exec npm run dev -- --hostname 127.0.0.1 --port "$PORT"
}

case "${1:-}" in
  setup) start_db; write_env; migrate; seed ;;
  migrate) migrate ;;
  seed) seed ;;
  run) run_app ;;
  prod) run_app prod ;;
  load-seed)
    n="${2:-650}"
    case "$n" in ''|*[!0-9]*) die "Give a number, e.g. load-seed 650";; esac
    docker exec -i "$(container)" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -v n="$n" -f /dev/stdin < "$KIT/../load-test/seed-load.sql" ;;
  load-clean)
    docker exec -i "$(container)" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f /dev/stdin < "$KIT/../load-test/load-clean.sql" ;;
  status) need_docker; cd "$HOME_DIR" && sb status ;;
  stop) need_docker; cd "$HOME_DIR" && sb stop ;;
  reset)
    need_docker
    printf 'Delete ALL data in the local test Supabase? Type DELETE to confirm: '
    read -r answer; [ "$answer" = "DELETE" ] || die "Cancelled."
    cd "$HOME_DIR" && sb stop --no-backup && start_db && write_env && migrate && seed ;;
  *) sed -n '2,14p' "$0" ;;
esac
