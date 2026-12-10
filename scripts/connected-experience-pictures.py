"""Capture one viewport against a freshly seeded connected-context preview on loopback."""
import argparse
from pathlib import Path
import re
import shutil
from urllib.parse import urlsplit,parse_qs
from playwright.sync_api import sync_playwright, expect
origin="http://127.0.0.1:3002"
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("stage",choices=("before","after"))
parser.add_argument("out",type=Path)
parser.add_argument("width",type=int,choices=(390,1280))
args=parser.parse_args()
stage=args.stage
out=args.out
out.mkdir(parents=True,exist_ok=True)
before=stage=="before"
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which("chromium"))
    width=args.width
    ctx=browser.new_context(viewport={"width":width,"height":880},has_touch=width==390,service_workers="block",reduced_motion="reduce")
    ctx.route("**/*",lambda route:route.continue_() if urlsplit(route.request.url).netloc=="127.0.0.1:3002" else route.abort())
    p=ctx.new_page()
    p.set_default_timeout(15000)
    def goto(path="/"):
        p.goto(origin+path)
    def btn(name):
        return p.get_by_role("button",name=name,exact=True)
    def picture(name,anchor=None):
        if anchor is not None:
            anchor.evaluate("(el)=>el.scrollIntoView({block:'center'})")
        p.mouse.move(1,1)
        p.screenshot(path=str(out/f"{stage}-{width}-{name}.png"),animations="disabled")
    goto()
    btn("Remember something").click()
    field=p.locator(".ra-composer textarea:visible")
    field.fill("I'm organizing a neighborhood seed exchange.")
    picture("input",field)
    field.press("Enter")
    turn=p.locator(".ra-agent-turn:visible").last
    link=turn.get_by_role("link",name="View record" if before else "View saved moment")
    expect(link).to_be_visible()
    picture("moment",turn)
    link.click()
    p.wait_for_url("**/moments**")
    saved=p.locator("#moment-"+parse_qs(urlsplit(p.url).query)["saved"][0])
    expect(saved).to_be_visible()
    if not before:
        expect(saved).to_be_focused()
        expect(saved).to_be_in_viewport()
    picture("saved")
    goto()
    summary=p.locator("summary").filter(has_text="Calendar settings")
    summary.click()
    btn("Connect fictional studio calendar").click()
    p.get_by_label("Allow this calendar to show upcoming conversations when I refresh.").check()
    btn("Connect and refresh").click()
    upcoming=p.get_by_role("region",name="Upcoming conversations")
    expect(upcoming.get_by_role("link",name="Rowan Vale")).to_be_visible()
    goto()
    picture("calendar",upcoming)
    upcoming.get_by_role("link",name="Prepare for this meeting" if before else "Prepare for conversation").click()
    brief=p.locator("#preparation")
    expect(brief).to_have_attribute("open","")
    picture("preparation",brief)
    if before:
        goto()
        btn("Prepare for a conversation").click()
        field.fill("Rowan Vale")
        field.press("Enter")
        detail=p.locator(".ra-agent-turn:visible").last.locator("details").filter(has_text="Might open in December").first
        detail.locator("summary").click()
        picture("evidence",detail)
    else:
        control=brief.get_by_role("button",name=re.compile("Evidence for.*listening booth",re.I)).first
        control.click()
        popup=p.get_by_role("region",name="Why I know this")
        expect(popup.get_by_text("Original wording was not retained with this memory.")).to_be_visible()
        picture("evidence",popup)
    goto()
    summary.click()
    if not before:
        picture("settings",summary)
        p.get_by_text("Fictional testing controls",exact=True).click()
        p.get_by_label("Fictional schedule").select_option("partial")
        btn("Refresh upcoming conversations").click()
        expect(btn("Refresh calendar")).to_be_visible()
        summary.click()
        picture("refresh",btn("Refresh calendar"))
        summary.click()
    btn("Disconnect calendar").click()
    expect(btn("Connect fictional studio calendar")).to_be_visible()
    ctx.close()
    print(stage,width,flush=True)
    browser.close()
