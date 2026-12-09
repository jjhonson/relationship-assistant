"""Exercise generic same-day pasted receipts on a fictional relationship-depth preview."""
from urllib.parse import parse_qs, urlsplit
import shutil
from playwright.sync_api import expect, sync_playwright

origin = "http://127.0.0.1:3002"
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
    for width, day, project in [(1280, "05", "a paper atlas"), (390, "06", "a linen atlas")]:
        context = browser.new_context(viewport={"width": width, "height": 850}, service_workers="block")
        context.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).netloc == "127.0.0.1:3002" else route.abort())
        page = context.new_page()
        page.set_default_timeout(20000)
        header = f"Here's my November {day}, 2026 conversation with Kit Finch\n"
        first = header + f"Me: I am building {project}.\nKit Finch: I'm going to the coast next month."
        second = header + "Me: How are your plans?\nKit Finch: I postponed my trip to the coast."

        def submit(text):
            page.goto(origin)
            page.locator(".ra-composer textarea:visible").fill(text)
            page.get_by_role("button", name="Submit request", exact=True).click()
            record = page.locator(".ra-agent-turn:visible").last.get_by_role("link", name="View record")
            expect(record).to_be_visible()
            return record.get_attribute("href")

        def evidence(destination):
            page.goto(origin + destination)
            receipt = parse_qs(urlsplit(destination).query)["meetingSaved"][0]
            history = page.locator("summary").filter(has_text="History and cadence")
            history.click()
            link = history.locator("..").get_by_role("link", name="View supporting memory")
            for item in link.all():
                if parse_qs(urlsplit(item.get_attribute("href")).query).get("evidence") == [receipt]:
                    item.click()
                    break
            panel = page.locator("#saved-evidence")
            expect(panel).to_be_visible()
            return panel

        first_receipt = submit(first)
        second_receipt = submit(second)
        assert first_receipt != second_receipt
        earlier = evidence(first_receipt)
        expect(earlier).to_contain_text("Plans to go to the coast next month")
        expect(earlier).not_to_contain_text("Postponed")
        later = evidence(second_receipt)
        expect(later).to_contain_text("Postponed the trip to the coast")
        expect(later).not_to_contain_text("Plans to go")
        page.goto(origin + "/moments")
        row = page.get_by_text(project, exact=True)
        row.click()
        corrected = project.replace("atlas", "map")
        row.locator("..").get_by_label("Corrected statement").fill("I am building " + corrected + ".")
        row.locator("..").get_by_role("button", name="Correct", exact=True).click()
        expect(page.get_by_text(corrected, exact=True)).to_be_visible()
        assert submit(first) == first_receipt
        earlier = evidence(first_receipt)
        expect(earlier).to_contain_text(corrected)
        expect(earlier).not_to_contain_text(project)
        expect(earlier).not_to_contain_text("Postponed")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"PASS two same-day generic receipts, independent correction and replay at {width}px", flush=True)
        context.close()
    browser.close()
