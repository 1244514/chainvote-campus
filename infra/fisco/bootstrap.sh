#!/usr/bin/env bash
# Linux / WSL2 Ubuntu; official Air, four non-SM PBFT nodes. No ETH faucet.
set -euo pipefail
task_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
task_data="${task_root}/runtime"
task_version=v3.16.4
# v3.16.0's official assets omit Linux x86_64. Use the verified v3.16.4
# node with the existing official v3.16.0 Air builder (-e skips its downloader).
for cmd in curl python3 openssl tar; do command -v "$cmd" >/dev/null || { echo "Missing: $cmd"; exit 1; }; done
mkdir -p "$task_data"
cd "$task_data"
if [[ -d nodes ]]; then
  echo 'Existing nodes found; leaving data unchanged. Restart with runtime/nodes/127.0.0.1/start_all.sh.'
  exit 0
fi
if [[ ! -s build_chain.sh ]]; then
  curl --fail --location --retry 3 --connect-timeout 15 --max-time 180 --proto '=https' --tlsv1.2 \
    https://github.com/FISCO-BCOS/FISCO-BCOS/releases/download/v3.16.0/build_chain.sh \
    --output build_chain.sh.part
  bash -n build_chain.sh.part
  mv build_chain.sh.part build_chain.sh
fi
# The upstream downloader does not use curl --fail and may save a 9-byte
# "Not Found" response as a .tar.gz. Download/validate first and pass -e.
case "$(uname -m)" in
  x86_64) task_arch=x86_64; task_sha256=7015851c8e7eab3b05a882cfdd71d18567f69bb2b7b79f68205c0b77d8b9d18c ;;
  aarch64) task_arch=aarch64; task_sha256=b9dc00534589bca579bf18b8dbbb5fea5bb96d066fe18ee87619beffc2a6baa3 ;;
  *) echo 'Unsupported architecture. Use an official matching BCOS binary.'; exit 1 ;;
esac
mkdir -p bin
task_binary="${FISCO_BINARY:-${task_data}/bin/fisco-bcos}"
if [[ ! -f "$task_binary" ]]; then
  task_package="fisco-bcos-linux-${task_arch}.tar.gz"
  task_archive="${task_data}/bin/${task_version}-${task_package}"
  task_downloaded=false
  # Both locations come from the official build_chain.sh. No third-party proxy.
  for task_url in \
    "https://github.com/FISCO-BCOS/FISCO-BCOS/releases/download/${task_version}/${task_package}"; do
    echo "Downloading node: ${task_url}"
    if curl --fail --location --retry 2 --connect-timeout 15 --max-time 600 \
      --proto '=https' --tlsv1.2 --output "${task_archive}.part" "$task_url" \
      && tar -tzf "${task_archive}.part" >/dev/null; then
      task_actual_sha256="$(python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "${task_archive}.part")"
      if [[ "$task_actual_sha256" != "$task_sha256" ]]; then
        echo 'SHA-256 mismatch. Refusing to extract or execute this download.'
        exit 1
      fi
      mv "${task_archive}.part" "$task_archive"
      task_downloaded=true
      break
    fi
    echo 'Official download unavailable or invalid archive.'
  done
  if [[ "$task_downloaded" != true ]]; then
    echo 'No valid official archive received. No nodes were started.'
    echo 'Download the matching binary from the official release, then rerun with FISCO_BINARY=/absolute/path/to/fisco-bcos.'
    exit 1
  fi
  # Extract only the executable; do not trust arbitrary paths in an archive.
  python3 - "$task_archive" "$task_binary" <<'PY'
import pathlib, sys, tarfile
archive, target = sys.argv[1:]
with tarfile.open(archive, 'r:gz') as t:
    matches = [m for m in t.getmembers() if m.isfile() and pathlib.PurePosixPath(m.name).name == 'fisco-bcos']
    if len(matches) != 1:
        raise SystemExit('Archive must contain exactly one fisco-bcos executable')
    with t.extractfile(matches[0]) as source:
        data = source.read()
    if not data.startswith(b'\x7fELF'):
        raise SystemExit('Not a Linux ELF executable')
    pathlib.Path(target).write_bytes(data)
PY
fi
chmod u+x "$task_binary"
"$task_binary" --version
bash build_chain.sh -v "$task_version" -l 127.0.0.1:4 -p 30300,20200 -o nodes -e "$task_binary"
python3 - <<'PY'
import configparser
from pathlib import Path
for i in range(4):
    d=Path('nodes/127.0.0.1')/f'node{i}'
    ini=d/'config.ini'
    c=configparser.ConfigParser(interpolation=None,inline_comment_prefixes=(';', '#'),strict=False)
    c.read(ini)
    if not c.has_section('web3_rpc'): c.add_section('web3_rpc')
    c['web3_rpc'].update({'enable':'true','listen_ip':'127.0.0.1','listen_port':str(18545+i),'thread_count':'4',
      'enable_cors':'true','cors_allow_credentials':'false',
      # BCOS 3.16.4 emits this value literally, rather than selecting from a list.
      # Access-Control-Allow-Origin must contain one origin, never comma-separated origins.
      'cors_allowed_origins':'http://127.0.0.1:5174',
      'cors_allowed_methods':'POST,OPTIONS','cors_allowed_headers':'Content-Type'})
    with ini.open('w') as f: c.write(f)
    genesis=d/'config.genesis'
    g=configparser.ConfigParser(interpolation=None,inline_comment_prefixes=(';', '#'),strict=False)
    g.read(genesis)
    if not g.has_section('web3'): g.add_section('web3')
    g['web3']['chain_id']='20200'
    with genesis.open('w') as f: g.write(f)
PY
bash nodes/127.0.0.1/start_all.sh
echo 'Configure balance features and account quotas with the official console before deploying.'
echo 'Web3: http://127.0.0.1:18545 through :18548; chain ID 20200.'
