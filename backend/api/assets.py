"""Assets & Property register.

Straight-line depreciation model.

Storage semantics
-----------------
* ``current_value`` stored in the DB is the **user's manual override** — or
  ``None`` (default) which means the value should be auto-computed from
  purchase_cost, purchase_date and depreciation_rate_pct at read time.
* On every read the API returns:
  - ``book_value``       — computed straight-line depreciated value at today.
  - ``current_value``    — the override if set, otherwise ``book_value``.
* On sell the gain/loss is calculated against the **depreciated book value at
  the sale date**, never against the raw purchase_cost.
"""

from __future__ import annotations

import uuid
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, field_validator

from server import db, get_current_user
from phase2 import _get_company_or_404, _now, _round2, _validate_date

router = APIRouter(prefix="/api")

ASSET_TYPES = [
    "Property",
    "Vehicle",
    "Machinery",
    "Equipment",
    "Furniture",
    "Electronics",
    "Other",
]
ASSET_STATUSES = ["In Use", "Sold", "Disposed"]


# ---------------------------------------------------------------------------
# Depreciation helper
# ---------------------------------------------------------------------------
def _book_value(
    purchase_cost: float,
    purchase_date: str,
    depreciation_rate_pct: Optional[float],
    as_of: Optional[str] = None,
) -> float:
    """Straight-line depreciated book value.

    ``book = cost × (1 − rate/100 × years_elapsed)``, floored at 0.
    Years can be fractional (day-based, /365.25). If depreciation rate is not
    set (0 or None), book value is simply purchase_cost.
    """
    cost = float(purchase_cost or 0)
    if not depreciation_rate_pct or float(depreciation_rate_pct) <= 0:
        return _round2(cost)
    try:
        pd = date.fromisoformat(purchase_date)
    except Exception:
        return _round2(cost)
    if as_of:
        try:
            ad = date.fromisoformat(as_of)
        except Exception:
            ad = date.today()
    else:
        ad = date.today()
    days_elapsed = max(0, (ad - pd).days)
    years_elapsed = days_elapsed / 365.25
    depreciation = cost * (float(depreciation_rate_pct) / 100.0) * years_elapsed
    book = cost - depreciation
    if book < 0:
        book = 0.0
    return _round2(book)


def _serialize_asset(doc: Dict[str, Any]) -> Dict[str, Any]:
    """Return a JSON-safe asset dict with computed ``current_value``/``book_value``.

    Uses stored ``current_value`` as an override if not None. Otherwise computes
    the depreciated book value at today.
    """
    stored_override = doc.get("current_value")
    book = _book_value(
        doc.get("purchase_cost", 0),
        doc.get("purchase_date"),
        doc.get("depreciation_rate_pct"),
    )
    if doc.get("status") == "Sold":
        current_value = 0.0
    elif stored_override is not None:
        current_value = _round2(float(stored_override))
    else:
        current_value = book
    out = dict(doc)
    out["current_value"] = current_value
    out["book_value"] = book
    return out


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------
class AssetBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str
    asset_type: str
    purchase_date: str
    purchase_cost: float
    current_value: Optional[float] = None
    depreciation_rate_pct: Optional[float] = None
    location: Optional[str] = None
    doc_number: Optional[str] = None
    status: str = "In Use"
    notes: Optional[str] = None

    @field_validator("name")
    @classmethod
    def _v_name(cls, v):
        if not v:
            raise ValueError("Name required.")
        return v[:120]

    @field_validator("asset_type")
    @classmethod
    def _v_type(cls, v):
        if v not in ASSET_TYPES:
            raise ValueError(f"Asset type must be one of {ASSET_TYPES}.")
        return v

    @field_validator("purchase_date")
    @classmethod
    def _v_pd(cls, v):
        return _validate_date(v)

    @field_validator("purchase_cost")
    @classmethod
    def _v_cost(cls, v):
        v = float(v)
        if v < 0:
            raise ValueError("Purchase cost cannot be negative.")
        return _round2(v)

    @field_validator("current_value")
    @classmethod
    def _v_cv(cls, v):
        if v is None:
            return None
        v = float(v)
        if v < 0:
            raise ValueError("Current value cannot be negative.")
        return _round2(v)

    @field_validator("depreciation_rate_pct")
    @classmethod
    def _v_dep(cls, v):
        if v is None:
            return None
        v = float(v)
        if v < 0 or v > 100:
            raise ValueError("Depreciation rate must be 0-100.")
        return round(v, 4)

    @field_validator("status")
    @classmethod
    def _v_status(cls, v):
        if v not in ASSET_STATUSES:
            raise ValueError(f"Status must be one of {ASSET_STATUSES}.")
        return v


class AssetUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: Optional[str] = None
    asset_type: Optional[str] = None
    purchase_date: Optional[str] = None
    purchase_cost: Optional[float] = None
    current_value: Optional[float] = None
    depreciation_rate_pct: Optional[float] = None
    location: Optional[str] = None
    doc_number: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None


class Asset(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    name: str
    asset_type: str
    purchase_date: str
    purchase_cost: float
    current_value: float
    book_value: float
    depreciation_rate_pct: Optional[float] = None
    location: Optional[str] = None
    doc_number: Optional[str] = None
    status: str
    sale_price: Optional[float] = None
    sale_date: Optional[str] = None
    gain_loss: Optional[float] = None
    notes: Optional[str] = None
    created_at: str
    updated_at: str


class SellAssetBody(BaseModel):
    sale_price: float
    sale_date: str

    @field_validator("sale_price")
    @classmethod
    def _v_sp(cls, v):
        v = float(v)
        if v < 0:
            raise ValueError("Sale price cannot be negative.")
        return _round2(v)

    @field_validator("sale_date")
    @classmethod
    def _v_sd(cls, v):
        return _validate_date(v)


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@router.get("/companies/{company_id}/assets", response_model=List[Asset])
async def list_assets(
    company_id: str,
    asset_type: Optional[str] = None,
    status: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    q: Dict[str, Any] = {"user_id": user["id"], "company_id": company_id}
    if asset_type:
        q["asset_type"] = asset_type
    if status:
        q["status"] = status
    docs = (
        await db.assets.find(q, {"_id": 0})
        .sort("purchase_date", -1)
        .to_list(1000)
    )
    return [_serialize_asset(d) for d in docs]


@router.post(
    "/companies/{company_id}/assets", response_model=Asset, status_code=201
)
async def create_asset(
    company_id: str, body: AssetBase, user: dict = Depends(get_current_user)
):
    from api.security import sanitize_text
    await _get_company_or_404(company_id, user["id"])
    # V4 F-05 V4 — strip tags on free-text fields.
    name = sanitize_text(body.name, max_len=120)
    if not name:
        raise HTTPException(status_code=400, detail="Name required.")
    now = _now()
    # Store user's explicit override only. None means auto-compute on read.
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": company_id,
        "name": name,
        "asset_type": body.asset_type,
        "purchase_date": body.purchase_date,
        "purchase_cost": body.purchase_cost,
        "current_value": body.current_value,  # None = auto
        "depreciation_rate_pct": body.depreciation_rate_pct,
        "location": sanitize_text(body.location, max_len=200),
        "doc_number": sanitize_text(body.doc_number, max_len=80),
        "status": body.status,
        "sale_price": None,
        "sale_date": None,
        "gain_loss": None,
        "notes": sanitize_text(body.notes, max_len=1000),
        "created_at": now,
        "updated_at": now,
    }
    await db.assets.insert_one(doc)
    return _serialize_asset(doc)


@router.put("/assets/{asset_id}", response_model=Asset)
async def update_asset(
    asset_id: str, body: AssetUpdate, user: dict = Depends(get_current_user)
):
    existing = await db.assets.find_one(
        {"id": asset_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Asset not found.")
    raw = body.model_dump(exclude_unset=True)
    update: Dict[str, Any] = {}
    for k, v in raw.items():
        if k == "asset_type" and v:
            if v not in ASSET_TYPES:
                raise HTTPException(status_code=400, detail="Invalid asset type.")
            update[k] = v
        elif k == "status" and v:
            if v not in ASSET_STATUSES:
                raise HTTPException(status_code=400, detail="Invalid status.")
            update[k] = v
        elif k == "purchase_date" and v:
            update[k] = _validate_date(v)
        elif k == "purchase_cost" and v is not None:
            v = float(v)
            if v < 0:
                raise HTTPException(status_code=400, detail="purchase_cost cannot be negative.")
            update[k] = _round2(v)
        elif k == "current_value":
            # Passing None here explicitly clears the override → auto-compute.
            if v is None:
                update[k] = None
            else:
                fv = float(v)
                if fv < 0:
                    raise HTTPException(status_code=400, detail="current_value cannot be negative.")
                update[k] = _round2(fv)
        elif k == "depreciation_rate_pct":
            if v is None:
                update[k] = None
            else:
                v = float(v)
                if v < 0 or v > 100:
                    raise HTTPException(status_code=400, detail="Depreciation rate 0-100.")
                update[k] = round(v, 4)
        elif k in ("name", "location", "doc_number", "notes"):
            from api.security import sanitize_text
            # V4 F-05 V4 — strip HTML from all free-text fields.
            caps = {"name": 120, "location": 200, "doc_number": 80, "notes": 1000}
            cleaned = sanitize_text(v, max_len=caps[k]) if v is not None else None
            if k == "name" and (v is not None) and not cleaned:
                raise HTTPException(status_code=400, detail="Name required.")
            update[k] = cleaned
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update.")
    update["updated_at"] = _now()
    await db.assets.update_one(
        {"id": asset_id, "user_id": user["id"]}, {"$set": update}
    )
    return _serialize_asset({**existing, **update})


@router.post("/assets/{asset_id}/sell", response_model=Asset)
async def sell_asset(
    asset_id: str, body: SellAssetBody, user: dict = Depends(get_current_user)
):
    existing = await db.assets.find_one(
        {"id": asset_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Asset not found.")
    if existing["status"] == "Sold":
        raise HTTPException(status_code=400, detail="Asset already sold.")
    book_at_sale = _book_value(
        existing.get("purchase_cost", 0),
        existing.get("purchase_date"),
        existing.get("depreciation_rate_pct"),
        as_of=body.sale_date,
    )
    gain_loss = _round2(body.sale_price - book_at_sale)
    update = {
        "status": "Sold",
        "sale_price": body.sale_price,
        "sale_date": body.sale_date,
        "current_value": 0.0,
        "book_value_at_sale": book_at_sale,
        "gain_loss": gain_loss,
        "updated_at": _now(),
    }
    await db.assets.update_one(
        {"id": asset_id, "user_id": user["id"]}, {"$set": update}
    )
    return _serialize_asset({**existing, **update})


@router.delete("/assets/{asset_id}")
async def delete_asset(
    asset_id: str, user: dict = Depends(get_current_user)
):
    result = await db.assets.delete_one(
        {"id": asset_id, "user_id": user["id"]}
    )
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Asset not found.")
    return {"deleted": True, "id": asset_id}


@router.get("/companies/{company_id}/assets/summary")
async def assets_summary(
    company_id: str, user: dict = Depends(get_current_user)
):
    await _get_company_or_404(company_id, user["id"])
    scope = {"user_id": user["id"], "company_id": company_id}
    docs = await db.assets.find(scope, {"_id": 0}).to_list(1000)
    all_assets = [_serialize_asset(d) for d in docs]
    in_use = [a for a in all_assets if a["status"] == "In Use"]
    sold = [a for a in all_assets if a["status"] == "Sold"]
    total_value = _round2(sum(float(a["current_value"] or 0) for a in in_use))
    total_invested = _round2(sum(float(a["purchase_cost"] or 0) for a in all_assets))
    total_sold_gain = _round2(sum(float(a.get("gain_loss") or 0) for a in sold))
    by_type: Dict[str, int] = {}
    for a in all_assets:
        by_type[a["asset_type"]] = by_type.get(a["asset_type"], 0) + 1
    return {
        "total_value": total_value,
        "total_invested": total_invested,
        "sold_gain_loss": total_sold_gain,
        "count_in_use": len(in_use),
        "count_sold": len(sold),
        "count_disposed": len([a for a in all_assets if a["status"] == "Disposed"]),
        "by_type": by_type,
    }
