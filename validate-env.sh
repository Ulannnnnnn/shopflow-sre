#!/bin/bash
# ─────────────────────────────────────────────────────────
# Pre-deployment environment validation script
# Usage: ./validate-env.sh
# Run this before docker compose up to catch misconfigs early
# ─────────────────────────────────────────────────────────

set -e

ENV_FILE=".env"
ERRORS=0
WARNINGS=0

RED='\033[0;31m'
YELLOW='\033[1;33m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m'

log_ok()   { echo -e "${GREEN}  [OK]${NC}  $1"; }
log_err()  { echo -e "${RED}  [ERR]${NC} $1"; ERRORS=$((ERRORS+1)); }
log_warn() { echo -e "${YELLOW}  [WARN]${NC} $1"; WARNINGS=$((WARNINGS+1)); }
log_info() { echo -e "${BLUE}  [INFO]${NC} $1"; }

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ShopFlow — Pre-deployment Validation"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# ── Step 1: Check .env file exists ───────────────────────
echo "[ Step 1 ] Checking .env file..."
if [ ! -f "$ENV_FILE" ]; then
  log_err ".env file not found. Copy .env.example to .env and fill in values."
  exit 1
fi
log_ok ".env file found"

# Load .env
export $(grep -v '^#' $ENV_FILE | grep -v '^$' | xargs)

# ── Step 2: Required variables ───────────────────────────
echo ""
echo "[ Step 2 ] Checking required variables..."

REQUIRED_VARS=(
  "POSTGRES_USER"
  "POSTGRES_PASSWORD"
  "POSTGRES_DB"
  "DATABASE_URL"
  "JWT_SECRET"
  "GRAFANA_ADMIN_PASSWORD"
)

for var in "${REQUIRED_VARS[@]}"; do
  if [ -z "${!var}" ]; then
    log_err "Missing required variable: $var"
  else
    log_ok "$var is set"
  fi
done

# ── Step 3: Validate DATABASE_URL format ─────────────────
echo ""
echo "[ Step 3 ] Validating DATABASE_URL format..."

if [[ "$DATABASE_URL" =~ ^postgresql://[^:]+:[^@]+@[^:]+:[0-9]+/[^/]+$ ]]; then
  log_ok "DATABASE_URL format is valid"
else
  log_err "DATABASE_URL format is invalid. Expected: postgresql://user:pass@host:port/db"
  log_info "Current value: $DATABASE_URL"
fi

# Extract host from DATABASE_URL and check it's not a broken hostname
DB_HOST=$(echo "$DATABASE_URL" | sed -n 's|.*@\([^:]*\):.*|\1|p')
if [ "$DB_HOST" = "wrong-host" ] || [ "$DB_HOST" = "localhost" ]; then
  log_warn "DB host is '$DB_HOST' — make sure this is intentional for your environment"
else
  log_ok "DB host: $DB_HOST"
fi

# ── Step 4: Check JWT_SECRET strength ────────────────────
echo ""
echo "[ Step 4 ] Checking JWT_SECRET strength..."

JWT_LEN=${#JWT_SECRET}
if [ "$JWT_LEN" -lt 16 ]; then
  log_err "JWT_SECRET is too short ($JWT_LEN chars). Minimum 16 characters required."
elif [ "$JWT_LEN" -lt 32 ]; then
  log_warn "JWT_SECRET is short ($JWT_LEN chars). Recommend 32+ characters for production."
else
  log_ok "JWT_SECRET length is sufficient ($JWT_LEN chars)"
fi

# ── Step 5: Check Docker is running ──────────────────────
echo ""
echo "[ Step 5 ] Checking Docker..."

if ! command -v docker &> /dev/null; then
  log_err "Docker is not installed or not in PATH"
else
  log_ok "Docker is installed: $(docker --version)"
fi

if ! docker info &> /dev/null; then
  log_err "Docker daemon is not running. Start Docker and try again."
else
  log_ok "Docker daemon is running"
fi

if ! command -v docker &> /dev/null || ! docker compose version &> /dev/null; then
  log_warn "Docker Compose plugin not found — trying legacy docker-compose..."
else
  log_ok "Docker Compose is available: $(docker compose version --short)"
fi

# ── Step 6: Check required ports are free ────────────────
echo ""
echo "[ Step 6 ] Checking port availability..."

PORTS=(3000 3001 4000 4001 4004 4005 4006 4007 5432 9090 9100)
PORT_NAMES=(Frontend Grafana Gateway Auth Product Order User Chat Postgres Prometheus NodeExp)

for i in "${!PORTS[@]}"; do
  PORT=${PORTS[$i]}
  NAME=${PORT_NAMES[$i]}
  if lsof -i ":$PORT" &> /dev/null 2>&1; then
    log_warn "Port $PORT ($NAME) is already in use"
  else
    log_ok "Port $PORT ($NAME) is free"
  fi
done

# ── Step 7: Check docker-compose.yml exists ──────────────
echo ""
echo "[ Step 7 ] Checking docker-compose.yml..."

if [ ! -f "docker-compose.yml" ]; then
  log_err "docker-compose.yml not found in current directory"
else
  log_ok "docker-compose.yml found"
  # Validate compose syntax
  if docker compose config --quiet 2>/dev/null; then
    log_ok "docker-compose.yml syntax is valid"
  else
    log_err "docker-compose.yml has syntax errors. Run: docker compose config"
  fi
fi

# ── Summary ───────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
if [ "$ERRORS" -gt 0 ]; then
  echo -e "${RED}  FAILED: $ERRORS error(s), $WARNINGS warning(s)${NC}"
  echo "  Fix the errors above before deploying."
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo ""
  exit 1
elif [ "$WARNINGS" -gt 0 ]; then
  echo -e "${YELLOW}  PASSED with $WARNINGS warning(s)${NC}"
  echo "  Review warnings before deploying to production."
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo ""
  exit 0
else
  echo -e "${GREEN}  ALL CHECKS PASSED — ready to deploy!${NC}"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo ""
  exit 0
fi