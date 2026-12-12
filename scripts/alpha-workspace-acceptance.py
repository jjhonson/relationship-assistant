"""Rehearse authored capture, deliberate discovery and the You workspace on fictional loopback."""
import argparse
from pathlib import Path
import re
import shutil
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--screenshots", type=Path)
captures = parser.parse_args().screenshots
if captures:
    captures.mkdir(parents=True, exist_ok=True)
origin = "http://127.0.0.1:3002"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    for width, name in ((1280, "Marlowe"), (390, "Linden")):
        context = browser.new_context(viewport={"width":width,"height":880}, has_touch=width == 390, service_workers="block")
        context.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).netloc == "127.0.0.1:3002" else route.abort())
        page = context.new_page()
        page.set_default_timeout(18000)
        button = lambda label: page.get_by_role("button", name=label, exact=True)
        box = page.locator(".ra-composer textarea:visible")
        def goto(path):
            page.goto(origin + path)
        def picture(label):
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            if captures:
                page.screenshot(path=str(captures / f"{width}-{label}.png"), animations="disabled")

        goto("/")
        expect(page.get_by_text("Fictional development",exact=True)).to_be_visible()
        wording = f"Met {name} for the first time at the garden workshop."
        box.fill(wording)
        button("Remember my note").click()
        receipt = page.get_by_role("link",name="View record")
        expect(receipt).to_be_visible()
        receipt_url = receipt.get_attribute("href")
        receipt.click()
        expect(page.get_by_label("Name for a new person")).to_have_value(name)
        picture("capture-receipt")

        goto("/relationships")
        page.get_by_text("Find someone to add",exact=True).click()
        candidate = page.get_by_role("article").filter(has=page.get_by_role("heading",name=name,exact=True))
        expect(candidate).to_contain_text(wording)
        candidate.get_by_role("button",name="Later").click()
        button("Revisit " + name).click()
        picture("discovery")
        candidate.get_by_role("link").click()
        expect(page).to_have_url(origin + receipt_url)
        page.get_by_role("combobox").select_option("__new__")
        button("Link this note").click()
        expect(page.get_by_role("heading",name=name,exact=True)).to_be_visible()
        person_url = urlsplit(page.url).path
        page.get_by_text("Find out more",exact=True).click()
        picture("sparse-profile")
        goto(receipt_url)
        page.get_by_role("link",name="Find out more about " + name).click()
        expect(page).to_have_url(re.compile(re.escape(person_url) + r"\?review=enrichment#enrichment$"))

        goto("/")
        box.fill("Who could help me organize a neighborhood seed exchange?")
        box.press("Enter")
        answer = page.locator(".ra-agent-turn:visible").last
        expect(answer).to_contain_text("Inez Hart")
        expect(answer).to_contain_text("Sylva Reed")
        expect(answer.locator('a[href*="evidence="]')).to_have_count(2)
        picture("requested-connections")

        goto("/moments")
        button("Declare a preference").click()
        expect(box).to_be_focused()
        box.fill("I prefer short calls after the workshop.")
        button("Save wording").click()
        link = page.get_by_role("link",name="View record")
        expect(link).to_be_visible()
        record = link.get_attribute("href")
        link.click()
        row = page.locator("#"+urlsplit(record).fragment)
        expect(row).to_contain_text("Declared preference")
        expect(row).to_contain_text("Private moment")
        row.get_by_role("button",name="Edit wording").click()
        expect(box).to_have_value("I prefer short calls after the workshop.")
        box.fill("I prefer email before a workshop.")
        button("Save wording").click()
        link.click()
        expect(row).to_contain_text("I prefer email before a workshop.")
        expect(row).to_contain_text("Wording revised")
        goto("/moments")
        expect(page.get_by_role("heading",name="Your last four weeks")).to_be_visible()
        picture("you")
        goto("/relationships")
        picture("people-list")
        perrin = page.get_by_role("link",name=re.compile("Perrin Ash")).first
        perrin.focus()
        perrin.press("Enter")
        expect(page.get_by_role("heading",name="Perrin Ash",exact=True)).to_be_visible()
        picture("person-overview")
        goto(urlsplit(page.url).path + "?review=cadence#history-heading")
        cadence = page.locator("#contact-cadence")
        cadence.select_option("30")
        cadence.locator("..").get_by_role("button",name="Save",exact=True).click()
        expect(page.get_by_text("Your cadence",exact=True)).to_be_visible()
        goto("/")
        expect(page.get_by_role("heading",name=re.compile("trip to the coast"))).to_be_visible()
        picture("maintenance")
        button("Dismiss suggestion for Perrin Ash").click()
        button("Undo").click()
        page.get_by_role("link",name="Adjust contact cadence").click()
        expect(cadence).to_have_value("30")
        cadence.select_option("0")
        cadence.locator("..").get_by_role("button",name="Save",exact=True).click()
        expect(page.get_by_text("No regular cadence",exact=False).first).to_be_visible()
        goto("/settings")
        picture("settings")
        page.set_viewport_size({"width":320,"height":660})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        session = context.new_cdp_session(page)
        session.send("Emulation.setPageScaleFactor", {"pageScaleFactor": 2})
        assert page.evaluate("visualViewport.scale >= 1.9")
        context.close()
        print(f"Passed authored workspace rehearsal at {width}px",flush=True)
    browser.close()
