import subprocess, time, sys, os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=False)
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://127.0.0.1:8765/index.html?sim')
        pg.wait_for_timeout(1200)
        shot = lambda n: pg.screenshot(path=f'{OUT}/{n}.png')
        shot('01-lobby')
        pg.click('[data-act="ready"]')
        # bot sẵn sàng ngẫu nhiên → đợi bắt đầu
        for _ in range(60):
            if pg.evaluate("() => window.__sim.room.phase") != 'lobby': break
            pg.wait_for_timeout(100)
        dealer = pg.evaluate("() => window.__sim.room.name(window.__sim.room.dealer)")
        if pg.evaluate("() => window.__sim.viewer !== window.__sim.room.dealer"):
            shot('02-announce')
            pg.evaluate("() => window.__sim.setViewer(window.__sim.room.dealer)")
        pg.wait_for_timeout(300)
        if pg.query_selector('.ann'):
            if not os.path.exists(f'{OUT}/02-announce.png'): shot('02-announce')
            pg.click('[data-act="annClose"]')
        pg.wait_for_timeout(300)
        shot('03-setup-dealer')
        pg.click('[data-act="lim"][data-k="max"][data-v="200000"]')
        pg.wait_for_timeout(200)
        shot('04-setup-picked')
        pg.click('[data-act="limOk"]')
        pg.wait_for_timeout(300)
        # chuyển sang một nhà con
        btns = pg.query_selector_all('[data-act="simView"]')
        for bt in btns:
            if bt.inner_text().strip() != dealer:
                bt.click(); break
        pg.wait_for_timeout(300)
        pg.click('[data-act="bet"] >> nth=2')
        pg.wait_for_timeout(300)
        shot('05-bet')
        pg.click('.opp.pick >> nth=0')
        pg.wait_for_timeout(400)
        shot('06-side-sheet')
        pg.click('[data-act="sideSend"]')
        pg.wait_for_timeout(300)
        # đợi chia bài
        for _ in range(80):
            if pg.query_selector('.hand .card'): break
            pg.wait_for_timeout(200)
        pg.wait_for_timeout(900)
        shot('07-dealing')
        pg.wait_for_timeout(1800)
        shot('08-facedown')
        pg.click('.hand .card[data-k="0"]')
        pg.wait_for_timeout(500)
        shot('09-flip-one')
        # kéo lá 0 lên chiếu
        el = pg.query_selector('.hand .card[data-k="0"]').bounding_box()
        mat = pg.query_selector('.matcell').bounding_box()
        pg.mouse.move(el['x'] + el['width'] / 2, el['y'] + el['height'] / 2)
        pg.mouse.down()
        for i in range(1, 11):
            pg.mouse.move(el['x'] + el['width'] / 2 + (mat['x'] + mat['width'] / 2 - el['x'] - el['width'] / 2) * i / 10,
                          el['y'] + el['height'] / 2 + (mat['y'] + mat['height'] / 2 - el['y'] - el['height'] / 2) * i / 10)
            pg.wait_for_timeout(20)
        shot('10-dragging')
        pg.mouse.up()
        pg.wait_for_timeout(600)
        shot('11-on-mat')
        pg.click('[data-act="peekAll"]')
        pg.wait_for_timeout(600)
        shot('12-peek-all')
        for _ in range(80):
            if pg.query_selector('.resbar'): break
            pg.wait_for_timeout(200)
        pg.wait_for_timeout(700)
        shot('13-result')
        pg.click('[data-act="ledger"] >> nth=0')
        pg.wait_for_timeout(400)
        shot('14-ledger')
        pg.click('[data-act="close"]')
        # thêm người cho đủ 7 để xem bố cục đông
        for _ in range(3):
            pg.click('[data-act="simAdd"]'); pg.wait_for_timeout(100)
        for _ in range(100):
            if pg.query_selector('.hand .card') and pg.query_selector_all('.opp .mini'):
                if len(pg.query_selector_all('.opp')) >= 6: break
            pg.wait_for_timeout(200)
        pg.wait_for_timeout(2800)
        shot('15-seven')
        b.close()
finally:
    srv.terminate()
print('errors:', errs)
