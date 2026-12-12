"""Exercise the populated, disposable workspace-review preview. No provider traffic."""
import argparse
import re
import shutil
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("--screenshots", type=Path)
out = parser.parse_args().screenshots
if out:
    out.mkdir(parents=True, exist_ok=True)
origin = "http://127.0.0.1:3002"
expect.set_options(timeout=15000)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    for width in (1280, 390):
        context = browser.new_context(viewport={"width": width, "height": 880}, has_touch=width == 390, service_workers="block")
        context.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc == "127.0.0.1:3002" else r.abort())
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(15000)
        def goto(path):
            page.goto(origin+path)
        def button(name):
            return page.get_by_role("button", name=name, exact=True)
        def link(name):
            return page.get_by_role("link", name=name, exact=True)
        def shot(name, full=False):
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
            if out:
                page.screenshot(path=str(out/f"{width}-{name}.png"), full_page=full, animations="disabled", caret="initial")
        goto("/")
        expect(page.locator("main h1")).to_contain_text("Good ")
        expect(page.locator("main .ra-feed-row")).to_have_count(5)
        shot("home-populated")
        birthday = page.get_by_role("link", name=re.compile("Mara Wren’s birthday"))
        birthday.focus()
        birthday.press("Enter")
        page.wait_for_url("**/home/opportunity/*")
        expect(page.locator("main h1")).to_contain_text("Birthday")
        shot("birthday")
        button("Dismiss suggestion for Mara Wren").click()
        expect(page.get_by_role("region", name="Dismissal receipt")).to_be_visible()
        button("Undo").click()
        expect(page.locator("main h1")).to_contain_text("Birthday")
        goto("/")
        page.get_by_role("link", name=re.compile("People for your upcoming plan")).click()
        expect(page.locator("main h1")).to_contain_text("2 people")
        shot("plan-results")
        page.get_by_text("Draft for Inez Hart",exact=True).click()
        draft=page.get_by_role("textbox",name="Private draft")
        draft.fill("I have a question about the library seed exchange.")
        link("Inez Hart").click()
        link("‹ Return to suggestion").click()
        page.get_by_text("Draft for Inez Hart",exact=True).click()
        expect(draft).to_have_value("I have a question about the library seed exchange.")
        goto("/relationships/discovery")
        page.get_by_label("Your goal").select_option("rekindle")
        expect(page.get_by_text("No matching introduction in the notes reviewed.")).to_be_visible()
        shot("discovery-quiet")
        goto("/relationships")
        page.get_by_role("link",name=re.compile("Rowan Vale")).first.click()
        expect(page.get_by_role("heading",name="About Rowan")).to_be_visible()
        shot("person-rich",True)
        person=urlsplit(page.url).path
        button("＋ Remember").click()
        wording="We agreed to bring a field recorder to the workshop."
        page.locator("textarea:visible").fill(wording)
        button("Remember my note").click()
        expect(page.get_by_role("heading",name="Remembered.")).to_be_visible()
        expect(link("View person")).to_have_attribute("href",person)
        expect(page.get_by_text(wording,exact=True)).to_be_visible()
        shot("saved")
        goto(person+"/gmail")
        page.get_by_label(re.compile("I confirm rowan@")).check()
        button("Review up to 40 headers across selected accounts").click()
        page.get_by_label("Read only the checked fictional messages.").check()
        page.get_by_label(re.compile("Allow simulated interpretation")).check()
        button("Review proposed additions").click()
        expect(page.get_by_role("heading",name="Here’s what I found")).to_be_visible()
        page.get_by_text("Correct wording",exact=True).first.click()
        page.get_by_label("Your correction").first.fill("We compare the recordings after lunch.")
        page.get_by_text("Add your own context",exact=True).click()
        page.get_by_label("Your note about Rowan Vale").fill("I brought my field recorder.")
        shot("enrichment-review",True)
        button("Discard review").click()
        expect(page.get_by_label(re.compile("I confirm rowan@"))).to_be_visible()
        goto("/moments")
        expect(page.locator(".ra-activity-days [data-active=true]")).to_have_count(3)
        expect(page.get_by_text("Declared objective",exact=False)).to_be_visible()
        expect(page.get_by_role("heading",name="Plans & moments")).to_be_visible()
        shot("you-populated")
        for _ in range(4):
            page.get_by_role("navigation",name="Primary navigation").get_by_role("link",name="Home").click()
            page.get_by_role("navigation",name="Primary navigation").get_by_role("link",name="You").click()
        expect(page.locator(".ra-activity-days [data-active=true]")).to_have_count(3)
        goto("/settings")
        page.get_by_role("link",name=re.compile("^Calendar")).click()
        shot("settings-status")
        page.set_viewport_size({"width":320,"height":680})
        page.add_style_tag(content="html {font-size:200% !important}")
        shot("text-zoom")
        assert not errors, errors
        context.close()
        print(f"Passed populated workspace review at {width}px",flush=True)
    browser.close()
