#!/bin/bash
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "O StareLore Studio precisa do Node.js: https://nodejs.org"; read -r; exit 1; }
node scripts/estudio.mjs || read -r
