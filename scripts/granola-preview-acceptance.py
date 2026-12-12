"""Exercise the pinned, loopback fictional Granola flow at desktop and phone widths."""
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright
import shutil
import argparse

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--port", type=int, default=3002)
parser.add_argument("--personal-import", action="store_true", help="Exercise the explicitly activated fictional personal import rehearsal")
args = parser.parse_args()
origin = "http://127.0.0.1:" + str(args.port)

def visit_another_tab(context, page):
    other = context.new_page()
    other.goto("about:blank")
    other.bring_to_front()
    # Headless Chromium can keep both pages visible. Exercise the hidden event too.
    page.evaluate("""() => {
      Object.defineProperty(document, 'hidden', {configurable:true, value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    }""")
    page.bring_to_front()
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    other.close()

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
    for width in (1280, 390):
        context = browser.new_context(viewport={"width": width, "height": 850}, is_mobile=width == 390,
                                      has_touch=width == 390, service_workers="block")
        context.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).hostname == "127.0.0.1" else route.abort())
        page = context.new_page()
        page.set_default_timeout(25000)
        page.goto(origin)
        expect(page.get_by_text("Fictional development", exact=True)).to_be_visible()
        box = page.locator(".ra-composer textarea:visible")
        if width == 1280:
            page.get_by_role("link", name="Settings", exact=True).click()
            link = page.get_by_role("link", name="Import a Granola conversation")
            link.focus()
            link.press("Enter")
        else:
            box.fill("Import a Granola conversation")
            box.press("Enter")
        expect(page.get_by_text("Fictional Granola connection", exact=False)).to_be_visible()
        def button(label):
            return page.get_by_role("button", name=label, exact=True)
        if args.personal_import:
            if width==1280:
                page.clock.install()
            cutoff=page.get_by_label("Created before")
            cutoff.fill("2025-05-01")
            button("List meetings").click()
            expect(button("Spring studio visit")).to_be_visible()
            expect(page.get_by_text("Previously imported",exact=False)).to_have_count(0)
            visit_another_tab(context,page)
            expect(cutoff).to_have_value("2025-05-01")
            button("Spring studio visit").click()
            expect(page.get_by_text("Possible match from",exact=False)).to_contain_text("Rowan Vale")
            button("Search relationships").click()
            button("Confirm Rowan Vale").click()
            expect(button("Agree and save conversation")).to_be_disabled()
            button("Check short speaker excerpts").click()
            expect(page.locator("blockquote").last).to_contain_text("I enjoy making lanterns.")
            page.get_by_label("Confirm encounter date").fill("2025-04-02")
            page.get_by_label("I recognize").check()
            visit_another_tab(context,page)
            expect(page.get_by_label("Confirm encounter date")).to_have_value("2025-04-02")
            expect(page.get_by_label("I recognize")).to_be_checked()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert page.evaluate("[localStorage,sessionStorage].every(s=>!JSON.stringify(s).includes('lanterns'))")
            if width==1280:
                page.clock.fast_forward(601_000)
                expect(page.get_by_text("Review expired.",exact=False)).to_be_visible()
                expect(cutoff).to_have_value("2025-05-01")
                expect(button("Spring studio visit")).to_have_attribute("aria-pressed","true")
                from datetime import datetime, timezone
                page.clock.set_system_time(datetime.now(timezone.utc))
                button("Spring studio visit").click()
                button("Search relationships").click()
                button("Confirm Rowan Vale").click()
                page.get_by_label("Confirm encounter date").fill("2025-04-02")
                page.get_by_label("I recognize").check()
                # Issue a save, close while its delivery is paused, then deliver the stale action.
                pending=[]
                selection_url=origin+"/home/granola"
                page.route(selection_url,lambda route: pending.append(route) if route.request.method=="POST" else route.fallback())
                with page.expect_request(lambda r:r.url==selection_url and r.method=="POST"):
                    button("Agree and save conversation").click()
                with page.expect_response(lambda r:r.url==selection_url+"/cancel") as closed:
                    button("Close review and disconnect").click()
                assert closed.value.status==204 and len(pending)==1
                with page.expect_response(lambda r:r.url==selection_url and r.request.method=="POST"):
                    pending[0].continue_()
                page.unroute(selection_url)
                page.reload()
                expect(page.locator("blockquote")).to_have_count(0)
                expect(button("Confirm Rowan Vale")).to_have_count(0)
            else:
                button("Agree and save conversation").click()
                expect(page.get_by_text("Saved conversation with Rowan Vale")).to_be_visible()
                page.get_by_role("link",name="View saved source").click()
                expect(page.get_by_text("You confirmed the correspondent",exact=False)).to_be_visible()
                button("Review local removal").click()
                button("Confirm local removal").click()
                expect(button("Review local removal")).to_have_count(0)
                page.goto(origin+"/home/granola")
        button("List meetings").click()
        if width == 1280:
            button("Next page").click()
            expect(button("Spring studio visit")).to_be_visible()
            button("List meetings").click()
            button("Earlier workshop meeting").click()
            expect(page.get_by_text("Possible earlier encounter",exact=False)).to_be_visible()
            button("Skip import").click()
            button("List meetings").click()
        button("Workshop catch-up").click()
        expect(page.get_by_text("Complete meeting · 4 turns · Rowan Vale")).to_be_visible()
        review_cookie = next(c for c in context.cookies() if c["name"] == "ra-granola-review")
        assert review_cookie["httpOnly"] and review_cookie["secure"] and review_cookie["sameSite"] == "Strict"
        button("Agree and save conversation").focus()
        button("Agree and save conversation").press("Enter")
        expect(page.get_by_text("Saved conversation with Rowan Vale")).to_be_visible()
        expect(page.get_by_text("Your plan",exact=False).first).to_be_visible()
        page.get_by_role("link", name="View saved source").click()
        expect(page.get_by_text("Granola conversation",exact=False).first).to_be_attached()
        button("View supporting passage").first.click()
        expect(page.get_by_text("I enjoy making lanterns.",exact=True)).to_be_visible()
        button("Close passage").click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.goto(origin)
        box = page.locator(".ra-composer textarea:visible")
        box.fill("Prepare for a conversation")
        box.press("Enter")
        expect(box).to_have_attribute("placeholder", "Who are you meeting?")
        box.fill("Rowan Vale")
        box.press("Enter")
        answer=page.locator(".ra-agent-turn:visible").last
        expect(answer).to_contain_text("Rowan")
        answer.locator("summary").first.click()
        source=answer.get_by_role("link",name="Granola conversation",exact=False).first
        expect(source).to_be_visible()
        source.click()
        expect(page.get_by_role("heading",name="Saved evidence")).to_be_visible()
        # Verify an exact replay before local removal. The second width then deliberately reimports.
        page.goto(origin)
        box.fill("Import a Granola conversation")
        box.press("Enter")
        button("List meetings").click()
        button("Workshop catch-up").click()
        expect(page.get_by_text("Saved conversation with Rowan Vale")).to_be_visible()
        page.get_by_role("link",name="View saved source").click()
        expect(page.get_by_role("heading",name="Saved evidence")).to_be_visible()
        page.wait_for_url(lambda url: "/relationships/" in url and "evidence=" in url)
        old_source_url=page.url
        button("Review local removal").click()
        review=page.get_by_role("region",name="Review local removal")
        expect(review).to_contain_text("Rowan Vale · 2026-11-20")
        expect(review).to_contain_text("making lanterns")
        button("Keep meeting").click()
        expect(page.get_by_text("Removal cancelled.")).to_be_visible()
        button("Review local removal").click()
        other_tab=context.new_page()
        other_tab.goto(old_source_url)
        expect(other_tab.get_by_role("button",name="Review local removal")).to_be_visible()
        page.bring_to_front()
        button("Confirm local removal").focus()
        button("Confirm local removal").press("Enter")
        page.wait_for_url(lambda url: "/relationships/" in url and "evidence=" not in url)
        expect(page.get_by_role("heading",name="Rowan Vale",exact=True).first).to_be_visible()
        expect(page.locator("body")).not_to_contain_text("making lanterns")
        expect(other_tab.get_by_role("button",name="Review local removal")).to_have_count(0)
        other_tab.close()
        page.goto(old_source_url)
        expect(button("View supporting passage")).to_have_count(0)
        expect(button("Review local removal")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"PASS Granola import, replay, evidence, cancellation, removal and remaining portrait at {width}px",flush=True)
        context.close()
    browser.close()
