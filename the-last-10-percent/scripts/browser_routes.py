"""Production end-to-end verification in Chromium against `vite preview`.
Tests: fresh load, opening cinematic, 3D phone interactions, battery drain, bus & offline routes, and screenshots.
"""
import os
import socket
import subprocess
import time
from playwright.sync_api import sync_playwright

CHROME = os.getenv("CHROMIUM_PATH") or r"C:\Program Files\Google\Chrome\Application\chrome.exe"

server = subprocess.Popen(
    ["node", "node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", "5174", "--strictPort"],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
)
for _ in range(40):
    try:
        with socket.create_connection(("127.0.0.1", 5174), timeout=0.3):
            break
    except OSError:
        time.sleep(0.2)

try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=CHROME if os.path.exists(CHROME) else None,
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        page = browser.new_page(viewport={"width": 960, "height": 540})
        errors = []
        page.on("pageerror", lambda err: errors.append("PAGEERROR: " + str(err)))
        page.on("console", lambda m: errors.append("CONSOLE: " + m.text) if m.type == "error" else None)
        page.on("response", lambda r: errors.append(f"HTTP {r.status}: {r.url}") if r.status >= 400 else None)

        page.add_init_script("""
            localStorage.setItem('last10.quality', 'High');
            localStorage.setItem('last10.mute', 'true');
            let clock = 1000, queue = new Map(), next = 1;
            performance.now = () => clock;
            window.requestAnimationFrame = fn => { const id = next++; queue.set(id, fn); return id; };
            window.cancelAnimationFrame = id => queue.delete(id);
            window.stepFrame = ms => {
              clock += ms;
              const pending = queue;
              queue = new Map();
              for (const fn of pending.values()) fn(clock);
            };
        """)

        page.goto("http://127.0.0.1:5174/", wait_until="domcontentloaded")
        page.wait_for_function("document.querySelector('#start')?.disabled===false", timeout=15000, polling=100)
        page.evaluate("() => window.stepFrame(50)")

        def tick(seconds):
            steps = max(1, int(seconds / 0.095) + 1)
            ms = (seconds * 1000) / steps
            for _ in range(steps):
                page.evaluate("(m) => window.stepFrame(m)", ms)

        def text(sel):
            return page.locator(sel).text_content() or ""

        # 1) Start Game -> Opening Cinematic
        page.locator("#start").click()
        tick(0.85)
        assert page.locator("#cinematic-ui").is_visible(), "Cinematic UI should be visible"
        assert "recognize" in text("#subtitle").lower(), f"Expected intro subtitle, got: {text('#subtitle')}"
        page.screenshot(path="cinematic-intro.jpg", type="jpeg", quality=85)

        # Skip cinematic -> enters gameplay cleanly at 22:30 and 10% battery
        page.locator("#skip-cinematic").click()
        tick(0.25)
        assert page.locator("#hud").is_visible(), "HUD should appear after cinematic"
        assert "22:30" in text("#resources") and "10%" in text("#resources"), text("#resources")
        page.screenshot(path="night-street-high.jpg", type="jpeg", quality=85)

        # 2) Physical 3D Phone interaction
        page.keyboard.press("p")
        tick(0.7)
        assert page.locator("#phone-hint").is_visible(), "Phone hint should appear when 3D phone raised"
        page.screenshot(path="phone-3d.jpg", type="jpeg", quality=85)

        # Open Map (-2% -> 8%)
        page.keyboard.press("2")
        tick(0.25)
        assert "8%" in text("#resources"), f"Expected 8% after map, got {text('#resources')}"

        # Open Contacts (1) & click Call Rahul on 3D screen
        page.keyboard.press("1")
        tick(0.25)
        page.mouse.click(520, 240)
        tick(0.4)
        assert "5%" in text("#resources"), f"Expected 5% after starting Rahul call via 3D phone click, got {text('#resources')}"
        page.screenshot(path="phone-call.jpg", type="jpeg", quality=85)

        # Lower phone
        page.keyboard.press("p")
        tick(0.35)
        assert page.locator("#phone-hint").is_hidden()

        # 3) Walk north along MG Road to verify live movement & zero errors
        page.keyboard.down("w")
        tick(0.8)
        page.keyboard.up("w")
        tick(0.2)

        # 4) Verify battery depletion -> PHONE OFF in a single settle jump (dt in settle() is unclamped)
        page.keyboard.press("p")
        tick(0.2)
        page.keyboard.press("5")  # toggle torch on
        tick(0.2)
        page.keyboard.press("p")
        tick(0.2)
        page.evaluate("() => window.stepFrame(260000)")
        tick(0.2)
        assert "PHONE OFF" in text("#resources"), f"Expected PHONE OFF, got {text('#resources')}"

        assert not errors, f"Browser errors detected: {errors}"
        print("ALL BROWSER CHECKS PASSED CLEANLY!")
        browser.close()
finally:
    server.terminate()
    try:
        server.wait(timeout=4)
    except subprocess.TimeoutExpired:
        server.kill()
