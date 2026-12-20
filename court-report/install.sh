#!/bin/bash
# Run from the unpacked release. No local Python, npm, or cloud login needed.
set -euo pipefail
umask 077
cd -P -- "$(dirname -- "$0")"
mode=${1:---check-only}
case "$mode" in
  --check-only|--publish|--verify) ;;
  *) echo 'Usage: bash install.sh [--check-only|--publish|--verify]' >&2; exit 2 ;;
esac
[[ $# -le 1 && -s host_install.py && -s release-manifest.json ]] || {
  echo 'Keep install.sh, host_install.py and release-manifest.json together in the unpacked folder.' >&2
  exit 2
}
# Pass the manifest as data. SSH reads its own passphrase prompt from the terminal.
encoded=$(base64 < release-manifest.json | tr -d '\r\n')
[[ $encoded =~ ^[a-zA-Z0-9+/]+={0,2}$ && ${#encoded} -le 131072 ]] || exit 2
log=$(mktemp "$HOME/kapukai-court-report.XXXXXXXX")
printf 'Mode %s   •   Local log %s\n' "$mode" "$log"
if ! {
  cat host_install.py
  printf '\nrun_encoded("%s","%s")\n' "$encoded" "$mode"
} | /usr/bin/ssh -T -o StrictHostKeyChecking=yes -o UpdateHostKeys=no \
  -o ForwardAgent=no -o ClearAllForwardings=yes -o ConnectTimeout=15 \
  -o ServerAliveInterval=15 -o ServerAliveCountMax=4 \
  root@195.246.230.42 'python3 -I -B -u -' | tee "$log"; then
  echo 'No verified release. Check the message above. If the connection dropped, use --verify to check before retrying.' >&2
  exit 1
fi
grep -q '^PASS ' "$log" || { echo 'No completion receipt. Run --verify to check the destination.' >&2; exit 1; }
