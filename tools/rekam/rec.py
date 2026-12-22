import sys, os, time, json, subprocess, shutil
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:5199'
END_PHASES = {'GAME_OVER', 'FINISHED', 'RESULT', 'RESULTS', 'WINNER'}

def record(slug, players, seed, skill, out_mp4, seconds=30, fps=20, w=640, h=360, quality=70, log=True):
    frames = f'/tmp/frames_{slug}_{seed}'
    shutil.rmtree(frames, ignore_errors=True); os.makedirs(frames)
    total = int(seconds * fps)
    step = 1000.0 / fps
    t0 = time.time()
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1)
        ctx.add_init_script(f"localStorage.setItem('star-collection:players','{players}');")
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)[:200]))
        page.clock.install(time=0)
        cur_seed = seed
        def open_game():
            page.goto(f'{BASE}/game/{slug}?bot={cur_seed}&skill={skill}', wait_until='load')
            page.wait_for_selector('canvas', timeout=15000)
        open_game()
        ended_since = None
        prev = 0
        restarts = 0
        for i in range(total):
            target = round((i + 1) * step)
            page.clock.run_for(target - prev); prev = target
            if i % 6 == 0:
                st = page.evaluate('window.__botStatus || null')
                if st and st.get('phase') in END_PHASES:
                    if ended_since is None: ended_since = i
                    elif i - ended_since > fps * 2.5:
                        cur_seed += 101; restarts += 1; ended_since = None
                        open_game()
                else:
                    ended_since = None
            page.screenshot(path=f'{frames}/f{i:05d}.jpg', type='jpeg', quality=quality)
        b.close()
    el = time.time() - t0
    subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate',str(fps),'-i',f'{frames}/f%05d.jpg',
                    '-c:v','libx264','-preset','veryfast','-crf','27','-pix_fmt','yuv420p','-movflags','+faststart',out_mp4], check=True)
    shutil.rmtree(frames, ignore_errors=True)
    return {'slug': slug, 'seed': seed, 'secs': round(el,1), 'restarts': restarts, 'errors': errors[:3]}

if __name__ == '__main__':
    slug, players, seed, skill, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
    seconds = float(sys.argv[6]) if len(sys.argv) > 6 else 30
    print(json.dumps(record(slug, players, seed, skill, out, seconds)))
