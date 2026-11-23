"""Callback requests from the public website: a visitor leaves a name and number, dispatch gets an email and a text."""
import re
import uuid
from html import escape
from typing import Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from core import ADMIN_ONLY, db, logger, now_iso
from routes import auth, onboarding
from routes import merchants as merchant_routes
from routes import stops as stop_routes
from services import realtime

router = APIRouter(prefix="/api")


BEST_TIMES = {"anytime": "Any time", "morning": "Morning (9–12)", "afternoon": "Afternoon (12–5)", "evening": "Evening (5–8)"}


class CallbackIn(BaseModel):
    name: str = Field(max_length=80)
    phone: str = Field(max_length=30)
    business: str = Field("", max_length=120)
    message: str = Field("", max_length=500)
    best_time: str = "anytime"
    website: str = ""  # honeypot: real visitors never see or fill this


@router.post("/callback-requests")
async def request_callback(body: CallbackIn, request: Request):
    """Public. 5 requests per device per 15 minutes."""
    limits = [(f"cb:{auth.client_ip(request)}", 5)]
    atts = await auth.check_lockout(limits)
    await auth.record_failure(limits, atts)  # every request counts towards the limit
    ok = {"ok": True, "message": "Thanks! DashLocal dispatch will call you back shortly."}
    if body.website.strip():
        return ok
    name, business, message = (" ".join(v.split()) for v in (body.name, body.business, body.message))
    phone = merchant_routes.normalize_phone(body.phone)
    if len(name) < 2:
        raise HTTPException(400, "Enter your name")
    if not phone:
        raise HTTPException(400, "Enter a phone number we can call, e.g. 519-555-0123")
    if body.best_time not in BEST_TIMES:
        raise HTTPException(400, "Pick a time for us to call")
    doc = {"id": str(uuid.uuid4()), "name": name, "phone": phone, "business": business or None, "message": message or None,
           "best_time": body.best_time, "status": "new", "created_at": now_iso(), "sms_status": "pending"}
    await db.callback_requests.insert_one({**doc})
    base = (await db.settings.find_one({"key": "public_base"}, {"_id": 0}) or {}).get("value")
    realtime.spawn(notify_dispatch(doc, base))  # in the background so a slow email/text never delays the visitor
    return ok


async def notify_dispatch(doc: dict, base):
    status = await text_dispatch(doc)
    await db.callback_requests.update_one({"id": doc["id"]}, {"$set": {"sms_status": status}})
    name, phone, business, message = doc["name"], doc["phone"], doc.get("business") or "", doc.get("message") or ""
    rows = "".join(f"<p><b>{k}:</b> {escape(v)}</p>" for k, v in (("Name", name), ("Phone", phone), ("Best time to call", BEST_TIMES[doc["best_time"]]),
                                                                  ("Business", business), ("Message", message)) if v)
    await onboarding.notify_admin(f"Callback request from {name}", f"<p>Someone asked DashLocal to call them back.</p>{rows}", base)


async def text_dispatch(d: dict) -> str:
    """sent | no_dispatch_phone | not_configured | failed — never blocks the request."""
    to = await auth.dispatch_phone()
    if not to:
        return "no_dispatch_phone"
    try:
        tw = stop_routes.twilio_client()
    except Exception:
        return "not_configured"
    who = f"{d['name']}" + (f" ({d['business']})" if d.get("business") else "")
    body = f"DashLocal callback request: {who} at {d['phone']}, best time: {BEST_TIMES[d.get('best_time') or 'anytime'].lower()}." + (f" \"{d['message'][:120]}\"" if d.get("message") else "")
    try:
        await run_in_threadpool(lambda: tw.messages.create(to=to, from_=stop_routes.twilio_number(), body=body))
        return "sent"
    except Exception as e:
        logger.warning(f"Callback text to dispatch failed: {e}")
        return "failed"


@router.get("/admin/callback-requests", dependencies=ADMIN_ONLY)
async def list_callbacks():
    return await db.callback_requests.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)


class CallbackStatusIn(BaseModel):
    status: str


@router.put("/admin/callback-requests/{cid}", dependencies=ADMIN_ONLY)
async def set_callback_status(cid: str, body: CallbackStatusIn):
    if body.status not in ("new", "called"):
        raise HTTPException(400, "Unknown status")
    r = await db.callback_requests.update_one({"id": cid}, {"$set": {"status": body.status, "status_at": now_iso()}})
    if not r.matched_count:
        raise HTTPException(404, "Callback request not found")
    return {"ok": True}
