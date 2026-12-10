# Đo độ mượt: bấm nút / máy khác thao tác không được thay các khối lớn, không được chạy lại hiệu ứng.
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767', '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
errs, fails = [], []
def check(cond, msg):
    print(('OK   ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

WATCH = """() => {
  window.__rm = [];
  const big = ['board','matcell','opp','dock','status','hand','resbar','panel','ov','betp','mz'];
  if (window.__mo) window.__mo.disconnect();
  window.__mo = new MutationObserver((ms) => { for (const m of ms) for (const n of m.removedNodes) if (n.nodeType === 1) {
    const c = [...n.classList].find((x) => big.includes(x)) || (n.tagName === 'HEADER' ? 'header' : null);
    if (c) window.__rm.push(c + ':' + (n.dataset.key || ''));
  } });
  window.__mo.observe(document.getElementById('app'), { childList: true, subtree: true });
}"""
REFS = """(sel) => { window.__refs = sel.map((s) => document.querySelector(s)); return window.__refs.map((x) => !!x); }"""
SAME = """(sel) => sel.map((s, i) => document.querySelector(s) === window.__refs[i] && !!window.__refs[i])"""
# hiệu ứng CSS đang chạy trên các khối cố định (nếu bị chạy lại sẽ thấy ở đây)
RUNNING = """() => document.getAnimations().filter((a) => a.constructor.name === 'CSSAnimation' && a.playState === 'running'
  && !a.effect.target.closest('.toast, .ann') && !['pick','hurry','shrink'].includes(a.animationName)).map((a) => a.animationName + '@' + (a.effect.target.className || a.effect.target.tagName))"""

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto('http://127.0.0.1:8767/index.html?sim'); pg.wait_for_timeout(900)
        room = lambda js: pg.evaluate(f"() => {{ const s = window.__sim, r = s.room; {js} }}")

        # --- phòng chờ: bấm sẵn sàng không thay khối phòng chờ
        pg.evaluate(REFS, ['[data-key="lobby"]', 'header'])
        pg.evaluate(WATCH)
        # chặn bot tự sẵn sàng để đo riêng thao tác của mình
        pg.click('[data-act="ready"]'); pg.wait_for_timeout(150)
        st = pg.evaluate(SAME, ['[data-key="lobby"]', 'header'])
        if room("return r.phase") == 'lobby': check(all(st), f'lobby: bấm Sẵn sàng giữ nguyên khối {st}')
        for _ in range(60):
            if room("return r.phase") != 'lobby': break
            pg.wait_for_timeout(200)
        # --- bảng chốt mức của cái (chuyển ngay sang người làm cái, kẻo máy tự chốt mất)
        room("s.setViewer(r.dealer); return 1")
        pg.wait_for_timeout(200)
        if pg.query_selector('.ann'): pg.click('[data-act="annClose"]')
        pg.wait_for_timeout(400)
        sel = ['[data-key="ov-setup"] .panel', '[data-key="board"]', '[data-key="mat"]', 'header']
        pg.evaluate(REFS, sel); pg.evaluate(WATCH)
        for v in ['20000', '5000', '10000']:
            pg.click(f'[data-act="lim"][data-k="min"][data-v="{v}"]'); pg.wait_for_timeout(120)
        for v in ['200000', '500000', '100000']:
            pg.click(f'[data-act="lim"][data-k="max"][data-v="{v}"]'); pg.wait_for_timeout(120)
        check(all(pg.evaluate(SAME, sel)), 'setup: bấm 6 nút mức cược không thay panel/bàn/chiếu/header')
        rm = [x for x in pg.evaluate("() => window.__rm") if 'ov-ann' not in x]  # thông báo đổi cái tự tắt là đúng
        check(not rm, f'setup: không khối nào bị gỡ ra {rm}')
        run = pg.evaluate(RUNNING)
        check(not run, f'setup: không hiệu ứng nào chạy lại sau khi bấm {run}')
        check(pg.evaluate("() => document.querySelector('.lim-row .chip.on').textContent") in ('10k',), 'setup: nút đang chọn đổi đúng')
        pg.click('[data-act="limOk"]'); pg.wait_for_timeout(400)

        # --- đặt cược trong lúc bot thao tác liên tục
        nd = room("return r.round.ids.find((i) => i !== r.dealer)")
        room(f"s.setViewer('{nd}'); return 1"); pg.wait_for_timeout(400)
        sel = ['[data-key="board"]', '[data-key="mat"]', '[data-key="dock-bet"]', '[data-key="st"]', 'header']
        opp_keys = pg.evaluate("() => [...document.querySelectorAll('.opp')].map((e) => e.dataset.key)")
        sel += [f'[data-key="{k}"]' for k in opp_keys]
        pg.evaluate(REFS, sel); pg.evaluate(WATCH)
        v0 = room("return r.version")
        for i in range(3):
            pg.click(f'[data-act="bet"] >> nth={i}'); pg.wait_for_timeout(250)
        pg.wait_for_timeout(1500)
        v1 = room("return r.version")
        same = pg.evaluate(SAME, sel)
        check(all(same), f'bet: qua {v1 - v0} lần đổi trạng thái, bàn/chiếu/ô người chơi/bảng cược giữ nguyên {same}')
        check(pg.evaluate("() => window.__rm.length") == 0, f'bet: không khối nào bị gỡ {pg.evaluate("() => window.__rm")}')
        run = pg.evaluate(RUNNING)
        check(not run, f'bet: không hiệu ứng nào chạy lại {run}')
        # mở / đóng bảng kèo
        pg.click('.opp.pick >> nth=0'); pg.wait_for_timeout(400)
        pg.click('[data-act="sideAmt"][data-v="100000"]'); pg.wait_for_timeout(150)
        check(pg.evaluate("() => document.querySelector('.ov.sheet .panel').getAnimations().length") == 0, 'kèo: đổi mức kèo không chạy lại hiệu ứng mở bảng')
        pg.click('[data-act="close"]'); pg.wait_for_timeout(80)
        closing = pg.evaluate("() => !!document.querySelector('.ov.sheet')")
        pg.wait_for_timeout(300)
        check(closing and not pg.evaluate("() => !!document.querySelector('.ov.sheet')"), 'kèo: bảng trượt xuống rồi mới tắt')

        # --- lật bài, kéo lên chiếu
        for _ in range(80):
            if room("return r.phase") == 'reveal': break
            pg.wait_for_timeout(200)
        pg.wait_for_timeout(2900)
        sel = ['[data-key="board"]', '[data-key="mat"]', '[data-key="hand"]', '[data-key="act"]', 'header']
        pg.evaluate(REFS, sel); pg.evaluate(WATCH)
        pg.click('.hand .card[data-k="1"]'); pg.wait_for_timeout(400)
        check(all(pg.evaluate(SAME, sel)), 'reveal: lật một lá giữ nguyên tay bài, chiếu, nút')
        el = pg.query_selector('.hand .card[data-k="1"]').bounding_box()
        mat = pg.query_selector('.matcell').bounding_box()
        sx, sy = el['x'] + el['width'] / 2, el['y'] + el['height'] / 2
        tx, ty = mat['x'] + mat['width'] / 2, mat['y'] + mat['height'] / 2
        pg.mouse.move(sx, sy); pg.mouse.down()
        for i in range(1, 13):
            pg.mouse.move(sx + (tx - sx) * i / 12, sy + (ty - sy) * i / 12); pg.wait_for_timeout(16)
        pg.mouse.up()
        pg.wait_for_timeout(100)
        mid = pg.screenshot(path='/tmp/smooth-fly.png')
        pg.wait_for_timeout(400)
        me = room("return s.viewer")
        check(room(f"return r.round.shown['{me}'][1]") is True, 'reveal: kéo lá lên chiếu → đã hạ lá đó')
        check(pg.evaluate("() => !!document.querySelector('.mz[data-zone] .card[data-key=\"m1\"]')"), 'reveal: lá nằm trên chiếu đúng chỗ')
        check(all(pg.evaluate(SAME, sel)), 'reveal: sau khi kéo, bàn/chiếu/tay bài vẫn là phần tử cũ')
        rm = [x for x in pg.evaluate("() => window.__rm") if not x.startswith('hand') and 'h1' not in x]
        check(not rm, f'reveal: không khối lớn nào bị gỡ {rm}')
        pg.screenshot(path='/tmp/smooth-after.png')
        # đo thời gian một lần vẽ lại khi trạng thái đổi
        # đổi qua lại góc nhìn giữa hai người: mỗi lần HTML đều khác → đo đúng thời gian morph + đo đạc bố cục
        t = pg.evaluate("""() => { const s = window.__sim, a = s.viewer, b = s.ids().find((i) => i !== a); const t0 = performance.now();
          for (let i = 0; i < 40; i++) { s.setViewer(i % 2 ? a : b); document.body.offsetHeight; } s.setViewer(a); return (performance.now() - t0) / 40; }""")
        check(t < 8, f'vẽ lại trung bình {t:.2f} ms/lần khi màn hình đổi (cần < 8 ms để giữ 60 khung hình/giây)')
        b.close()
finally:
    srv.terminate()
print('lỗi console:', errs)
print('KẾT QUẢ:', 'ĐẠT' if not fails and not errs else f'{len(fails)} lỗi')
