# Kiểm tra chat: bong bóng đúng chỗ, tin dài không vỡ giao diện, chưa đọc, khung chat không mất chữ đang gõ khi ván cập nhật.
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/chat'
os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8768', '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
errs, fails = [], []
def check(cond, msg):
    print(('OK   ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)
LONG = 'Ê mấy ông ơi tối nay đánh tới mấy giờ, mai tôi phải đi làm sớm lắm nên chắc chỉ chơi tới 11h thôi nhé'
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto('http://127.0.0.1:8768/index.html?sim'); pg.wait_for_timeout(900)
        room = lambda js: pg.evaluate(f"() => {{ const s = window.__sim, r = s.room; {js} }}")
        # phòng chờ: chat có trên thanh đầu, dòng trạng thái có nút Sẵn sàng
        pg.click('[data-act="chat"]'); pg.wait_for_timeout(400)
        check(pg.evaluate("() => document.querySelector('.chat-status').textContent.includes('Phòng chờ')"), 'phòng chờ: khung chat có dòng trạng thái phòng chờ')
        pg.screenshot(path=f'{OUT}/1-lobby-chat.png')
        pg.click('.chat-status [data-act="ready"]'); pg.wait_for_timeout(300)
        check(pg.evaluate("() => document.querySelector('.chat-status').textContent.includes('Sẵn sàng')"), 'phòng chờ: bấm Sẵn sàng ngay trong khung chat')
        pg.click('#chatLayer .ov', position={'x': 200, 'y': 40}); pg.wait_for_timeout(350)
        for _ in range(60):
            if room("return r.phase") != 'lobby': break
            pg.wait_for_timeout(100)
        # tự chốt mức (nếu mình là cái) rồi xem là một nhà con
        pg.wait_for_timeout(200)
        room("if (r.phase === 'setup') r.setLimits(r.dealer, 10000, 200000, Date.now()); const nd = r.round.ids.find((i) => i !== r.dealer); s.setViewer(nd); return 1")
        pg.wait_for_timeout(300)
        if pg.query_selector('.ann'): pg.click('[data-act="annClose"]')
        pg.wait_for_timeout(300)
        # 3 người khác nói, có tin dài + emoji
        others = room("return r.round.ids.filter((i) => i !== s.viewer)")
        room(f"s.say('{others[0]}', {LONG!r}); s.say('{others[1]}', '😂'); s.say('{others[2]}', 'Gạ không?'); return 1")
        pg.wait_for_timeout(450)
        pg.screenshot(path=f'{OUT}/2-bubbles.png')
        n = pg.evaluate("() => document.querySelectorAll('.opp .bub').length")
        check(n == 3, f'bong bóng hiện trên 3 ô người gửi ({n})')
        badge = pg.evaluate("() => (document.querySelector('.chat-btn .n') || {}).textContent")
        check(badge == '3', f'nút chat báo 3 tin chưa đọc ({badge})')
        # bong bóng nằm trong màn hình, không tràn ngang
        over = pg.evaluate("() => [...document.querySelectorAll('.bub')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).length")
        check(over == 0, 'bong bóng không tràn ra ngoài màn hình')
        # bong bóng không chạy lại hiệu ứng khi ván cập nhật
        pg.evaluate("() => { window.__b = document.querySelector('.opp .bub'); }")
        pg.click('[data-act="bet"] >> nth=1'); pg.wait_for_timeout(700)
        check(pg.evaluate("() => document.querySelector('.opp .bub') === window.__b && window.__b.getAnimations().some((a) => a.animationName === 'bubOut' && a.currentTime > 600)"), 'bong bóng giữ nguyên khi đặt cược / máy khác thao tác (không nháy lại)')
        # mở chat: thấy tin, dòng trạng thái theo ván
        pg.click('[data-act="chat"]'); pg.wait_for_timeout(450)
        check(pg.evaluate("() => document.querySelectorAll('.msg').length") == 3, 'khung chat có đủ 3 tin')
        check(pg.evaluate("() => !document.querySelector('.chat-btn .n')"), 'mở chat thì hết số chưa đọc')
        pg.screenshot(path=f'{OUT}/3-sheet.png')
        # gõ dở dang trong lúc ván cập nhật → chữ còn nguyên, bàn phím (focus) còn
        pg.fill('.chat-input input', 'đang gõ dở')
        pg.focus('.chat-input input')
        pg.wait_for_timeout(1500)
        check(pg.evaluate("() => document.querySelector('.chat-input input').value") == 'đang gõ dở', 'chữ đang gõ không mất khi ván cập nhật')
        check(pg.evaluate("() => document.activeElement && document.activeElement.name === 't'"), 'ô gõ vẫn giữ con trỏ')
        pg.fill('.chat-input input', LONG + LONG)
        pg.press('.chat-input input', 'Enter'); pg.wait_for_timeout(300)
        last = pg.evaluate("() => [...document.querySelectorAll('.msg.me .tx')].pop().textContent.length")
        check(last <= 120, f'tin quá dài bị cắt còn tối đa 120 ký tự ({last})')
        # câu nói nhanh: đóng khung chat, bong bóng hiện chỗ mình
        pg.click('.ph >> nth=0'); pg.wait_for_timeout(450)
        check(pg.evaluate("() => !document.querySelector('#chatLayer .ov') && !!document.querySelector('.mebub .bub')"), 'câu nói nhanh: đóng khung chat, bong bóng hiện chỗ mình')
        pg.screenshot(path=f'{OUT}/4-mine.png')
        # lúc lật bài: khung chat báo đỏ + nút Về bàn
        for _ in range(100):
            if room("return r.phase") == 'reveal': break
            pg.wait_for_timeout(200)
        pg.wait_for_timeout(2600)
        pg.click('[data-act="chat"]'); pg.wait_for_timeout(450)
        check(pg.evaluate("() => document.querySelector('.chat-status').classList.contains('mine')"), 'lật bài: dòng trạng thái trong khung chat sáng đỏ')
        pg.screenshot(path=f'{OUT}/5-sheet-reveal.png')
        pg.click('.chat-status [data-act="closeChat"]'); pg.wait_for_timeout(350)
        check(not pg.evaluate("() => !!document.querySelector('#chatLayer .ov')"), 'nút Về bàn đóng khung chat')
        # bong bóng hết hạn thì tự biến mất
        pg.wait_for_timeout(5500)
        check(pg.evaluate("() => document.querySelectorAll('.bub').length") == 0, 'bong bóng tự tắt sau vài giây')
        b.close()
finally:
    srv.terminate()
print('lỗi console:', errs)
print('KẾT QUẢ:', 'ĐẠT' if not fails and not errs else f'{len(fails)} lỗi')
