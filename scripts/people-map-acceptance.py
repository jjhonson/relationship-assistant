"""Exercise a fresh loopback people-map release preview with fictional records."""
import argparse
from pathlib import Path
import re
import shutil
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def check(browser, width, captures):
    context = browser.new_context(viewport={"width": width, "height": 880}, has_touch=width == 390)
    context.route("**/*", lambda route: route.continue_() if urlsplit(route.request.url).hostname == "127.0.0.1" else route.abort())
    page = context.new_page()
    page.goto("http://127.0.0.1:3002/relationships")
    expect(page.get_by_text("Fictional development", exact=True)).to_be_visible()
    button = lambda label: page.get_by_role("button", name=label, exact=True)
    search = page.get_by_placeholder("Search or ask about your network")
    expect(page.get_by_role("link", name=re.compile("Eden Brook.*Possible city"))).to_be_visible()
    button("Map").click()
    expect(page.get_by_text("7 of 13 mapped · 7 cities")).to_be_visible()
    for count in ["6 recorded", "1 possible", "6 unmapped"]:
        expect(page.get_by_text(count, exact=True)).to_be_visible()
    canvas = page.get_by_role("group", name=re.compile("^Map viewport"))
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    if captures:
        page.screenshot(path=str(captures / f"after-{width}.png"), animations="disabled")
    possible = page.get_by_role("button", name=re.compile("Reykjavík.*0 recorded, 1 possible"))
    possible.focus()
    possible.press("Enter")
    expect(page.get_by_role("link", name="Eden Brook")).to_be_visible()
    expect(page.get_by_text("Possible city ·", exact=False).last).to_be_visible()
    transform = canvas.locator("svg > g")
    start = transform.get_attribute("transform")
    canvas.focus()
    canvas.press("+")
    assert transform.get_attribute("transform") != start
    moved = transform.get_attribute("transform")
    canvas.press("ArrowRight")
    assert transform.get_attribute("transform") != moved
    frame = canvas.bounding_box()
    x, y = frame["x"] + 22, frame["y"] + 24
    moved = transform.get_attribute("transform")
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 14, y + 10, steps=4)
    page.mouse.up()
    assert transform.get_attribute("transform") != moved
    page.get_by_role("button", name=re.compile("^Fit people")).click()
    expect(transform).to_have_attribute("transform", start)
    summary = page.locator("summary").filter(has_text="Not on the map (6)")
    summary.focus()
    summary.press("Enter")
    expect(page.get_by_role("heading", name="Home observations disagree (1)")).to_be_visible()
    expect(page.get_by_role("heading", name="No home location recorded (2)")).to_be_visible()
    page.get_by_role("link", name="Lane Moss").click()
    expect(page.get_by_role("heading", name="Lane Moss", exact=True)).to_be_visible()
    expect(page.locator("#home-city")).to_be_visible()
    expect(page.locator("#home-city details").first).to_have_attribute("open", "")
    expect(page.get_by_text("Newer evidence differs", exact=False)).to_be_visible()
    button("Confirm or correct home city").click()
    expect(page.locator(".ra-composer textarea:visible")).to_have_value("Home location: ")
    page.goto("http://127.0.0.1:3002/relationships")
    button("Filters").click()
    location = page.get_by_label("Home location", exact=True)
    location.select_option("possible")
    expect(page.get_by_role("link", name=re.compile("Eden Brook"))).to_be_visible()
    button("Map").click()
    expect(page.get_by_text("1 of 1 mapped · 1 city")).to_be_visible()
    location.select_option("unknown")
    expect(page.get_by_text("0 of 2 mapped · 0 cities")).to_be_visible()
    button("Clear all").click()
    search.fill("Who do I know within 50 miles of Denver?")
    search.press("Enter")
    expect(button("Remove Within 50 mi of Denver, CO")).to_be_visible()
    expect(page.get_by_text("2 of 2 mapped · 2 cities")).to_be_visible()
    expect(page.get_by_text(re.compile("7 otherwise matching people have no usable home city"))).to_be_visible()
    search.fill("Mara")
    search.press("Enter")
    expect(page.get_by_text("1 of 1 mapped · 1 city")).to_be_visible()
    button("List").click()
    expect(page.get_by_role("link", name=re.compile("Mara Vale"))).to_be_visible()
    expect(page.get_by_role("link", name=re.compile("Tao Birch"))).to_have_count(0)
    button("Clear all").click()
    page.get_by_label("Sort", exact=True).select_option("first-name")
    rows = page.get_by_role("region", name="Saved relationships").locator("li a")
    expect(rows.first).to_contain_text("Ash Fern")
    expect(rows).to_have_count(13)
    search.fill("Fictional-no-such-name")
    button("Map").click()
    expect(page.get_by_text("No matching relationships.", exact=True)).to_be_visible()
    context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        for width in (1280, 390):
            check(browser, width, args.screenshots)
            print(f"PASS People at {width}px", flush=True)
        browser.close()
