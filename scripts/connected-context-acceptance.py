"""Rehearse a fresh exact-SHA connected-context preview on private loopback."""
import re
import shutil
from datetime import date, timedelta
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

origin = "http://127.0.0.1:3002"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    for width in (1280, 390):
        context = browser.new_context(viewport={"width": width, "height": 880}, service_workers="block")
        context.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).netloc == "127.0.0.1:3002" else route.abort())
        page = context.new_page()
        page.set_default_timeout(18000)

        def goto(path):
            page.goto(origin + path)

        def button(label):
            return page.get_by_role("button", name=label, exact=True)

        def fits():
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        def plan(text):
            goto("/moments")
            summary = page.get_by_text("Use an upcoming plan on Home", exact=True)
            summary.focus()
            summary.press("Enter")
            page.get_by_label("Your plan", exact=True).fill(text)
            day = page.get_by_label("Planned date")
            day.fill(str(date.fromisoformat(day.get_attribute("min")) + timedelta(days=5)))
            button("Save plan and look for a private connection").click()
            page.wait_for_url(origin + "/")

        def open_person(name):
            goto("/relationships")
            page.get_by_role("link", name=re.compile(re.escape(name))).first.click()
            expect(page.get_by_role("heading", name=name, exact=True)).to_be_visible()

        def settings():
            panel = page.locator("details").filter(has=page.locator("summary", has_text="Calendar settings")).first
            summary = page.get_by_text("Calendar settings", exact=True)
            if not summary.locator("..").evaluate("(el)=>el.open"):
                summary.click()
            return panel

        def calendar(scenario):
            settings()
            controls = page.get_by_text("Fictional testing controls", exact=True)
            if not controls.locator("..").evaluate("(el)=>el.open"):
                controls.click()
            page.get_by_label("Fictional schedule").select_option(scenario)
            button("Refresh upcoming conversations").click()

        goto("/")
        expect(page.get_by_text("Nothing worth suggesting yet.")).to_be_visible()
        plan("I am visiting Lisbon")
        expect(page.get_by_role("heading", name="Ask about getting around Lisbon")).to_be_visible()
        fits()
        why = button("Why this came to mind for Luz Vale")
        why.focus()
        expect(page.get_by_role("link", name=re.compile("Tram accessibility workshop"))).to_be_visible()
        why.press("Escape")
        page.get_by_role("link", name="Prepare a conversation", exact=True).click()
        expect(page.locator("#preparation")).to_have_attribute("open", "")
        page.locator("#preparation").get_by_role("link", name=re.compile("Tram accessibility workshop · Maps step-free")).click()
        expect(page.locator("#saved-evidence")).to_contain_text("Maps step-free routes")
        goto("/")
        page.get_by_text("Review suggestion", exact=True).click()
        button("Not relevant").click()
        expect(page.get_by_text("Nothing worth suggesting yet.")).to_be_visible()
        page.reload()
        expect(page.get_by_text("Nothing worth suggesting yet.")).to_be_visible()
        goto("/moments")
        button("Reconsider on Home").click()
        expect(button("Reconsider on Home")).to_have_count(0)
        goto("/")
        expect(page.get_by_role("heading", name="Ask about getting around Lisbon")).to_be_visible()
        goto("/moments")
        button("Cancel plan and withdraw suggestion").click()
        expect(page.get_by_text("Plan withdrawn from Home", exact=True).first).to_be_visible()
        goto("/")
        plan("I'm organizing a neighborhood seed exchange")
        expect(page.get_by_role("button", name="Why this came to mind for Inez Hart")).to_be_visible()
        page.get_by_role("link", name="Prepare a conversation", exact=True).click()
        expect(page.locator("#preparation")).to_contain_text("neighborhood seed exchange at the library")
        goto("/moments")
        button("Cancel plan and withdraw suggestion").click()
        intro = page.locator("details").filter(has=page.locator("summary", has_text="Consider a private introduction")).last
        intro.locator("summary").click()

        def review_pair(a, b):
            for label, name in (("First source", a), ("Second source", b)):
                select = intro.get_by_label(label)
                select.select_option(select.locator("option").filter(has_text=name).get_attribute("value"))
            intro.get_by_role("checkbox").check()
            button("Review possible introduction").click()

        review_pair("Inez Hart", "Mira Elm")
        expect(intro.get_by_text("Decide privately", exact=False)).to_be_visible()
        expect(intro.locator('a[href*="evidence="]')).to_have_count(2)
        fits()
        if width == 1280:
            button("Done").click()
        else:
            button("Dismiss this introduction").click()
            expect(intro.get_by_text("Dismissed this introduction.")).to_be_visible()
            review_pair("Mira Elm", "Inez Hart")
            expect(intro.get_by_text("No supported introduction between those two sources.")).to_be_visible()
        goto("/")
        settings()
        button("Connect fictional studio calendar").click()
        expect(button("Connect and refresh")).to_be_disabled()
        page.get_by_label("Allow this calendar to show upcoming conversations when I refresh.").check()
        button("Connect and refresh").click()
        upcoming = page.get_by_role("region", name="Upcoming conversations")
        expect(upcoming.get_by_role("link",name="Rowan Vale")).to_be_visible()
        original_time = upcoming.locator("p").inner_text()
        upcoming.get_by_role("link",name="Prepare for this meeting").click()
        brief = page.locator("#preparation")
        expect(brief).to_contain_text("met while recording the ferry interviews")
        expect(brief).to_contain_text("you talked about the listening booth")
        expect(brief).to_contain_text("you sent the field guide")
        expect(brief).to_contain_text("scheduled to meet Rowan Vale")
        paragraphs = brief.locator('[aria-label="Preparation evidence"] > div > p').all_text_contents()
        person_path = urlsplit(page.url).path
        goto("/")
        button("Prepare for a conversation").click()
        box = page.locator(".ra-composer textarea:visible")
        box.fill("Rowan Vale")
        box.press("Enter")
        answer = page.locator(".ra-agent-turn:visible").last
        for paragraph in paragraphs:
            expect(answer).to_contain_text(paragraph)
        expect(answer.get_by_role("link", name="View record")).to_have_attribute("href", person_path + "?prepare=1#preparation")
        first_source = answer.locator("details").first
        first_source.locator("summary").click()
        expect(first_source.locator('a[href^="/"]').first).to_be_visible()
        goto("/")
        expect(upcoming).to_be_visible()
        calendar("rescheduled")
        expect(upcoming.locator("p")).not_to_have_text(original_time)
        calendar("partial")
        expect(upcoming).not_to_be_visible()
        expect(page.get_by_text("Upcoming conversations need a calendar refresh.")).to_be_visible()
        calendar("original")
        expect(upcoming).to_be_visible()
        calendar("cancelled")
        expect(upcoming).not_to_be_visible()
        button("Disconnect calendar").click()
        expect(page.get_by_text("Disconnected and removed calendar plans.")).to_be_visible()

        open_person("Rowan Vale")
        page.get_by_role("link", name="Import from Gmail").click()
        page.get_by_role("combobox", name="Archive account", exact=True).select_option("archive@example.test")
        page.get_by_label(re.compile("I confirm rowan@")).check()
        button("Review up to 40 headers across selected accounts").click()
        expect(page.get_by_text(re.compile("access unavailable"))).to_be_visible()
        button("Cancel review").click()
        page.get_by_label(re.compile("I confirm rowan@")).check()
        button("Review up to 40 headers across selected accounts").click()
        expect(page.get_by_text(re.compile("Possible copies held"))).to_be_visible()
        if width == 1280:
            page.get_by_label("Read only the checked fictional messages.").check()
            page.get_by_label(re.compile("Allow simulated interpretation")).check()
            button("Import selected messages").click()
            expect(page.get_by_text(re.compile("3 messages saved"))).to_be_visible()
        else:
            expect(button("Import selected messages")).to_have_count(0)
            button("Cancel review").click()
        page.get_by_text("Saved messages by account", exact=True).click()
        expect(page.get_by_role("link", name=re.compile("2021-04-22"))).to_be_visible()
        fits()

        goto("/home/granola")
        button("List meetings").click()
        button("Harbor listening workshop").click()
        button("Interpret and save this conversation").click()
        expect(page.get_by_text("Saved conversation with Rowan Vale")).to_be_visible()
        expect(page.get_by_text("Saves the complete photograph", exact=False)).to_have_count(0)
        page.get_by_role("link", name="View saved source").click()
        expect(page.get_by_role("heading", name="Saved evidence")).to_be_visible()
        source_url = page.url
        plan("I am planning a listening class")
        expect(page.get_by_role("heading", name="A listening exercise for your workshop")).to_be_visible()
        page.get_by_role("link", name="Prepare a conversation").click()
        expect(page.locator("#preparation")).to_contain_text("Saves the complete photograph")
        fits()
        page.goto(source_url)
        button("Review local removal").click()
        button("Confirm local removal").click()
        expect(page.locator("#saved-evidence")).to_have_count(0)
        goto("/")
        expect(page.get_by_role("heading", name="A listening exercise for your workshop")).to_have_count(0)
        goto("/moments")
        button("Cancel plan and withdraw suggestion").click()
        open_person("Kit Finch")
        page.get_by_text("Prepare for a conversation", exact=True).click()
        expect(page.locator("#preparation")).to_contain_text("don’t have a specific topic")
        open_person("Alexandria Rowan-Hartwell Montgomery de la Vega")
        fits()
        goto("/relationships")
        name = "Kit Finch" if width == 1280 else "Alexandria Rowan-Hartwell Montgomery de la Vega"
        search = page.get_by_placeholder("Search or ask about your network")
        search.fill(name.split()[0])
        search.press("Enter")
        button("Map").click()
        page.locator("summary").filter(has_text="Not on the map").click()
        button("Add home city for " + name).click()
        field = page.get_by_role("textbox", name="Home city for " + name)
        expect(field).to_be_focused()
        field.fill("Absent Hamlet")
        button("Save home city").click()
        expect(page.get_by_text("No matching city found.", exact=False)).to_be_visible()
        field.fill("Boulder, CO")
        button("Save home city").click()
        expect(page.get_by_text("Saved Boulder, CO as the home city for " + name + ".")).to_be_visible()
        fits()
        context.close()
        print(f"Passed connected-context rehearsal at {width}px", flush=True)
    browser.close()
