"""Exercise a freshly seeded, loopback fictional release using Playwright + Chromium."""
import argparse
from pathlib import Path
import re
import shutil
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

ORIGIN = "http://127.0.0.1:3002"
TRANSCRIPT = """Here’s a November 11th chat with Ari Reed.
Meeting Title: Fictional studio visit
Date: Nov. 11
Transcript:
Speaker 1:
My spouse’s name is Ellis.

I enjoy making
ceramic bowls.
Room West:
I’ll let you know if I accept a new role."""


def check(browser, width, captures):
    context = browser.new_context(viewport={"width": width, "height": 860},
                                  permissions=["clipboard-read", "clipboard-write"])
    page = context.new_page()
    page.set_default_timeout(15000)
    page.goto(ORIGIN)
    expect(page.get_by_text("Fictional development", exact=True)).to_be_visible()
    expect(page.get_by_text("Offline tools", exact=False)).to_be_visible()
    box = page.locator(".ra-composer textarea:visible")
    turns = page.locator(".ra-user-turn:visible")
    answer = page.locator(".ra-agent-turn:visible").last

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def nav(label):
        page.get_by_role("navigation", name="Primary navigation").get_by_role("link", name=label).click()
        expect(page).to_have_url(ORIGIN + {"Home":"/", "People":"/relationships", "Moments":"/moments"}[label])

    def enter(value, paste=False):
        expect(box).to_be_enabled()
        if paste:
            box.focus()
            page.evaluate("(value) => navigator.clipboard.writeText(value)", value)
            page.keyboard.press("Control+v")
            expect(box).to_have_value(value)
        else:
            box.fill(value)
        expect(button("Submit request")).to_be_enabled()
        box.press("Enter")

    def done(label="Home"):
        expect(box).to_be_enabled()
        button("Return to " + label).click()
        expect(page.get_by_role("button", name="Return to " + label, exact=True)).to_have_count(0)

    def screenshot(name):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if captures:
            page.screenshot(path=str(captures / f"{name}-{width}.png"), animations="disabled", caret="initial")

    def open_person(name):
        nav("People")
        page.get_by_placeholder("Search or ask about your network").fill(name)
        page.get_by_role("link", name=re.compile(name)).first.click()
        expect(page.get_by_role("heading", name=name, exact=True)).to_be_visible()

    def closed_sources():
        expect(answer.locator("details[open]")).to_have_count(0)
        expect(answer.locator("summary").first).to_be_visible()

    screenshot("home")
    # A real Chromium paste takes the same DOM path as a keyboard submission.
    for paste in (False, True):
        request = "Can you help me get ready for my next chat?"
        enter(request, paste)
        expect(turns.last).to_contain_text(request)
        expect(box).to_have_attribute("placeholder", "Who are you meeting?")
        enter("Rowan Vale", paste)
        expect(answer).to_contain_text("Nov 15, 2026")
        visible = answer.inner_text()
        assert "book the studio and send the field guide" in visible
        assert "interview notes" not in visible
        closed_sources()
        screenshot("preparation")
        answer.locator("summary").press("Enter")
        expect(answer.get_by_role("link").first).to_be_visible()
        answer.get_by_role("link").first.click()
        expect(page.get_by_role("heading", name="Saved evidence")).to_be_visible()
        page.get_by_role("button", name=re.compile("Resume Home conversation")).click()
        expect(answer).to_contain_text("book the studio")
        done()
        expect(turns).to_have_count(0)
        expect(page.locator(".ra-resume:visible")).to_have_count(0)

    for activity, prompt in [("Add someone", "Enter their name"),
                             ("Find someone in my network", "What experience are you looking for?"),
                             ("Remember something", "What would you like me to remember?"),
                             ("Prepare for a conversation", "Who are you meeting?")]:
        page.get_by_role("button", name=re.compile("^"+activity)).click()
        expect(box).to_have_attribute("placeholder", prompt)
        expect(box).to_be_focused()
        expect(page.locator(".ra-starters:visible")).to_have_count(0)
        enter("skip")
        expect(answer).to_contain_text("Okay.")
        done()

    for paste in (False, True):
        enter("Who has acquisition integration experience?", paste)
        expect(answer.get_by_role("link", name="Avery Lake")).to_be_visible()
        expect(answer.get_by_role("link", name="Rowan Vale")).to_be_visible()
        assert "Supported post-merger integration" in answer.inner_text()
        closed_sources()
        screenshot("network")
        enter("Only leaders", paste)
        expect(turns.last).to_contain_text("Only leaders")
        expect(answer.get_by_role("link", name="Rowan Vale")).to_be_visible()
        assert "One person" in answer.inner_text() and "Avery Lake" not in answer.inner_text()
        done()

    open_person("Rowan Vale")
    expect(page.get_by_text("Contact details", exact=True)).to_be_visible()
    expect(page.get_by_role("heading", name="Work & projects")).to_be_visible()
    screenshot("rowan")
    button("Ask about Rowan Vale").click()
    box.fill("An unsent Rowan draft")
    nav("Moments")
    button("Add a moment").click()
    expect(box).to_have_value("")
    done("Moments")
    open_person("Rowan Vale")
    page.get_by_role("button", name=re.compile("Resume Rowan Vale")).click()
    expect(box).to_have_value("An unsent Rowan draft")
    expect(box).to_be_focused()
    box.fill("")
    for paste in (False, True):
        request = "What is their spouse’s name?"
        enter(request, paste)
        expect(turns.last).to_contain_text(request)
        expect(answer).to_contain_text("Ellis.")
        assert "Ellis." in answer.inner_text().splitlines()
        closed_sources()
    done("Rowan Vale")
    open_person("Kit Finch")
    expect(page.get_by_text("Not recorded", exact=True).first).to_be_hidden()
    expect(page.get_by_role("heading", name="Where you left off")).to_have_count(0)
    page.get_by_text("Contact details", exact=True).click()
    expect(page.get_by_text("Home not recorded", exact=True)).to_be_visible()
    page.get_by_text("All memories, settings and sources", exact=True).click()
    page.get_by_text("Correct name", exact=True).click()
    expect(button("Save correction")).to_be_visible()

    nav("Home")
    enter(TRANSCRIPT, True)
    # On the second width the named person and prior meeting already exist.
    if page.get_by_label("Your speaker label").count() == 0:
        expect(page.locator("select:visible").first).to_be_visible()
    if page.get_by_role("combobox", name="Person", exact=True).is_visible():
        expect(box).to_have_attribute("placeholder", re.compile(".+"))
        expect(turns.last).to_contain_text("Meeting transcript submitted")
        button("Continue").click()
    page.get_by_label("Your speaker label").select_option("Room West")
    button("Continue").click()
    expect(box).to_have_value("")
    assert "Fictional studio visit" not in page.locator(".ra-turns:visible").inner_text()
    enter("What is their spouse’s name?", True)
    expect(answer).to_contain_text("Ellis.")
    done()
    open_person("Ari Reed")
    expect(page.get_by_text("Spouse: Ellis", exact=True).first).to_be_visible()
    expect(page.get_by_text("Enjoys making ceramic bowls", exact=True).first).to_be_visible()
    screenshot("ari")

    nav("Home")
    enter("Here’s my November 11, 2020 conversation with Cora Pine.\nMe: Hello.\nThem: I enjoy making lanterns.", True)
    button("Continue").or_(answer.get_by_role("link", name="View record")).first.wait_for()
    if button("Continue").is_visible():
        button("Continue").click()
    expect(box).to_have_value("")
    done()
    open_person("Cora Pine")
    expect(page.get_by_text("Nov 11, 2020 · Interest: making lanterns", exact=True)).to_be_visible()
    expect(page.get_by_text("Where you left off", exact=True)).to_have_count(0)

    # Upload the same export: only the material label may enter a completed turn.
    nav("Home")
    page.locator(".ra-composer:visible input[type=file]").set_input_files({
        "name":"fixture-transcript.txt","mimeType":"text/plain","buffer":TRANSCRIPT.encode()})
    expect(box).to_have_value(TRANSCRIPT)
    button("Submit request").click()
    expect(turns.first).to_contain_text("Text file submitted")
    if page.get_by_label("Your speaker label").is_visible():
        page.get_by_label("Your speaker label").select_option("Room West")
        button("Continue").click()
    expect(box).to_have_value("")
    assert "Fictional studio visit" not in page.locator(".ra-turns:visible").inner_text()
    done()
    # The offline preview can show the selected image but cannot interpret it.
    page.locator(".ra-composer:visible input[type=file]").set_input_files({
        "name":"fictional-photo.png","mimeType":"image/png","buffer":bytes.fromhex(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
            "0000000b49444154789c636000020000050001a5f645400000000049454e44ae426082")})
    expect(page.get_by_role("img", name="Attached image preview")).to_be_visible()
    expect(button("Submit request")).to_be_disabled()
    button("Remove").click()
    done()

    # Hold a real server action, leave its origin, then lose the reply after commit.
    # The paused component must preserve its retry ID and private input.
    nav("Moments")
    button("Add a moment").click()
    pending = []
    def hold(route):
        if route.request.method == "POST" and "next-action" in route.request.headers:
            pending.append(route)
        else:
            route.continue_()
    page.route("**/moments", hold)
    note = f"I enjoyed a fictional field walk at marker {uuid4().hex[:8]}."
    box.fill(note)
    box.press("Enter")
    expect(box).to_be_disabled()
    button("Return to Moments").click()
    expect(page.get_by_role("button", name=re.compile("Resume Moments"))).to_be_visible()
    # Next can queue a route transition behind a pending server action.
    page.get_by_role("navigation").get_by_role("link", name="Home").click()
    assert len(pending) == 1
    response = pending[0].fetch()
    assert response.ok
    pending[0].abort()
    page.unroute("**/moments", hold)
    expect(page).to_have_url(ORIGIN + "/")
    enter("Who has acquisition integration experience?")
    expect(answer).to_contain_text("2 people match")
    done()
    nav("Moments")
    page.get_by_role("button", name=re.compile("Resume Moments")).click()
    expect(box).to_have_value(note)
    expect(page.locator(".ra-dialogue:visible").get_by_role("alert")).to_contain_text("could not be confirmed")
    box.press("Enter")
    expect(answer).to_contain_text("Saved your moment")
    expect(turns.last).to_contain_text("Private moment submitted")
    done("Moments")
    expect(page.locator(".ra-route-content li").filter(has_text=note)).to_have_count(1)

    nav("Moments")
    button("Add a moment").click()
    enter("I just accepted the job offer.", True)
    expect(answer).to_contain_text("Saved your moment")
    expect(turns.last).to_contain_text("Private moment submitted")
    done("Moments")
    expect(page.get_by_role("heading", name="Role updates")).to_have_count(0)
    nav("Home")
    for paste in (False, True):
        enter("I just accepted the job offer.", paste)
        expect(turns.last).to_contain_text("I just accepted the job offer.")
        expect(answer).to_contain_text("update Ari Reed")
        done()
    card = page.locator(".ra-attention-card").filter(has_text="Ari Reed")
    expect(card).to_contain_text("if you accepted a new role")
    expect(card.get_by_role("button", name=re.compile("done", re.I))).to_have_count(0)
    card.get_by_role("button", name=re.compile("Why this")).focus()
    expect(card.get_by_role("region").get_by_role("link")).to_have_count(2)
    page.keyboard.press("Escape")
    card.get_by_role("button", name=re.compile("Dismiss suggestion")).click()
    expect(card).to_have_count(0)
    button("Undo").click()
    expect(card).to_be_visible()
    nav("Moments")
    button("Retract this role update").click()
    expect(page.get_by_role("heading", name="Role updates")).to_have_count(0)
    button("Add a moment").click()
    box.fill("I accepted a new position today.")
    page.get_by_role("checkbox", name="Record this role update for Home suggestions").check()
    box.press("Enter")
    expect(answer).to_contain_text("update Ari Reed")
    done("Moments")
    screenshot("moments")
    button("Retract this role update").click()
    expect(page.get_by_role("heading", name="Role updates")).to_have_count(0)
    nav("Home")
    expect(card).to_have_count(0)
    nav("People")
    page.get_by_placeholder("Search or ask about your network").fill("Who do I know within 50 miles of Denver, CO?")
    button("Add search criterion").click()
    expect(page.get_by_role("link", name=re.compile("Rowan Vale"))).to_be_visible()
    expect(page.get_by_role("link", name=re.compile("Ari Reed"))).to_have_count(0)
    button("Map").click()
    expect(button("Map")).to_have_attribute("aria-pressed", "true")
    button("List").click()
    nav("Home")
    box.fill("Long draft " * 500)
    box.press("Shift+Enter")
    assert box.input_value().endswith("\n")
    page.set_viewport_size({"width":width,"height":440})
    button("Attach a photo or text file").scroll_into_view_if_needed()
    expect(button("Attach a photo or text file")).to_be_in_viewport()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.reload()
    expect(box).to_have_value("")
    expect(turns).to_have_count(0)
    context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        for width in (1280, 390):
            check(chromium, width, args.screenshots)
            print(f"PASS fictional routes at {width}px", flush=True)
        chromium.close()
