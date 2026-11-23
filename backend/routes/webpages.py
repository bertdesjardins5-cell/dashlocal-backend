"""Public web pages for the live site root (landing-page buttons): welcome, Track Order, Store sign-in.
Served at /, /track, /store on the live host, and at /api/web/... too (the preview only routes /api to the backend)."""
from datetime import datetime
from html import escape
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse

from core import HTML_CSP
from routes import stops as stop_routes
from routes.legal import page
from services import realtime

router = APIRouter()
TZ = ZoneInfo("America/Toronto")
PLAY_URL = "https://play.google.com/store/apps/details?id=com.emergent.arrivewise.ue3on3"
CSP = HTML_CSP.replace("form-action 'none'", "form-action 'self'")
EXTRA_CSS = """<style>.btn{display:inline-block;background:#D7262E;color:#fff!important;font-family:Arial,sans-serif;font-weight:700;
text-decoration:none;padding:14px 22px;border-radius:8px;border:0;font-size:16px;cursor:pointer;margin:6px 8px 6px 0}
.btn.dark{background:#333335}input{width:100%;box-sizing:border-box;font-size:18px;padding:12px;border:2px solid #ccc;border-radius:8px;margin:4px 0 12px;
font-family:Arial,sans-serif}label{font-family:Arial,sans-serif;font-weight:700;font-size:14px}.err{background:#FDECEC;border-left:4px solid #D7262E;
padding:12px 14px;border-radius:6px;font-family:Arial,sans-serif}.big{font-family:Arial,sans-serif;font-size:26px;font-weight:800;margin:4px 0}</style>"""


def html(title: str, body: str, cache: bool = True) -> HTMLResponse:
    r = page(title, EXTRA_CSS + body)
    r.headers["Content-Security-Policy"] = CSP
    if not cache:
        r.headers["Cache-Control"] = "no-store"
    return r


def links(prefix: str) -> str:
    return (f'<p class="upd" style="margin-top:18px"><a href="{prefix}/">Home</a> · <a href="{prefix}/track">Track an order</a> · '
            f'<a href="{prefix}/store">Store sign-in</a> · <a href="/api/privacy-policy">Privacy</a> · <a href="/api/terms">Terms</a></p>')


def welcome(prefix: str) -> HTMLResponse:
    return html("Local delivery", f"""<h1>Same-day local delivery</h1><p class="upd">Kitchener-Waterloo shops and pharmacies</p>
<div class="card"><h2>Waiting for a delivery?</h2><p>Enter the tracking code from your text or email to see where your order is.</p>
<a class="btn" href="{prefix}/track">Track my order</a></div>
<div class="card"><h2>Shops and pharmacies</h2><p>Book deliveries, upload orders and download invoices in the DashLocal app.</p>
<a class="btn dark" href="{prefix}/store">Store sign-in</a></div>{links(prefix)}""")


def track_form(prefix: str, code: str = "", error: str = "") -> HTMLResponse:
    err = f'<p class="err">{escape(error)}</p>' if error else ""
    return html("Track your order", f"""<h1>Track your order</h1><p class="upd">Use the code from your DashLocal text or email</p>
<div class="card">{err}<form method="post" action="{prefix}/track">
<label for="code">Tracking code</label><input id="code" name="code" value="{escape(code)}" maxlength="20" autocapitalize="characters" autocomplete="off" required>
<label for="last4">Last 4 digits of your phone number</label><input id="last4" name="last4" inputmode="numeric" pattern="[0-9]{{4}}" maxlength="4" autocomplete="off" required>
<button class="btn" type="submit">Show my delivery</button></form>
<p class="upd">We ask for the last 4 digits so only you can see your delivery address.</p></div>{links(prefix)}""", cache=False)


def nice_time(iso: str) -> str:
    return datetime.fromisoformat(iso).astimezone(TZ).strftime("%-I:%M %p")


async def track_result(prefix: str, code: str, last4: str, request: Request) -> HTMLResponse:
    code = " ".join(code.split()).upper()
    try:
        priv = await stop_routes.verify_order(code, stop_routes.Last4In(last4=last4), request)  # same lockout rules as the app
        t = await realtime.tracking_payload(code)
    except HTTPException as e:
        return track_form(prefix, code, str(e.detail))
    s = t["stop"]
    status = s.get("status")
    if status == "delivered":
        headline = "Delivered"
    elif status == "failed":
        headline = "Delivery attempt unsuccessful"
    elif t.get("eta_minutes") == 0:
        headline = "Your driver has arrived"
    elif t.get("eta_time") and t.get("eta_minutes") is not None:
        headline = f"Arriving around {nice_time(t['eta_time'])}"
    else:
        headline = t.get("alert") or "Order received"
    rows = [f"<p><b>For:</b> {escape(priv.get('customer_name') or '')}</p>", f"<p><b>Address:</b> {escape(priv.get('address') or '')}</p>"]
    if t.get("alert") and t["alert"] != headline:
        rows.append(f"<p><b>Status:</b> {escape(t['alert'])}</p>")
    if t.get("stops_away") and status == "pending":
        rows.append(f"<p><b>Stops before yours:</b> {t['stops_away']}</p>")
    if t.get("driver") and status in ("pending", "arrived"):
        rows.append(f"<p><b>Driver:</b> {escape(t['driver']['name'])}</p>")
    if s.get("window_label"):
        rows.append(f"<p><b>Delivery window:</b> {escape(s['window_label'])}</p>")
    return html("Your delivery", f"""<h1>Your delivery</h1><p class="upd">Tracking code {escape(code)}</p>
<div class="card"><p class="big">{escape(headline)}</p>{"".join(rows)}
<form method="post" action="{prefix}/track"><input type="hidden" name="code" value="{escape(code)}"><input type="hidden" name="last4" value="{escape(last4)}">
<button class="btn dark" type="submit">Refresh</button></form>
<p class="upd">For live map tracking, delivery notes and photo proof, open the DashLocal app.</p></div>{links(prefix)}""", cache=False)


def store_page(prefix: str) -> HTMLResponse:
    return html("Store sign-in", f"""<h1>Store sign-in</h1><p class="upd">For shops and pharmacies using DashLocal</p>
<div class="card"><h2>Sign in in the DashLocal app</h2><p>Booking deliveries, uploading orders, invoices and receipts all live in the DashLocal app.
Open it and tap <b>Merchant sign in</b>, then use the email and password DashLocal set up for your store.</p>
<a class="btn" href="{PLAY_URL}">Get it on Google Play</a></div>
<div class="card"><h2>Forgot your password, or new to DashLocal?</h2><p>Contact DashLocal dispatch and we'll reset your password or set up your store.</p></div>{links(prefix)}""")


for prefix in ("", "/api/web"):
    def _bind(p: str):
        router.add_api_route(f"{p}/" if p else "/", lambda: welcome(p), methods=["GET"], response_class=HTMLResponse, include_in_schema=False)
        router.add_api_route(f"{p}/track", lambda: track_form(p), methods=["GET"], response_class=HTMLResponse, include_in_schema=False)
        router.add_api_route(f"{p}/store", lambda: store_page(p), methods=["GET"], response_class=HTMLResponse, include_in_schema=False)

        async def post_track(request: Request, code: str = Form(""), last4: str = Form("")):
            return await track_result(p, code, last4.strip(), request)
        router.add_api_route(f"{p}/track", post_track, methods=["POST"], response_class=HTMLResponse, include_in_schema=False)
    _bind(prefix)
