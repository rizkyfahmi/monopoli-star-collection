cd /home/claude/proj
export PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers
python3 tools/rekam/serve.py dist 5199 & SP=$!
sleep 1
python3 tools/rekam/rec.py "$@"
kill $SP

