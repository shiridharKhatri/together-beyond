#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

MODE="dev"
FORCE_INSTALL=0

usage() {
  cat <<EOF
Usage: ./start.sh [options]

Installs dependencies, sets up .env and game assets, and starts Together Beyond.

Options:
  --prod      Build client and run production server (PORT, default 2567)
  --install   Force running npm install even if node_modules exists
  -h, --help  Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --prod)
      MODE="prod"
      shift
      ;;
    --install)
      FORCE_INSTALL=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage
      exit 1
      ;;
  esac
done

# Load nvm if available and node is missing or below v22
load_nvm_if_needed() {
  if command -v node >/dev/null 2>&1; then
    local major
    major="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
    if [[ "$major" -ge 22 ]]; then
      return 0
    fi
  fi

  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  if [[ -s "$NVM_DIR/nvm.sh" ]]; then
    # shellcheck source=/dev/null
    . "$NVM_DIR/nvm.sh"
    nvm use 22 >/dev/null 2>&1 || true
  fi
}

load_nvm_if_needed

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is not installed. Please install Node.js 22 or newer (e.g. 'brew install node')." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [[ "$NODE_MAJOR" -lt 22 ]]; then
  echo "Error: Node.js 22 or newer is required (found $(node -v))." >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm is not installed." >&2
  exit 1
fi

echo "==> Checking dependencies..."
if [[ "$FORCE_INSTALL" -eq 1 || ! -d "node_modules" || ( -f "package-lock.json" && "package-lock.json" -nt "node_modules/.package-lock.json" ) ]]; then
  echo "==> Installing npm packages..."
  npm install
else
  echo "==> Dependencies already up to date (use --install to force)."
fi

echo "==> Running project setup..."
npm run setup

if [[ "$MODE" == "prod" ]]; then
  echo "==> Building client for production..."
  npm run build
  echo "==> Starting production server..."
  exec npm start
else
  echo "==> Starting development server and client..."
  echo "    Open http://localhost:5173 in two browser windows to play."
  exec ./node_modules/.bin/concurrently -k -n server,client -c cyan,yellow \
    "npm run dev -w server" \
    "npm run dev -w client -- --bypass-lock"
fi
