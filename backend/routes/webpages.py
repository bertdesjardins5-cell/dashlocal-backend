"""Public web pages for the live site: the full DashLocal web app (same screens as the phone app, built into
backend/webapp by scripts/build_web_portal.sh), plus a lightweight Track Order page with a live map and /store.
Served at /, /track, /store on the live host, and at /api/web/... too (the preview only routes /api to the backend)."""
import secrets
from datetime import datetime
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse

from core import HTML_CSP
from routes import stops as stop_routes
from routes.legal import page
from services import realtime

router = APIRouter()
TZ = ZoneInfo("America/Toronto")
WEBAPP = Path(__file__).resolve().parents[1] / "webapp"
PLAY_URL = "https://play.google.com/store/apps/details?id=com.emergent.arrivewise.ue3on3"
CSP = HTML_CSP.replace("form-action 'none'", "form-action 'self'")
EXTRA_CSS = """<style>.btn{display:inline-block;background:#D7262E;color:#fff!important;font-family:Arial,sans-serif;font-weight:700;
text-decoration:none;padding:14px 22px;border-radius:8px;border:0;font-size:16px;cursor:pointer;margin:6px 8px 6px 0}
.btn.dark{background:#333335}input{width:100%;box-sizing:border-box;font-size:18px;padding:12px;border:2px solid #ccc;border-radius:8px;margin:4px 0 12px;
font-family:Arial,sans-serif}label{font-family:Arial,sans-serif;font-weight:700;font-size:14px}.err{background:#FDECEC;border-left:4px solid #D7262E;
padding:12px 14px;border-radius:6px;font-family:Arial,sans-serif}.big{font-family:Arial,sans-serif;font-size:26px;font-weight:800;margin:4px 0}</style>"""


def html(title: str, body: str, cache: bool = True, csp: str = CSP) -> HTMLResponse:
    r = page(title, EXTRA_CSS + body)
    r.headers["Content-Security-Policy"] = csp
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
    if t.get("alert") and t["alert"] != headline and not (t.get("stops_away") and "stop" in t["alert"].lower()):
        rows.append(f"<p><b>Status:</b> {escape(t['alert'])}</p>")
    if t.get("stops_away") and status == "pending":
        rows.append(f"<p><b>Stops before yours:</b> {t['stops_away']}</p>")
    if t.get("driver") and status in ("pending", "arrived"):
        rows.append(f"<p><b>Driver:</b> {escape(t['driver']['name'])}</p>")
    if s.get("window_label"):
        rows.append(f"<p><b>Delivery window:</b> {escape(s['window_label'])}</p>")
    if status == "delivered":
        if s.get("delivered_at"):
            rows.append(f"<p><b>Delivered at:</b> {nice_time(s['delivered_at'])} on {datetime.fromisoformat(s['delivered_at']).astimezone(TZ).strftime('%a %b %-d')}</p>")
        if priv.get("pod_photo_url"):  # short-lived signed link (2 h), same site, so img-src 'self' covers it
            rows.append(f'<p><b>Doorstep photo:</b></p><img src="{escape(priv["pod_photo_url"])}" alt="Photo of your delivery at the door" '
                        'style="width:100%;max-height:420px;object-fit:cover;border-radius:12px;background:#eee" data-testid="pod-photo">'
                        '<p class="upd">Photo taken by your driver at drop-off.</p>')
        elif s.get("has_signature"):
            rows.append("<p><b>Proof:</b> signed for at the door.</p>")
    live = status in ("pending", "arrived") and t.get("driver") and t["driver"].get("lat") is not None and priv.get("lat") is not None
    nonce = secrets.token_urlsafe(16)
    map_html, csp = "", CSP
    if live:
        # Leaflet + OpenStreetMap; the page polls the public tracking feed (driver position only) every 15 s
        csp = (CSP.replace("default-src 'none'", f"default-src 'none'; script-src 'nonce-{nonce}' https://unpkg.com; connect-src 'self'")
               .replace("img-src 'self' data:", "img-src 'self' data: https://server.arcgisonline.com https://unpkg.com")
               .replace("style-src 'unsafe-inline'", "style-src 'unsafe-inline' https://unpkg.com"))
        map_html = f"""<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<div id="map" style="height:300px;border-radius:12px;margin-top:14px"></div><p class="upd" id="seen">Driver location updates every 15 seconds.</p>
<script nonce="{nonce}" src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<script nonce="{nonce}">(function(){{var home=[{priv['lat']},{priv['lng']}],drv=[{t['driver']['lat']},{t['driver']['lng']}];
var map=L.map('map',{{zoomControl:true,attributionControl:true}});
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{{z}}/{{y}}/{{x}}',{{maxZoom:19,attribution:'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, OpenStreetMap contributors'}}).addTo(map);
var pin=function(c,t){{return L.divIcon({{className:'',html:'<div style="position:absolute;transform:translate(-50%,-50%);background:'+c+';color:#fff;font:700 12px Arial;padding:6px 8px;border-radius:14px;border:2px solid #fff;white-space:nowrap">'+t+'</div>',iconSize:[0,0]}})}};
L.marker(home,{{icon:pin('#333335','You')}}).addTo(map);var d=L.marker(drv,{{icon:pin('#D7262E','Driver')}}).addTo(map);
map.fitBounds([home,drv],{{padding:[60,60],maxZoom:16}});
setInterval(function(){{fetch('/api/track/{escape(code)}').then(function(r){{return r.json()}}).then(function(j){{
if(j.driver&&j.driver.lat!=null){{d.setLatLng([j.driver.lat,j.driver.lng]);document.getElementById('seen').textContent='Driver location updated '+new Date().toLocaleTimeString('en-CA',{{hour:'numeric',minute:'2-digit',timeZone:'America/Toronto'}})+'.'}}
if(j.stop&&j.stop.status!=='{status}'){{location.reload()}}}}).catch(function(){{}})}},15000)}})();</script>"""
    return html("Your delivery", f"""<h1>Your delivery</h1><p class="upd">Tracking code {escape(code)}</p>
<div class="card"><p class="big">{escape(headline)}</p>{"".join(rows)}{map_html}
<form method="post" action="{prefix}/track"><input type="hidden" name="code" value="{escape(code)}"><input type="hidden" name="last4" value="{escape(last4)}">
<button class="btn dark" type="submit">Refresh</button></form>
<p class="upd">For delivery notes and more, open the DashLocal app.</p></div>{links(prefix)}""", cache=False, csp=csp)


