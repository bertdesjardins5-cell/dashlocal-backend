"""Desktop Control Center data: delivery search, live driver positions, driver earnings."""
import csv
import io
import re
from datetime import date as date_cls, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from core import ADMIN_ONLY, db, issue_token, now_iso, require_admin as admin_user_dep, today_str
from routes import billing, linkpages
from routes.merchants import csv_safe

router = APIRouter(prefix="/api")

DELIVERY_FIELDS = {"_id": 0, "id": 1, "tracking_code": 1, "customer_name": 1, "address": 1, "status": 1, "route_id": 1, "merchant_id": 1,
                   "window_date": 1, "window_start": 1, "window_end": 1, "priority": 1, "delivered_at": 1, "created_at": 1, "erased_at": 1, "seq": 1}


@router.get("/admin/deliveries", dependencies=ADMIN_ONLY)
async def deliveries(q: str = "", date: Optional[str] = None, status: Optional[str] = None, limit: int = 100):
    """Search by customer name, address or tracking code (any day), or list one day's orders."""
    query: dict = {"erased_at": None}
    q = " ".join(q.split())[:80]
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [{"tracking_code": rx}, {"customer_name": rx}, {"address": rx}]
    else:
        day = date or today_str()
        rids = [r["id"] for r in await db.routes.find({"service_date": day}, {"_id": 0, "id": 1}).to_list(500)]
        query["$and"] = [{"$or": [{"window_date": day}, {"route_id": {"$in": rids}}]}]
    if status == "unassigned":
        query["route_id"] = None
        query["status"] = "pending"
    elif status:
        query["status"] = status
    docs = await db.stops.find(query, DELIVERY_FIELDS).to_list(2000)
    routes = {r["id"]: r for r in await db.routes.find({"id": {"$in": list({d["route_id"] for d in docs if d.get("route_id")})}},
                                                         {"_id": 0, "id": 1, "name": 1, "driver_id": 1, "service_date": 1}).to_list(2000)}
    for d in docs:  # newest day first (orders on a route take the route's day), then route order
        d["_day"] = d.get("window_date") or (routes.get(d.get("route_id") or "") or {}).get("service_date") or ""
    docs.sort(key=lambda d: (d["_day"], -(d.get("seq") or 0)), reverse=True)
    docs = docs[:min(max(limit, 1), 300)]
    drivers = {d["id"]: d["name"] for d in await db.drivers.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(200)}
    merchants = {m["id"]: m["name"] for m in await db.merchants.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(500)}
    out = []
    for d in docs:
        r = routes.get(d.get("route_id") or "")
        out.append({**{k: v for k, v in d.items() if k not in ("erased_at", "_day", "seq")}, "route_name": r["name"] if r else None,
                    "driver_name": drivers.get(r["driver_id"]) if r and r.get("driver_id") else None,
                    "merchant_name": merchants.get(d.get("merchant_id") or ""), "day": d["_day"] or None})
    return out


@router.get("/admin/live-drivers", dependencies=ADMIN_ONLY)
async def live_drivers():
    """Every driver's last reported position plus today's route progress (positions only update while their app is open)."""
    out = []
    async for d in db.drivers.find({"deleted": {"$ne": True}, "id": {"$ne": "drv-review"}}, {"_id": 0}):
        r = await db.routes.find_one({"driver_id": d["id"], "status": "active"}, {"_id": 0}) or \
            await db.routes.find_one({"driver_id": d["id"], "status": "planned", "service_date": today_str()}, {"_id": 0})
        prog = None
        if r:
            total = await db.stops.count_documents({"route_id": r["id"]})
            done = await db.stops.count_documents({"route_id": r["id"], "status": {"$in": ["delivered", "failed"]}})
            nxt = await db.stops.find_one({"route_id": r["id"], "status": {"$in": ["pending", "arrived"]}}, {"_id": 0, "address": 1, "customer_name": 1}, sort=[("seq", 1)])
            left = await db.stops.find({"route_id": r["id"], "status": {"$in": ["pending", "arrived"]}}, {"_id": 0, "lat": 1, "lng": 1, "seq": 1}).sort("seq", 1).to_list(200)
            prog = {"route_id": r["id"], "route_name": r["name"], "status": r["status"], "total": total, "done": done, "next_address": (nxt or {}).get("address"),
                    "remaining": [{"lat": x["lat"], "lng": x["lng"]} for x in left if x.get("lat") is not None]}
        out.append({"id": d["id"], "name": d["name"], "vehicle": d.get("vehicle"), "lat": d.get("lat"), "lng": d.get("lng"),
                    "updated_at": d.get("updated_at"), "route": prog})
    return sorted(out, key=lambda x: (x["route"] is None or x["route"]["status"] != "active", x["name"]))


# ---------------------------------------------------------------- driver earnings (estimate, not a payroll system)
PAY_DEFAULT = {"share_pct": 75.0, "failed_pct": 50.0}  # driver keeps 75% of drop + distance fee; a failed attempt earns 50% of that


async def get_pay() -> dict:
    s = await db.settings.find_one({"key": "driver_pay"}, {"_id": 0})
    return {**PAY_DEFAULT, **((s or {}).get("value") or {})}


