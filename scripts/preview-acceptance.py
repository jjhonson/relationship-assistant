"""Exercise a freshly seeded, loopback fictional release using Playwright + Chromium."""
import argparse
from pathlib import Path
import re
import shutil
from uuid import uuid4
from urllib.parse import urlsplit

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
                                  is_mobile=width == 390, has_touch=width == 390,
                                  permissions=["clipboard-read", "clipboard-write"])
    context.route("**/*",lambda route: route.continue_() if urlsplit(route.request.url).hostname=="127.0.0.1" else route.abort())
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
            page.screenshot(path=str(captures / f"{name}-{page.viewport_size['width']}.png"), animations="disabled", caret="initial")

    def open_person(name):
        nav("People")
        page.get_by_placeholder("Search or ask about your network").fill(name)
        page.get_by_role("link", name=re.compile(name)).first.click()
        expect(page.get_by_role("heading", name=name, exact=True)).to_be_visible()

    def closed_sources():
        expect(answer.locator("details[open]")).to_have_count(0)
        expect(answer.locator("summary").first).to_be_visible()

    def unobscured(control):
        control.scroll_into_view_if_needed()
        expect(control).to_be_in_viewport()
        assert control.evaluate("""el => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }""")

    def check_contrast(control):
        colors = control.evaluate(r"""el => {
          const style = getComputedStyle(el);
          return [style.color, style.backgroundColor].map(c => c.match(/\d+/g).map(Number));
        }""")
        def luminance(rgb):
            def linear(v):
                v = v / 255
                return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
            return sum(linear(v) * coefficient for v, coefficient in zip(rgb, (.2126,.7152,.0722)))
        light, dark = sorted(map(luminance, colors), reverse=True)
        assert (light + .05) / (dark + .05) >= 4.5

    def ideas(name, sparse=False):
        trigger = button("Conversation ideas")
        trigger.focus()
        trigger.press("Enter")
        toggle = button("Hide ideas")
        expect(toggle).to_have_attribute("aria-expanded", "true")
        result = page.locator("#conversation-ideas-result")
        expect(result.get_by_role("heading", name="Saved conversation topics")).to_be_visible()
        expect(result).to_contain_text("No topics recorded." if sparse else "Met at a recording workshop")
        heading = result.get_by_role("heading")
        # Keep the result next to the control even when the portrait grows.
        assert 0 <= heading.bounding_box()["y"] - toggle.bounding_box()["y"] < 100
        expect(heading).to_be_in_viewport()
        screenshot("ideas-" + name)
        toggle.press("Space")
        expect(button("Conversation ideas")).to_have_attribute("aria-expanded", "false")
        expect(result.get_by_role("heading")).to_have_count(0)

    expect(box).to_have_count(1)
    for name in ("Attach a photo or text file", "Submit request"):
        bounds = button(name).bounding_box()
        assert min(bounds["width"], bounds["height"]) >= 44
    for activity in page.locator(".ra-starters button").all():
        check_contrast(activity)
    screenshot("home")
    if width == 1280:
        page.set_viewport_size({"width":820, "height":680})
        unobscured(button("Attach a photo or text file"))
        screenshot("home-intermediate")
        page.set_viewport_size({"width":820, "height":440})
        first = page.locator(".ra-starters button").first
        first.focus()
        expect(first).to_be_focused()
        unobscured(first)
        unobscured(button("Attach a photo or text file"))
        page.set_viewport_size({"width":width, "height":860})
    home_card = page.locator(".ra-attention-card").filter(has_text="Send the field guide")
    help_button = home_card.get_by_role("button", name=re.compile("Why this"))
    help_button.focus()
    source = home_card.get_by_role("region").get_by_role("link").first
    unobscured(source)
    page.keyboard.press("Escape")
    # A real Chromium paste takes the same DOM path as a keyboard submission.
    for paste in (False, True):
        request = "Can you help me get ready for my next chat?"
        enter(request, paste)
        expect(turns.last).to_contain_text(request)
        expect(box).to_have_attribute("placeholder", "Who are you meeting?")
        enter("Rowan" if paste else "Rowan Vale", paste)
        expect(answer).to_contain_text("Nov 15, 2026")
        visible = answer.inner_text()
        assert "book the studio and send the field guide" in visible
        assert "interview notes" not in visible
        evidence = answer.get_by_role("button", name=re.compile("Evidence for")).first
        expect(evidence).to_have_attribute("aria-expanded", "false")
        expect(answer.get_by_role("link", name="View saved memory")).to_have_count(0)
        screenshot("preparation")
        evidence.press("Enter")
        source = answer.get_by_role("region",name="Why I know this").get_by_role("link",name="View saved memory").first
        expect(source).to_be_visible()
        source.click()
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

    page.get_by_role("button", name=re.compile("^Find someone in my network")).click()
    enter("Do I know any CFOs?", True)
    expect(turns.last).to_have_text("You Do I know any CFOs?")
    expect(answer.get_by_role("link", name="Rowan Vale")).to_be_visible()
    expect(answer).to_contain_text("Explicitly recorded former role")
    enter("Any of those live near Denver?")
    expect(turns.last).to_have_text("You Any of those live near Denver?")
    expect(answer).to_contain_text("50 mi")
    expect(answer.get_by_role("link", name="Rowan Vale")).to_be_visible()
    expect(answer.get_by_role("link", name="Avery Lake")).to_have_count(0)
    done()

    enter("Who do I know within 50 miles of Denver?")
    expect(answer).to_contain_text("Open People")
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

    page.get_by_role("button", name=re.compile("^Prepare for a conversation")).click()
    enter("I meant Avery Lake.", True)
    expect(turns.last).to_have_text("You I meant Avery Lake.")
    expect(answer).to_contain_text("Did the trip to the coast go ahead?")
    expect(answer).to_contain_text("You had received the field journal.")
    done()
    open_person("Avery Lake")
    portrait = page.locator(".ra-portrait")
    expect(portrait.locator("summary").filter(has_text="Golf · Plays golf every Sunday")).to_have_count(1)
    expect(portrait.locator("summary").filter(has_text="Cedar Bay")).to_have_count(0)
    legacy = portrait.locator("summary").filter(has_text="textile conservation")
    expect(legacy).to_contain_text("Source unverified")
    legacy.click()
    expect(portrait.get_by_text(re.compile("The exact source for this wording is unavailable"))).to_be_visible()
    expect(portrait.get_by_role("link", name=re.compile("Linked background"))).to_be_visible()

    open_person("Quinn Reed")
    suggestion = button("Clarify household relationship")
    if width == 1280:
        expect(suggestion).to_be_visible()
        suggestion.click()
    else:
        button("Ask or update · Quinn Reed").click()
    role = "sibling" if width == 1280 else "roommate"
    enter("River is their "+role)
    expect(turns.last).to_have_text("You River is their "+role)
    expect(answer).to_contain_text("Reply yes to confirm")
    enter("Yes")
    expect(answer).to_contain_text("Confirmed the household relationship")
    done("Quinn Reed")
    expect(page.locator(".ra-portrait summary").filter(has_text=role.capitalize()+" · River")).to_be_visible()
    expect(button("Clarify household relationship")).to_have_count(0)

    open_person("Rowan Vale")
    expect(page.get_by_text("Contact details", exact=True)).to_be_visible()
    expect(page.get_by_role("heading", name="Work & projects")).to_be_visible()
    screenshot("rowan")
    ideas("rowan")
    claim = page.locator(".ra-portrait details").filter(has=page.locator("summary",has_text="Spouse · Ellis")).first
    claim.locator("summary").first.press("Enter")
    claim.get_by_role("link",name="Source details and reference").click()
    panel = page.locator("#saved-evidence")
    expect(panel).to_contain_text("Spouse · Ellis")
    expect(panel.get_by_text("Retained context from this source", exact=True)).to_be_visible()
    panel.get_by_text("Add a private source link",exact=True).click()
    panel.get_by_label("Private HTTPS link").fill("https://notes.example.test/fictional/studio")
    panel.get_by_role("button",name="Save source link").click()
    expect(panel.get_by_role("link",name="Open supplied source link")).to_have_attribute("href","https://notes.example.test/fictional/studio")
    panel.get_by_label("Private HTTPS link").fill("")
    panel.get_by_role("button",name="Save source link").click()
    expect(panel.get_by_role("link",name="Open supplied source link")).to_have_count(0)
    panel.get_by_role("link",name="Close evidence").click()
    ask_rowan = button("Ask or update · Rowan Vale")
    details = page.locator(".ra-contact-details")
    history_label = page.locator("#history-heading > summary").inner_text()
    assert "Nov 15, 2026" in history_label
    ask_rowan.click()
    expect(box).to_have_attribute("placeholder", "Ask or update · Rowan Vale")
    expect(page.get_by_text("Free-form AI edits are unavailable offline.", exact=False)).to_be_visible()
    address = "rowan.updated@example.test"
    enter("Email: " + address)
    expect(answer).to_contain_text("Contact details updated.")
    done("Rowan Vale")
    expect(details).not_to_have_attribute("open", "")
    # The current address and its date are visible at a glance. Other recorded
    # addresses remain inside the closed contact details.
    primary_email = page.locator(".ra-identity > dl > div").filter(has=page.locator("dt", has_text="Email"))
    expect(primary_email.locator("dd")).to_have_text(address)
    expect(primary_email.locator("dt")).to_have_text(re.compile(r"Email · [A-Z][a-z]{2} \d{1,2}, \d{4}"))
    assert "rowan@example.test" not in page.locator(".ra-identity").inner_text()
    details.locator(":scope > summary").press("Enter")
    email_field = details.locator("summary").filter(has_text=address)
    unobscured(email_field)
    screenshot("updated-contact")
    expect(page.locator("#history-heading > summary")).to_have_text(history_label)

    # Hold the actual scoped update, leave the origin, then lose its response.
    # Retrying must use the same source ID even after the server committed.
    ask_rowan.click()
    scoped_url = page.url
    pending_contact = []
    def hold_contact(route):
        if route.request.method == "POST" and "next-action" in route.request.headers:
            pending_contact.append(route)
        else:
            route.continue_()
    page.route(scoped_url, hold_contact)
    batch = "Title: Studio Director\nCompany: Vale Studio"
    enter(batch)
    expect(box).to_be_disabled()
    button("Return to Rowan Vale").click()
    expect(page.get_by_role("button", name=re.compile("Resume Rowan Vale"))).to_be_visible()
    page.get_by_role("navigation", name="Primary navigation").get_by_role("link", name="Moments").click()
    assert len(pending_contact) == 1
    response = pending_contact[0].fetch()
    assert response.ok
    pending_contact[0].abort()
    page.unroute(scoped_url, hold_contact)
    expect(page).to_have_url(ORIGIN + "/moments")
    open_person("Rowan Vale")
    page.get_by_role("button", name=re.compile("Resume Rowan Vale")).click()
    expect(box).to_have_value(batch)
    expect(page.locator(".ra-dialogue:visible").get_by_role("alert")).to_contain_text("could not be confirmed")
    box.press("Enter")
    expect(answer).to_contain_text("Contact details updated.")
    receipt = answer.get_by_role("link", name="View record")
    source_id = receipt.get_attribute("href").split("contactUpdated=")[1]
    assert source_id in response.text()
    receipt.click()
    expect(page.get_by_role("status").filter(has_text="Confirmed: Title: Studio Director · Company: Vale Studio")).to_be_visible()
    expect(page.locator("#history-heading > summary")).to_have_text(history_label)
    page.get_by_role("button", name=re.compile("Resume Rowan Vale")).click()
    done("Rowan Vale")
    ask_rowan.click()
    for invalid in ["Kit Finch’s email is wrong@example.test", "Email: not-an-address",
                    "Hypothetically, their email is wrong@example.test",
                    "Email: wrong@example.test\nCompany: Maybe Vale"]:
        enter(invalid)
        expect(page.locator(".ra-dialogue:visible")).to_contain_text(re.compile("Nothing was changed|Nothing was saved|couldn't safely", re.I))
        expect(box).to_have_value(invalid)
    box.fill("")
    done("Rowan Vale")
    if not details.evaluate("el => el.open"):
        details.locator(":scope > summary").click()
    expect(details.locator("summary").filter(has_text=address)).to_be_visible()
    expect(details.locator("summary").filter(has_text="wrong@example.test")).to_have_count(0)
    expect(page.locator("#history-heading > summary")).to_have_text(history_label)
    ask_rowan.click()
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
    ideas("kit", sparse=True)
    button("Ask or update · Kit Finch").click()
    enter("Email: " + address)
    expect(page.locator(".ra-dialogue:visible")).to_contain_text("already associated with another saved person")
    expect(box).to_have_value("Email: " + address)
    box.fill("")
    done("Kit Finch")
    page.get_by_text("Contact details", exact=True).click()
    expect(page.locator(".ra-contact-details")).not_to_contain_text(address)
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
    if width == 1280:
        expect(answer).to_contain_text("Here’s what I’m taking away from this")
        expect(answer).to_contain_text("Your plan")
    enter("What is their spouse’s name?", True)
    expect(answer).to_contain_text("Ellis.")
    done()
    open_person("Ari Reed")
    expect(page.locator(".ra-portrait summary").filter(has_text="Spouse · Ellis").first).to_be_visible()
    expect(page.locator(".ra-portrait summary").filter(has_text="making ceramic bowls").first).to_be_visible()
    screenshot("ari")

    nav("Home")
    enter("Here’s my November 11, 2020 conversation with Cora Pine.\nMe: Hello.\nThem: I enjoy making lanterns.", True)
    button("Continue").or_(answer.get_by_role("link", name="View record")).first.wait_for()
    if button("Continue").is_visible():
        button("Continue").click()
    expect(box).to_have_value("")
    done()
    open_person("Cora Pine")
    expect(page.locator(".ra-portrait summary").filter(has_text="making lanterns").filter(has_text="Nov 11, 2020")).to_be_visible()
    expect(page.get_by_text("Where you left off", exact=True)).to_have_count(0)

    # Upload the same export: only the material label may enter a completed turn.
    nav("Home")
    page.locator(".ra-composer:visible input[type=file]").set_input_files({
        "name":"fixture-transcript.txt","mimeType":"text/plain","buffer":TRANSCRIPT.encode()})
    expect(box).to_have_value(TRANSCRIPT)
    button("Remove text file").click()
    expect(box).to_have_value("")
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
    search = page.get_by_placeholder("Search or ask about your network")
    search.fill("Who do I know within 50 miles of Denver?")
    button("Add search criterion").click()
    denver = button("Remove Within 50 mi of Denver, CO")
    expect(denver).to_be_visible()
    for excluded in ("Lane Moss", "Avery Lake", "Kit Finch", "Quinn Reed"):
        expect(page.get_by_role("link", name=re.compile(excluded))).to_have_count(0)
    expect(page.get_by_role("link", name=re.compile("Rowan Vale"))).to_be_visible()
    expect(page.get_by_text(re.compile("no usable home city and cannot be assessed"))).to_be_visible()
    denver.click()
    search.fill("Rowan")
    button("Add search criterion").click()
    rowan_filter = button("Remove Rowan")
    search.fill("Within 36 km of Springfield")
    button("Add search criterion").click()
    expect(button("Springfield, MA")).to_be_focused()
    button("Cancel").click()
    expect(rowan_filter).to_be_visible()
    expect(search).to_have_value("")
    expect(search).to_be_focused()
    search.fill("Within 36 km of Missingville")
    button("Add search criterion").click()
    expect(page.get_by_role("status").filter(has_text="couldn't resolve")).to_be_visible()
    expect(rowan_filter).to_be_visible()
    search.fill("Within 36 km of Springfield")
    button("Add search criterion").click()
    expect(rowan_filter).to_be_visible()
    expect(page.get_by_role("link", name=re.compile("Rowan Vale"))).to_be_visible()
    expect(button("Springfield, IL")).to_be_in_viewport()
    screenshot("city-choice")
    button("Springfield, IL").press("Enter")
    springfield = button("Remove Within 36 km of Springfield, IL")
    expect(springfield).to_be_visible()
    expect(rowan_filter).to_be_visible()
    expect(page.get_by_role("link", name=re.compile("Rowan Vale"))).to_have_count(0)
    springfield.click()
    expect(page.get_by_role("link", name=re.compile("Rowan Vale"))).to_be_visible()
    rowan_filter.click()
    search.fill("Who do I know within 50 miles of Denver, CO?")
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
    parser.add_argument("--port", type=int, default=3002)
    args = parser.parse_args()
    ORIGIN = "http://127.0.0.1:" + str(args.port)
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        for width in (1280, 390):
            check(chromium, width, args.screenshots)
            print(f"PASS fictional routes at {width}px", flush=True)
        # More than one ranked opportunity can surface as the preceding one
        # is dismissed. Exercise the genuine empty projection on this fixture.
        quiet = chromium.new_page()
        quiet.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).hostname=="127.0.0.1" else route.abort())
        quiet.goto(ORIGIN)
        for _ in range(20):
            dismiss = quiet.get_by_role("button", name=re.compile("Dismiss suggestion"))
            if not dismiss.count():
                break
            with quiet.expect_response(lambda r: r.request.method == "POST"):
                dismiss.first.click()
            expect(quiet.locator(".ra-attention-section")).to_have_attribute("aria-busy", "false")
        expect(quiet.get_by_text("Nothing worth suggesting yet.")).to_be_visible()
        close_receipt = quiet.get_by_role("button", name="Close dismissal receipt")
        if close_receipt.is_visible():
            close_receipt.click()
        for width in (1280,390):
            quiet.set_viewport_size({"width":width,"height":860})
            expect(quiet.locator(".ra-composer textarea:visible")).to_have_count(1)
            if args.screenshots:
                quiet.screenshot(path=str(args.screenshots / f"home-quiet-{width}.png"))
        quiet.close()
        chromium.close()
