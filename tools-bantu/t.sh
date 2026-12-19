#!/bin/bash
# usage: t.sh slug players seed skill secs [frames]
cd /home/claude/proj
export PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
npx vite build >/dev/null 2>&1 || { echo BUILD FAIL; exit 1; }
python3 tools/rekam/serve.py dist 5199 & SP=$!
sleep 1
python3 tools/rekam/rec.py $1 $2 $3 $4 /home/claude/out/test_$1.mp4 $5
kill $SP
N=${6:-8}
SECS=$5
ffmpeg -y -loglevel error -i /home/claude/out/test_$1.mp4 -vf "fps=$N/$SECS,scale=320:-1,tile=4x$(( (N+3)/4 ))" -frames:v 1 /home/claude/out/test_$1.png