def store_page(prefix: str) -> HTMLResponse:
    return html("Store sign-in", f"""<h1>Store sign-in</h1><p class="upd">For shops and pharmacies using DashLocal</p>
<div class="card"><h2>Sign in in the DashLocal app</h2><p>Booking deliveries, uploading orders, invoices and receipts all live in the DashLocal app.
Open it and tap <b>Merchant sign in</b>, then use the email and password DashLocal set up for your store.</p>
<a class="btn" href="{PLAY_URL}">Get it on Google Play</a></div>
<div class="card"><h2>Forgot your password, or new to DashLocal?</h2><p>Contact DashLocal dispatch and we'll reset your password or set up your store.</p></div>{links(prefix)}""")


def spa_index() -> FileResponse:
    return FileResponse(WEBAPP / "index.html", media_type="text/html", headers={"Cache-Control": "no-cache"})


for prefix in ("", "/api/web"):
    def _bind(p: str):
        if not p:  # live site: the web app takes "/" and the store sign-in once it's built
            router.add_api_route("/", lambda: spa_index() if (WEBAPP / "index.html").exists() else welcome(p), methods=["GET"], include_in_schema=False)
            router.add_api_route("/store", lambda: RedirectResponse("/sign-in/merchant", 302) if (WEBAPP / "index.html").exists() else store_page(p),
                                 methods=["GET"], include_in_schema=False)
        else:
            router.add_api_route(f"{p}/", lambda: welcome(p), methods=["GET"], response_class=HTMLResponse, include_in_schema=False)
            router.add_api_route(f"{p}/store", lambda: store_page(p), methods=["GET"], response_class=HTMLResponse, include_in_schema=False)
        router.add_api_route(f"{p}/track", lambda: track_form(p), methods=["GET"], response_class=HTMLResponse, include_in_schema=False)

        async def post_track(request: Request, code: str = Form(""), last4: str = Form("")):
            return await track_result(p, code, last4.strip(), request)
        router.add_api_route(f"{p}/track", post_track, methods=["POST"], response_class=HTMLResponse, include_in_schema=False)
    _bind(prefix)


@router.get("/{path:path}", include_in_schema=False)
async def web_app(path: str):
    """Web app files and deep links (/merchant/mer-1, /customer/MD1001 ...). Registered last, never answers /api."""
    if path.startswith("api/") or path == "api" or not (WEBAPP / "index.html").exists():
        raise HTTPException(404, "Not Found")
    f = (WEBAPP / path).resolve()
    if f.is_file() and WEBAPP.resolve() in f.parents:
        cache = "public, max-age=31536000, immutable" if path.startswith("_expo/static/") else "public, max-age=3600"
        return FileResponse(f, headers={"Cache-Control": cache})
    return spa_index()
