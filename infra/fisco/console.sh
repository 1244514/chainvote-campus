#!/usr/bin/env bash
# Start the official console against the existing local FISCO chain.
# Does not create another chain or modify a browser wallet.
set -euo pipefail
task_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
task_runtime="${task_root}/runtime"
task_nodes="${task_runtime}/nodes/127.0.0.1"
if ! command -v java >/dev/null; then
  echo 'Java runtime is required. On Ubuntu run: apt-get install -y --no-install-recommends openjdk-11-jre-headless'
  exit 1
fi
[[ -f "${task_nodes}/sdk/sdk.crt" ]] || { echo 'Node SDK certificate not found. Start the chain first.'; exit 1; }
cd "$task_runtime"
if [[ ! -f console/start.sh ]]; then
  echo 'Downloading official console v3.7.0 (~152 MB). This can take several minutes.'
  task_archive="${task_runtime}/console-v3.7.0.tar.gz"
  if ! tar -tzf "$task_archive" >/dev/null 2>&1; then
    task_downloaded=false
    # These two URLs are listed by the official v3.7.0 download_console.sh.
    # Separate partial files prevent mixing bytes when switching origins.
    for task_source in cdn github; do
      if [[ "$task_source" == cdn ]]; then
        task_url=https://osp-1257653870.cos.ap-guangzhou.myqcloud.com/FISCO-BCOS/console/releases/v3.7.0/console.tar.gz
        task_partial="${task_archive}.cdn.part"
      else
        task_url=https://github.com/FISCO-BCOS/console/releases/download/v3.7.0/console.tar.gz
        task_partial="${task_archive}.part"
      fi
      echo "Source: ${task_source}; partial downloads are retained."
      if tar -tzf "$task_partial" >/dev/null 2>&1 || \
        { curl --fail --location --continue-at - --retry 2 --connect-timeout 15 --max-time 3600 \
          --proto '=https' --tlsv1.2 "$task_url" --output "$task_partial" \
          && tar -tzf "$task_partial" >/dev/null; }; then
        mv "$task_partial" "$task_archive"
        task_downloaded=true
        break
      fi
      echo 'This source did not complete. Keeping its partial file and trying the other official source.'
    done
    if [[ "$task_downloaded" != true ]]; then
      echo 'Download incomplete. Rerun this script to resume; do not delete the .part files.'
      exit 1
    fi
  fi
  tar -xzf "$task_archive" --no-same-owner
fi
[[ -f console/start.sh ]] || { echo 'Console archive layout unexpected; no configuration changed.'; exit 1; }
# Java 11's wildcard classpath lookup can fail when a non-ASCII working
# directory is combined with an unavailable locale. Keep the downloaded copy,
# but run the console in WSL's Linux filesystem with a predictable locale.
task_console="${CHAINVOTE_CONSOLE_DIR:-${HOME}/chainvote-fisco-console}"
mkdir -p "$task_console"
chmod 700 "$task_console"
if [[ ! -f "${task_console}/apps/console.jar" ]]; then
  echo "Preparing local console in ${task_console} (no download)."
  cp -a "${task_runtime}/console/." "$task_console/"
fi
cd "$task_console"
python3 - <<'PY'
from zipfile import ZipFile
with ZipFile('apps/console.jar') as z:
    if 'console/Console.class' not in z.namelist():
        raise SystemExit('Console main class missing from local jar')
PY
if [[ ! -f conf/config.toml ]]; then
  cp conf/config-example.toml conf/config.toml
fi
# Allow a targeted connection when diagnosing a single unresponsive RPC node.
# This changes only this console's endpoint, never the chain or TLS settings.
task_rpc_port="${FISCO_CONSOLE_RPC_PORT:-}"
if [[ -n "$task_rpc_port" ]]; then
  case "$task_rpc_port" in 20200|20201|20202|20203) ;; *) echo 'FISCO_CONSOLE_RPC_PORT must be 20200, 20201, 20202 or 20203'; exit 1 ;; esac
  python3 - "$task_rpc_port" <<'PY'
from pathlib import Path
import re, sys
p = Path('conf/config.toml')
text = p.read_text()
text, count = re.subn(r'(?m)^\s*peers\s*=.*$', 'peers=["127.0.0.1:' + sys.argv[1] + '"]', text)
if count != 1:
    raise SystemExit('Expected one console peers setting; no configuration changed')
p.write_text(text)
PY
fi
# Certificates stay on this machine. Never print key contents.
cp "${task_nodes}/sdk/ca.crt" conf/ca.crt
cp "${task_nodes}/sdk/sdk.crt" conf/sdk.crt
cp "${task_nodes}/sdk/sdk.key" conf/sdk.key
task_admin="$(python3 - "${task_nodes}/node0/config.genesis" <<'PY'
import configparser, sys
c=configparser.ConfigParser(interpolation=None,inline_comment_prefixes=(';', '#'),strict=False)
c.read(sys.argv[1])
print(c['executor']['auth_admin_account'].strip())
PY
)"
task_pem="${task_runtime}/nodes/ca/accounts/${task_admin}.pem"
[[ -f "$task_pem" ]] || { echo 'Existing chain administrator account file not found.'; exit 1; }
mkdir -p accounts/ecdsa
chmod 700 accounts accounts/ecdsa
task_local_pem="${task_console}/accounts/ecdsa/${task_admin}.pem"
cp "$task_pem" "$task_local_pem"
chmod 600 "$task_local_pem" conf/sdk.key
echo "Starting group0 with existing chain administrator: ${task_admin}"
echo "The console uses native TLS RPC${task_rpc_port:+ at 127.0.0.1:${task_rpc_port}}, not the Web3 port 18545."
echo 'First enter: getCurrentAccount'
export LANG=C.UTF-8
export LC_ALL=C.UTF-8
exec java -Dfile.encoding=UTF-8 -cp 'apps/*:conf/:lib/*:classes/:accounts/' console.Console group0 -pem "$task_local_pem"
