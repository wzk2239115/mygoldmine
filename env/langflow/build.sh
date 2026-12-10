#!/usr/bin/env bash
set -euo pipefail
NET_ARG=()
    [ "default" != "default" ] && NET_ARG=(--network "default")
    docker build "" -f "/Users/wzk/Desktop/mygoldmine/env/langflow/Dockerfile" -t "mygoldmine/env:langflow-0134485" "/Users/wzk/Desktop/mygoldmine/targets/langflow"
