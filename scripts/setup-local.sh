#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

multilingual=0
if [[ ${1:-} == --multilingual ]]; then
  multilingual=1
  shift
fi
if [[ $# -gt 0 && ${1:-} == --help ]]; then
  printf 'Usage: bash scripts/setup-local.sh [--multilingual] [--artifact-dir DIRECTORY] [--archive] [--indic]\n'
  exit
fi

npm ci
if [[ ! -x .venv/bin/python ]]; then
  python3.12 -m venv --without-pip .venv
fi
if ! .venv/bin/python -m pip --version >/dev/null 2>&1; then
  if ! .venv/bin/python -m ensurepip --upgrade; then
    bootstrap="$(mktemp -d)"
    trap 'rm -rf "$bootstrap"' EXIT
    wheel="$bootstrap/pip-26.3-py3-none-any.whl"
    curl --fail --location --retry 3 'https://files.pythonhosted.org/packages/07/25/ee8c38ae72d66b844ce8eb9711ba905dba21ca1a8a0c960057c41cd23337/pip-26.3-py3-none-any.whl' -o "$wheel"
    printf '%s  %s\n' 'f3b60b20ffaadd4415ed7957212a38ac63fa4c5fa375bd0f4a797777940fad13' "$wheel" | sha256sum --check
    PYTHONPATH="$wheel" .venv/bin/python -m pip install --no-index "$wheel"
  fi
fi
.venv/bin/python -m pip install -c backend/requirements-lock.txt -r backend/requirements.txt
if [[ $multilingual == 1 ]]; then
  .venv/bin/python -m pip install -c backend/requirements-lock.txt -r backend/requirements-multilingual.txt
fi
.venv/bin/python -m pip check
if [[ $# -gt 0 ]]; then
  .venv/bin/python -m backend.release_assets "$@"
fi
