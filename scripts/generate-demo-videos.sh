#!/usr/bin/env bash
set -euo pipefail
python3 "$(dirname "$0")/generate_demo_videos.py" public/demo
