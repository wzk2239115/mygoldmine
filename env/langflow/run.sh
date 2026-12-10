#!/usr/bin/env bash
set -euo pipefail
docker run --rm -it --network "${NETWORK:-none}" \
  --cap-drop ALL --security-opt no-new-privileges --pids-limit 1024 \
  --memory 8g --cpus 4 \
  --mount type=bind,src="/Users/wzk/Desktop/mygoldmine/targets/langflow",dst=/source-ro,readonly \
  --entrypoint /bin/bash "mygoldmine/env:langflow-0134485" "$@"