class PayIn(BaseModel):
    share_pct: float = Field(ge=0, le=100)
    failed_pct: float = Field(ge=0, le=100)


@router.put("/admin/driver-pay", dependencies=ADMIN_ONLY)
async def set_pay(body: PayIn):
    await db.settings.update_one({"key": "driver_pay"}, {"$set": {"value": body.model_dump(), "updated_at": now_iso()}}, upsert=True)
    return await get_pay()


@router.get("/admin/driver-earnings", dependencies=ADMIN_ONLY)
async def driver_earnings(start: Optional[str] = None, end: Optional[str] = None):
    return await compute_earnings(start, end)


class EarningsLinkIn(BaseModel):
    start: str
    end: str


@router.post("/admin/driver-earnings/link")
async def earnings_link(body: EarningsLinkIn, u: dict = Depends(admin_user_dep)):
    """Short-lived (5 min) download link so the spreadsheet opens in a browser tab or the phone's browser without a sign-in header."""
    await compute_earnings(body.start, body.end)  # validates the dates
    tok = issue_token(u["id"], u["role"], purpose="earnings", minutes=5, start=body.start, end=body.end)
    return {"path": f"/api/admin/driver-earnings.csv?token={tok}", "expires_in": 300}


@router.get("/admin/driver-earnings.csv")
async def earnings_csv(token: str = ""):
    p = linkpages.download_payload(token, "earnings")
    if p.get("role") != "admin":
        raise linkpages.LinkPageError("earnings", "wrong", 403)
    e = await compute_earnings(p.get("start"), p.get("end"))
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Driver", "Period start", "Period end", "Delivered drops", "Failed attempts", "Km", "Drop + km fees (CAD)",
                f"Estimated pay (CAD) at {e['pay']['share_pct']:g}% / failed {e['pay']['failed_pct']:g}%"])
    for r in e["drivers"]:
        w.writerow([csv_safe(r["driver_name"]), e["start"], e["end"], r["delivered"], r["failed"], r["km"], f"{r['fees']:.2f}", f"{r['earnings']:.2f}"])
    w.writerow(["TOTAL", e["start"], e["end"], sum(r["delivered"] for r in e["drivers"]), sum(r["failed"] for r in e["drivers"]),
                round(sum(r["km"] for r in e["drivers"]), 1), f"{sum(r['fees'] for r in e['drivers']):.2f}", f"{e['total']:.2f}"])
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="dashlocal-driver-earnings-{e["start"]}-to-{e["end"]}.csv"', "Cache-Control": "no-store"})


async def compute_earnings(start: Optional[str], end: Optional[str]) -> dict:
    """Per driver for routes run between start and end (inclusive, YYYY-MM-DD; default: this week Mon–today).
    Pay = share % × (drop fee + distance fee) for delivered drops; failed attempts earn failed % of that. Priority surcharge and tax excluded."""
    today = date_cls.fromisoformat(today_str())
    try:
        s = date_cls.fromisoformat(start) if start else today - timedelta(days=today.weekday())
        e = date_cls.fromisoformat(end) if end else today
    except ValueError:
        raise HTTPException(400, "Dates must look like 2026-06-01")
    if e < s or (e - s).days > 92:
        raise HTTPException(400, "Pick a range of up to 3 months")
    pay = await get_pay()
    share, fpart = pay["share_pct"] / 100, pay["failed_pct"] / 100
    routes = await db.routes.find({"service_date": {"$gte": s.isoformat(), "$lte": e.isoformat()}, "driver_id": {"$ne": None}},
                                  {"_id": 0, "id": 1, "driver_id": 1}).to_list(5000)
    by_route = {r["id"]: r["driver_id"] for r in routes}
    drivers = {d["id"]: d["name"] for d in await db.drivers.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(200)}
    pricing_cache: dict = {}
    rows: dict = {}
    async for st in db.stops.find({"route_id": {"$in": list(by_route)}, "status": {"$in": ["delivered", "failed"]}}, {"_id": 0}):
        fee = st.get("fee")
        if not fee:
            mid = st.get("merchant_id")
            if mid not in pricing_cache:
                pricing_cache[mid] = await billing.get_pricing(mid)
            fee = billing.compute_fee(st, pricing_cache[mid])
        base = (fee.get("base") or 0) + (fee.get("distance_fee") or 0)
        did = by_route[st["route_id"]]
        row = rows.setdefault(did, {"driver_id": did, "driver_name": drivers.get(did, did), "delivered": 0, "failed": 0, "km": 0.0, "fees": 0.0, "earnings": 0.0})
        row["km"] += fee.get("km") or 0
        if st["status"] == "delivered":
            row["delivered"] += 1
            row["fees"] += base
            row["earnings"] += base * share
        else:
            row["failed"] += 1
            row["earnings"] += base * share * fpart
    out = sorted(({**r, "km": round(r["km"], 1), "fees": round(r["fees"], 2), "earnings": round(r["earnings"], 2)} for r in rows.values()),
                 key=lambda r: -r["earnings"])
    return {"start": s.isoformat(), "end": e.isoformat(), "pay": pay, "drivers": out,
            "total": round(sum(r["earnings"] for r in out), 2), "currency": "CAD"}
