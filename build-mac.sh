#!/usr/bin/env bash
# Builds the macOS installers (.dmg) for Thinker and ThinkerTex, for the chip of the Mac it runs on.
#
#   ./build-mac.sh                  both apps
#   ./build-mac.sh --only thinker   just Thinker      (or: --only tex)
#   ./build-mac.sh --skip-backend   reuse the backend-bundle folder from an earlier run
#
# Run it on a Mac. The Python backend is compiled for the Mac's own chip, so an Apple Silicon Mac makes the Apple Silicon
# installer and an Intel Mac makes the Intel one. Output: dist/ (Thinker) and dist-thinkertex/ (ThinkerTex).
#
# Signing: with no Apple certificate the apps are signed "ad hoc" (needed for them to run at all on Apple Silicon).
# macOS will still warn on first open: see docs/BUILD-MAC.md. With a Developer ID certificate, set CSC_LINK and
# CSC_KEY_PASSWORD; add APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD and APPLE_TEAM_ID to notarize as well.
set -euo pipefail
cd "$(dirname "$0")"

ONLY="both"
SKIP_BACKEND=0
while [ $# -gt 0 ]; do
  case "$1" in
    --only) ONLY="${2:-both}"; shift 2 ;;
    --skip-backend) SKIP_BACKEND=1; shift ;;
    -h|--help) sed -n 2,16p "$0"; exit 0 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

[ "$(uname -s)" = "Darwin" ] || { echo "This script builds the macOS installers, so it has to run on a Mac."; exit 1; }
case "$(uname -m)" in
  arm64) ARCH="arm64" ;;
  x86_64) ARCH="x64" ;;
  *) echo "Unsupported chip: $(uname -m)"; exit 1 ;;
esac
echo "==> Building for macOS ($ARCH)"

command -v node >/dev/null || { echo "Node.js is needed (https://nodejs.org). Install it and run this again."; exit 1; }
command -v python3 >/dev/null || { echo "Python 3.11 or newer is needed. Install it and run this again."; exit 1; }

# ---- 1. the Python backend -> backend-bundle/
if [ "$ONLY" != "tex" ]; then
  if [ "$SKIP_BACKEND" -eq 1 ]; then
    [ -x backend-bundle/backend ] || { echo "backend-bundle/backend is missing: run without --skip-backend first."; exit 1; }
    echo "==> Reusing backend-bundle"
  else
    echo "==> Compiling the backend with PyInstaller (this takes several minutes)"
    [ -d .venv-mac ] || python3 -m venv .venv-mac
    # shellcheck disable=SC1091
    source .venv-mac/bin/activate
    python -m pip install --upgrade pip >/dev/null
    python -m pip install -r agent-handler/requirements.txt pyinstaller
    rm -rf build-pyi backend-bundle
    mkdir -p build-pyi/work
    pyinstaller backend.spec --noconfirm --distpath build-pyi/dist --workpath build-pyi/work
    [ -x build-pyi/dist/backend/backend ] || { echo "PyInstaller did not produce build-pyi/dist/backend/backend."; exit 1; }
    mv build-pyi/dist/backend backend-bundle
    deactivate
  fi
fi

# ---- 2. the JavaScript side
echo "==> Installing JavaScript packages"
npm ci

# ---- 3. signing options
SIGN_ARGS=()
if [ -z "${CSC_LINK:-}" ] && [ -z "${CSC_NAME:-}" ]; then
  echo "==> No Apple certificate found: signing ad hoc"
  SIGN_ARGS+=("-c.mac.identity=-" "-c.mac.hardenedRuntime=false")
elif [ -n "${APPLE_ID:-}" ] && [ -n "${APPLE_APP_SPECIFIC_PASSWORD:-}" ] && [ -n "${APPLE_TEAM_ID:-}" ]; then
  echo "==> Signing with your certificate and notarizing"
  SIGN_ARGS+=("-c.mac.notarize=true")
else
  echo "==> Signing with your certificate (not notarizing: APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD and APPLE_TEAM_ID are not all set)"
fi

# ---- 4. the installers
if [ "$ONLY" != "tex" ]; then
  echo "==> Building Thinker"
  npx electron-builder --mac "--$ARCH" ${SIGN_ARGS[@]+"${SIGN_ARGS[@]}"}
fi
if [ "$ONLY" != "thinker" ]; then
  echo "==> Fetching the LaTeX engine for ThinkerTex"
  TECTONIC_TARGET="darwin-$ARCH" node scripts/fetch-tectonic.js
  echo "==> Building ThinkerTex"
  npx electron-builder --mac "--$ARCH" --config electron-builder.thinkertex.json ${SIGN_ARGS[@]+"${SIGN_ARGS[@]}"}
fi

echo "==> Done"
ls -1 dist/*.dmg dist-thinkertex/*.dmg 2>/dev/null || true
