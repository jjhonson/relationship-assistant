"""Run against a fresh, loopback-only relationship-depth release preview."""
import re
import shutil
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

origin = "http://127.0.0.1:3002"
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
    for width, day in [(1280, "01"), (390, "02")]:
        context = browser.new_context(viewport={"width": width, "height": 850},
                                      permissions=["clipboard-read", "clipboard-write"], service_workers="block")
        context.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).netloc == "127.0.0.1:3002" else route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        button = lambda name: page.get_by_role("button", name=name, exact=True)
        box = page.locator(".ra-composer textarea:visible")
        answer = page.locator(".ra-agent-turn:visible").last

        def fits():
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        def open_person(name):
            page.goto(origin + "/relationships")
            page.get_by_role("link", name=re.compile(name)).first.click()
            expect(page.get_by_role("heading", name=name, exact=True)).to_be_visible()

        def paste(text):
            box.focus()
            page.evaluate("(text) => navigator.clipboard.writeText(text)", text)
            page.keyboard.press("Control+v")
            expect(box).to_have_value(text)

        # A complete meeting supplies rich history before the new exchange.
        page.goto(origin)
        page.get_by_role("link", name="Settings", exact=True).click()
        page.get_by_role("link", name="Import a Granola conversation").click()
        button("List meetings").click()
        button("Harbor listening workshop").click()
        receipt = page.get_by_text("Saved conversation with Rowan Vale")
        consent = button("Interpret and save this conversation")
        expect(consent.or_(receipt)).to_be_visible()
        if consent.is_visible():
            expect(page.get_by_text("456 turns", exact=False)).to_be_visible()
            consent.click()
        expect(receipt).to_be_visible()
        page.get_by_role("link", name="View saved source").click()
        expect(page.get_by_text("Promise reported at this meeting · You: bring the folding map", exact=False).first).to_be_visible()

        exchange = (f"WhatsApp with Rowan Vale on 2026-12-{day}\n"
                    f"12/{day}/2026, 09:10 - Me: I am building a wind harp.\n"
                    f"12/{day}/2026, 09:11 - Rowan Vale: I cancelled my trip to the cabin.\n"
                    f"12/{day}/2026, 09:12 - Rowan Vale: I enjoy field recording.")
        page.goto(origin)
        paste(exchange)
        expect(answer).to_have_count(0)
        button("Submit request").click()
        record = answer.get_by_role("link", name="View record")
        expect(record).to_be_visible()
        original = record.get_attribute("href")
        fits()
        page.goto(origin)
        paste(exchange)
        button("Submit request").click()
        expect(record).to_have_attribute("href", original)
        page.goto(origin)
        paste(exchange.replace("harp.", "harp!"))
        button("Submit request").click()
        expect(button("Save separately")).to_be_visible()
        button("Discard draft").click()
        expect(box).to_have_value("")

        # A headerless clipboard exchange requires a source and a local day.
        page.goto(origin)
        paste("Me: Hello again.\nRowan Vale: How are you?")
        page.get_by_label("Copied message source").select_option("SMS")
        button("Submit request").click()
        expect(page.get_by_label("Conversation date")).to_be_visible()
        button("Discard draft").click()

        open_person("Rowan Vale")
        expect(page.locator(".ra-portrait summary").filter(has_text="Cancelled").first).to_be_visible()
        expect(page.locator(".ra-portrait summary").filter(has_text="field recording").first).to_be_visible()
        prepare = page.locator("summary").filter(has_text="Prepare for a conversation")
        prepare.focus()
        prepare.press("Enter")
        expect(prepare.locator("..")).to_contain_text("How are things looking after the change of plans?")
        expect(prepare.locator("..").get_by_role("link")).to_have_count(0)
        prepare.locator("..").get_by_role("button",name=re.compile("Evidence for")).first.click()
        panel=page.get_by_role("region",name="Why I know this")
        expect(panel.get_by_role("link",name="View saved memory").first).to_be_visible()
        button("Close evidence").click()
        fits()
        history = page.locator("summary").filter(has_text="History and cadence")
        history.click()
        completed = history.locator("..").get_by_text("Commitment fulfillment recorded", exact=True)
        expect(completed).to_be_visible()
        expect(history.locator("..")).to_contain_text("send the field guide")
        evidence = history.locator("..").get_by_text("Sent email · Gmail", exact=True).locator("..")
        evidence.get_by_role("link", name="View supporting memory").click()
        expect(page.get_by_role("heading", name="Saved evidence")).to_be_visible()
        expect(page.locator("main")).to_contain_text("Sent email · Gmail")

        open_person("Kit Finch")
        button("Ask or update · Kit Finch").click()
        paste("iMessage\nMe: Morning.\nThem: All good here.")
        button("Submit request").click()
        page.get_by_label("Conversation date").fill("2026-11-" + day)
        button("Continue").click()
        expect(answer.get_by_role("link", name="View record")).to_be_visible()
        expect(answer).not_to_contain_text("field recording")

        for name in ("Kit Finch", "Alexandria Rowan-Hartwell Montgomery de la Vega"):
            open_person(name)
            expect(page.get_by_text("Where you left off", exact=True)).to_have_count(0)
            fits()

        page.goto(origin + "/moments")
        expect(page.get_by_text("a wind harp", exact=True).first).to_be_visible()
        button("Add a moment").click()
        reaction = ("The documentary called “River Strings” stayed with me. " +
                    ("This time I noticed the sound editing." if width == 1280 else "I now appreciate the final performance."))
        box.fill(reaction)
        box.press("Enter")
        expect(page.get_by_role("heading", name="You may have saved something similar")).to_be_visible()
        earlier = page.get_by_role("link", name="Review earlier")
        expect(earlier).to_have_attribute("href", re.compile(r"^(?:/moments)?#moment-"))
        fits()
        if width == 1280:
            button("Keep separate").click()
            expect(earlier).to_have_count(0)
            page.goto(origin + "/moments")
        else:
            earlier.click()
            page.wait_for_url(re.compile(r"#moment-"))
            expect(page.locator(":target")).to_be_in_viewport()
        expect(page.get_by_text(reaction, exact=True)).to_be_visible()
        expect(page.get_by_text("I disliked the guitar documentary", exact=False).first).to_be_visible()
        fits()
        print(f"PASS selected meeting, message consent, receipt replay, overlap decline, source/date review, "
              f"updated plan, Gmail fulfillment evidence, preparation, sparse and long names, private Moments at {width}px", flush=True)
        context.close()
    browser.close()
