"""Read-only pilot rehearsal on a fresh private fictional JSON preview. Do not use against personal data."""
import argparse
from hashlib import sha256
from pathlib import Path
import shutil
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=3002)
origin = "http://127.0.0.1:" + str(parser.parse_args().port)
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
    for width in (1280, 390):
        context = browser.new_context(viewport={"width": width, "height": 860}, is_mobile=width == 390,
                                      has_touch=width == 390, service_workers="block")
        external=[]
        def loopback_only(route):
            if urlsplit(route.request.url).netloc == urlsplit(origin).netloc:
                return route.continue_()
            external.append(True)
            return route.abort()
        context.route("**/*", loopback_only)
        page = context.new_page()
        page.goto(origin)
        expect(page.get_by_text("Fictional development", exact=True)).to_be_visible()
        # This script is run inside the freshly seeded, isolated launcher checkout.
        store = Path(".data/relationships.json")
        before = sha256(store.read_bytes()).digest()
        page.get_by_role("link", name="Preview a Granola conversation").click()
        expect(page.get_by_text("Fictional read-only rehearsal.", exact=False)).to_be_visible()
        response = page.reload()
        assert response and "no-store" in response.headers.get("cache-control", "")
        def button(name):
            return page.get_by_role("button", name=name, exact=True)
        button("List meeting headers").click()
        expect(page.get_by_role("radio")).to_have_count(2)
        cookie = next(c for c in context.cookies() if c["name"] == "ra-granola-pilot")
        assert cookie["secure"] and cookie["httpOnly"] and cookie["sameSite"] == "Strict"
        assert "ra-granola-pilot" not in page.evaluate("document.cookie")
        page.get_by_role("radio", name="Earlier workshop meeting", exact=False).check()
        other=context.new_page()
        other.bring_to_front()
        page.evaluate("""() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});
          document.dispatchEvent(new Event('visibilitychange')); delete document.hidden;}""")
        page.bring_to_front()
        other.close()
        expect(page.get_by_role("radio",name="Earlier workshop meeting",exact=False)).to_be_checked()
        expect(button("Read selected meeting")).to_be_disabled()
        page.get_by_label("I am permitted", exact=False).check()
        if width == 1280:
            page.get_by_label("Reveal one short", exact=False).check()
        button("Read selected meeting").focus()
        button("Read selected meeting").press("Enter")
        view = page.get_by_role("region", name="Selected meeting preview")
        expect(view).to_contain_text("Complete available transcript · 4 turns")
        expect(view).to_contain_text("Rowan Vale")
        expect(view).to_contain_text("possible saved encounter")
        expect(page.get_by_role("button", name="Agree and save conversation")).to_have_count(0)
        expect(page.get_by_text("I will send the catalog.", exact=True)).to_have_count(0)
        if width == 1280:
            expect(view.locator("blockquote")).to_have_text("I enjoy making lanterns.")
            button("Hide excerpt").click()
        expect(view.locator("blockquote")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("[localStorage,sessionStorage].every(s=>!JSON.stringify(s).includes('lanterns'))")
        if width == 390:
            # Advance only the browser clock. The owner must lose already-displayed preview data on expiry.
            page.clock.install()
            # The page's timeout was scheduled before installation. Close it and check natural expiry
            # in a fresh rehearsal with the clock active from the initial listing.
            button("Close pilot").click()
            button("List meeting headers").click()
            page.get_by_role("radio",name="Workshop catch-up",exact=False).check()
            page.get_by_label("I am permitted",exact=False).check()
            page.get_by_label("Reveal one short",exact=False).check()
            button("Read selected meeting").click()
            expect(view.locator("blockquote")).to_be_visible()
            page.clock.fast_forward(61_000)
        else:
            button("Close pilot").click()
            button("List meeting headers").click()
            page.get_by_role("radio", name="Workshop catch-up", exact=False).check()
            page.get_by_label("I am permitted", exact=False).check()
            # The browser's active server action is deliberately pending. Closing must reach
            # the private cancellation handler before the queued selection can finish.
            pending = []
            selection_url = origin + "/home/granola"
            page.route(selection_url, lambda route: pending.append(route) if route.request.method == "POST" else route.fallback())
            with page.expect_request(lambda req: req.method == "POST" and req.url == selection_url):
                button("Read selected meeting").click()
            with page.expect_response(lambda res: res.url == selection_url + "/cancel") as canceled:
                button("Close pilot").click()
            assert canceled.value.status == 204
            assert len(pending) == 1
            with page.expect_response(lambda res: res.url == selection_url and res.request.method == "POST"):
                pending[0].continue_()
            page.unroute(selection_url)
        expect(view).to_have_count(0)
        page.reload()
        expect(page.get_by_role("radio")).to_have_count(0)
        expect(page.get_by_role("region", name="Selected meeting preview")).to_have_count(0)
        assert before == sha256(store.read_bytes()).digest()
        assert not external
        print(f"PASS read-only pilot, cookie round trip, explicit selection, duplicate, excerpt and identical store at {width}px", flush=True)
        context.close()
    browser.close()
