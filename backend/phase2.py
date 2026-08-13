"""FinTrack Pro — Phase 2 Financial Core.

Categories, Expenses, Income, Vendors, Purchases, Projects, Dashboard v2.
Every collection is scoped to (user_id, company_id).
"""

from __future__ import annotations

import calendar
import logging
import random
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator

# Circular-safe: server.py imports this module AFTER `db` and `get_current_user` are defined.
from server import db, get_current_user  # noqa: E402

logger = logging.getLogger("phase2")

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

CATEGORY_TYPES = ("expense", "income")
PAYMENT_METHODS = ["Cash", "UPI", "Bank Transfer", "Card", "Cheque"]
PAYMENT_STATUSES = ["Paid", "Partial", "Unpaid"]
PROJECT_STATUSES = ["Active", "On Hold", "Completed"]

DEFAULT_EXPENSE_CATEGORIES = [
    "Rent",
    "Utilities",
    "Salaries",
    "Travel",
    "Office Supplies",
    "Marketing",
    "Maintenance",
    "Miscellaneous",
]
DEFAULT_INCOME_CATEGORIES = [
    "Product Sales",
    "Service Revenue",
    "Commission",
    "Interest",
    "Other",
]

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _today_iso() -> str:
    return date.today().isoformat()


def _round2(v: float) -> float:
    return float(round(float(v) + 1e-9, 2))


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------

class Category(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    name: str
    type: str
    is_default: bool = False
    created_at: str


class CategoryCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str
    type: str

    @field_validator("name")
    @classmethod
    def _v_name(cls, v: str) -> str:
        if not v:
            raise ValueError("Category name is required.")
        if len(v) > 60:
            raise ValueError("Category name is too long.")
        return v

    @field_validator("type")
    @classmethod
    def _v_type(cls, v: str) -> str:
        if v not in CATEGORY_TYPES:
            raise ValueError("Type must be 'expense' or 'income'.")
        return v


class CategoryUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str

    @field_validator("name")
    @classmethod
    def _v_name(cls, v: str) -> str:
        if not v:
            raise ValueError("Category name is required.")
        return v


# --- Shared transaction validators ---
def _validate_date(v: str) -> str:
    if not DATE_RE.match(v):
        raise ValueError("Date must be YYYY-MM-DD.")
    return v


def _validate_amount(v: float) -> float:
    if v is None:
        raise ValueError("Amount is required.")
    v = float(v)
    if v <= 0:
        raise ValueError("Amount must be positive.")
    return _round2(v)


def _validate_payment_method(v: str) -> str:
    if v not in PAYMENT_METHODS:
        raise ValueError(f"Payment method must be one of {PAYMENT_METHODS}.")
    return v


class TransactionBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str
    amount: float
    category_id: Optional[str] = None
    date: str
    payment_method: str
    counterparty: Optional[str] = None
    project_id: Optional[str] = None
    gst_amount: Optional[float] = None
    reference: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("title")
    @classmethod
    def _v_title(cls, v: str) -> str:
        if not v:
            raise ValueError("Title is required.")
        return v[:200]

    @field_validator("amount")
    @classmethod
    def _v_amount(cls, v: float) -> float:
        return _validate_amount(v)

    @field_validator("date")
    @classmethod
    def _v_date(cls, v: str) -> str:
        return _validate_date(v)

    @field_validator("payment_method")
    @classmethod
    def _v_pm(cls, v: str) -> str:
        return _validate_payment_method(v)

    @field_validator("gst_amount")
    @classmethod
    def _v_gst(cls, v: Optional[float]) -> Optional[float]:
        if v is None or v == "":
            return None
        v = float(v)
        if v < 0:
            raise ValueError("GST amount cannot be negative.")
        return _round2(v)


class TransactionUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    title: Optional[str] = None
    amount: Optional[float] = None
    category_id: Optional[str] = None
    date: Optional[str] = None
    payment_method: Optional[str] = None
    counterparty: Optional[str] = None
    project_id: Optional[str] = None
    gst_amount: Optional[float] = None
    reference: Optional[str] = None
    notes: Optional[str] = None


class Transaction(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    title: str
    amount: float
    category_id: Optional[str] = None
    category_name: Optional[str] = None
    date: str
    payment_method: str
    counterparty: Optional[str] = None
    project_id: Optional[str] = None
    project_name: Optional[str] = None
    gst_amount: Optional[float] = None
    reference: Optional[str] = None
    notes: Optional[str] = None
    created_at: str
    updated_at: str


# --- Vendor ---
class VendorBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str
    phone: Optional[str] = None
    email: Optional[str] = None
    gstin: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("name")
    @classmethod
    def _v_name(cls, v: str) -> str:
        if not v:
            raise ValueError("Vendor name is required.")
        return v[:120]


class VendorUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    gstin: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None


class Vendor(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    name: str
    phone: Optional[str] = None
    email: Optional[str] = None
    gstin: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None
    created_at: str
    updated_at: str


class VendorSummary(BaseModel):
    vendor: Vendor
    total_purchases: float
    outstanding: float
    purchase_count: int


# --- Purchase ---
class PurchaseBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    item: str
    vendor_id: Optional[str] = None
    vendor_name: Optional[str] = None
    quantity: float
    unit_price: float
    total: Optional[float] = None
    date: str
    payment_status: str = "Unpaid"
    amount_paid: float = 0.0
    category_id: Optional[str] = None
    project_id: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("item")
    @classmethod
    def _v_item(cls, v: str) -> str:
        if not v:
            raise ValueError("Item / description is required.")
        return v[:200]

    @field_validator("quantity")
    @classmethod
    def _v_qty(cls, v: float) -> float:
        v = float(v)
        if v <= 0:
            raise ValueError("Quantity must be positive.")
        return _round2(v)

    @field_validator("unit_price")
    @classmethod
    def _v_price(cls, v: float) -> float:
        v = float(v)
        if v < 0:
            raise ValueError("Unit price cannot be negative.")
        return _round2(v)

    @field_validator("date")
    @classmethod
    def _v_date(cls, v: str) -> str:
        return _validate_date(v)

    @field_validator("payment_status")
    @classmethod
    def _v_status(cls, v: str) -> str:
        if v not in PAYMENT_STATUSES:
            raise ValueError(f"Payment status must be one of {PAYMENT_STATUSES}.")
        return v

    @field_validator("amount_paid")
    @classmethod
    def _v_paid(cls, v: float) -> float:
        v = float(v or 0)
        if v < 0:
            raise ValueError("Amount paid cannot be negative.")
        return _round2(v)


class PurchaseUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    item: Optional[str] = None
    vendor_id: Optional[str] = None
    vendor_name: Optional[str] = None
    quantity: Optional[float] = None
    unit_price: Optional[float] = None
    total: Optional[float] = None
    date: Optional[str] = None
    payment_status: Optional[str] = None
    amount_paid: Optional[float] = None
    category_id: Optional[str] = None
    project_id: Optional[str] = None
    notes: Optional[str] = None


class PaymentUpdate(BaseModel):
    amount_paid: float
    payment_status: Optional[str] = None


class Purchase(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    item: str
    vendor_id: Optional[str] = None
    vendor_name: Optional[str] = None
    quantity: float
    unit_price: float
    total: float
    date: str
    payment_status: str
    amount_paid: float
    outstanding: float
    category_id: Optional[str] = None
    category_name: Optional[str] = None
    project_id: Optional[str] = None
    project_name: Optional[str] = None
    notes: Optional[str] = None
    created_at: str
    updated_at: str


# --- Project ---
class ProjectBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str
    description: Optional[str] = None
    status: str = "Active"
    start_date: str
    end_date: Optional[str] = None
    budget_amount: Optional[float] = None

    @field_validator("name")
    @classmethod
    def _v_name(cls, v: str) -> str:
        if not v:
            raise ValueError("Project name is required.")
        return v[:120]

    @field_validator("status")
    @classmethod
    def _v_status(cls, v: str) -> str:
        if v not in PROJECT_STATUSES:
            raise ValueError(f"Status must be one of {PROJECT_STATUSES}.")
        return v

    @field_validator("start_date")
    @classmethod
    def _v_start(cls, v: str) -> str:
        return _validate_date(v)

    @field_validator("end_date")
    @classmethod
    def _v_end(cls, v: Optional[str]) -> Optional[str]:
        if not v:
            return None
        return _validate_date(v)

    @field_validator("budget_amount")
    @classmethod
    def _v_budget(cls, v: Optional[float]) -> Optional[float]:
        if v is None or v == "":
            return None
        v = float(v)
        if v < 0:
            raise ValueError("Budget cannot be negative.")
        return _round2(v)


class ProjectUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    budget_amount: Optional[float] = None


class Project(BaseModel):
    id: str
    # user_id intentionally omitted from public schema (F-23).
    company_id: str
    name: str
    description: Optional[str] = None
    status: str
    start_date: str
    end_date: Optional[str] = None
    budget_amount: Optional[float] = None
    created_at: str
    updated_at: str


class ProjectTotals(BaseModel):
    income_total: float
    expense_total: float
    purchase_total: float
    net_profit: float
    outstanding_purchases: float
    transaction_count: int


class ProjectDetail(BaseModel):
    project: Project
    totals: ProjectTotals
    incomes: List[Transaction]
    expenses: List[Transaction]
    purchases: List[Purchase]


# ---------------------------------------------------------------------------
# Access helpers
# ---------------------------------------------------------------------------

async def _get_company_or_404(company_id: str, user_id: str) -> dict:
    doc = await db.companies.find_one(
        {"id": company_id, "user_id": user_id}, {"_id": 0}
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Company not found.")
    return doc


async def _enrich_transactions(
    docs: List[dict], user_id: str, company_id: str
) -> List[dict]:
    cat_ids = {d.get("category_id") for d in docs if d.get("category_id")}
    proj_ids = {d.get("project_id") for d in docs if d.get("project_id")}
    cat_map: Dict[str, str] = {}
    if cat_ids:
        cats = await db.categories.find(
            {
                "user_id": user_id,
                "company_id": company_id,
                "id": {"$in": list(cat_ids)},
            },
            {"_id": 0, "id": 1, "name": 1},
        ).to_list(1000)
        cat_map = {c["id"]: c["name"] for c in cats}
    proj_map: Dict[str, str] = {}
    if proj_ids:
        projs = await db.projects.find(
            {
                "user_id": user_id,
                "company_id": company_id,
                "id": {"$in": list(proj_ids)},
            },
            {"_id": 0, "id": 1, "name": 1},
        ).to_list(1000)
        proj_map = {p["id"]: p["name"] for p in projs}
    for d in docs:
        d["category_name"] = (
            cat_map.get(d.get("category_id")) if d.get("category_id") else None
        )
        d["project_name"] = (
            proj_map.get(d.get("project_id")) if d.get("project_id") else None
        )
    return docs


def _purchase_outstanding(doc: dict) -> float:
    return _round2(max(0.0, float(doc.get("total", 0)) - float(doc.get("amount_paid", 0))))


async def _enrich_purchases(
    docs: List[dict], user_id: str, company_id: str
) -> List[dict]:
    docs = await _enrich_transactions(docs, user_id, company_id)
    for d in docs:
        d["outstanding"] = _purchase_outstanding(d)
    return docs


# ---------------------------------------------------------------------------
# Router
# ---------------------------------------------------------------------------

phase2_router = APIRouter(prefix="/api")


# ---- Metadata ----
@phase2_router.get("/meta/payment-methods")
async def meta_payment_methods():
    return {"payment_methods": PAYMENT_METHODS}


@phase2_router.get("/meta/payment-statuses")
async def meta_payment_statuses():
    return {"payment_statuses": PAYMENT_STATUSES}


@phase2_router.get("/meta/project-statuses")
async def meta_project_statuses():
    return {"project_statuses": PROJECT_STATUSES}


@phase2_router.get("/meta/default-categories")
async def meta_default_categories():
    return {
        "expense": DEFAULT_EXPENSE_CATEGORIES,
        "income": DEFAULT_INCOME_CATEGORIES,
    }


# ---- Categories ----
@phase2_router.get(
    "/companies/{company_id}/categories", response_model=List[Category]
)
async def list_categories(
    company_id: str,
    type: Optional[str] = Query(None, pattern="^(expense|income)$"),
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    q = {"user_id": user["id"], "company_id": company_id}
    if type:
        q["type"] = type
    return (
        await db.categories.find(q, {"_id": 0}).sort("name", 1).to_list(1000)
    )


@phase2_router.post(
    "/companies/{company_id}/categories",
    response_model=Category,
    status_code=201,
)
async def create_category(
    company_id: str,
    body: CategoryCreate,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    dup = await db.categories.find_one(
        {
            "user_id": user["id"],
            "company_id": company_id,
            "type": body.type,
            "name": body.name,
        }
    )
    if dup:
        raise HTTPException(status_code=409, detail="Category already exists.")
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": company_id,
        "name": body.name,
        "type": body.type,
        "is_default": False,
        "created_at": _now(),
    }
    await db.categories.insert_one(doc)
    return doc


@phase2_router.put("/categories/{category_id}", response_model=Category)
async def update_category(
    category_id: str,
    body: CategoryUpdate,
    user: dict = Depends(get_current_user),
):
    existing = await db.categories.find_one(
        {"id": category_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Category not found.")
    dup = await db.categories.find_one(
        {
            "user_id": user["id"],
            "company_id": existing["company_id"],
            "type": existing["type"],
            "name": body.name,
            "id": {"$ne": category_id},
        }
    )
    if dup:
        raise HTTPException(status_code=409, detail="Another category has this name.")
    await db.categories.update_one(
        {"id": category_id, "user_id": user["id"]},
        {"$set": {"name": body.name}},
    )
    existing["name"] = body.name
    return existing


@phase2_router.delete("/categories/{category_id}")
async def delete_category(
    category_id: str, user: dict = Depends(get_current_user)
):
    existing = await db.categories.find_one(
        {"id": category_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Category not found.")
    # Un-link this category from all transactions/purchases (keep the txns).
    scope = {
        "user_id": user["id"],
        "company_id": existing["company_id"],
        "category_id": category_id,
    }
    for coll in ("expenses", "incomes", "purchases"):
        await db[coll].update_many(scope, {"$set": {"category_id": None}})
    await db.categories.delete_one({"id": category_id, "user_id": user["id"]})
    return {"deleted": True, "id": category_id}


# ---- Expenses & Incomes (shared helpers) ----
def _txn_router(kind: str, collection: str, cat_type: str):
    """Registers the CRUD endpoints for expense / income transactions."""

    @phase2_router.get(
        f"/companies/{{company_id}}/{collection}",
        response_model=List[Transaction],
        name=f"list_{collection}",
    )
    async def list_txns(  # noqa: D401 — dynamic route handler
        company_id: str,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        category_id: Optional[str] = None,
        payment_method: Optional[str] = None,
        project_id: Optional[str] = None,
        search: Optional[str] = None,
        user: dict = Depends(get_current_user),
    ):
        await _get_company_or_404(company_id, user["id"])
        q: Dict[str, Any] = {"user_id": user["id"], "company_id": company_id}
        if date_from:
            _validate_date(date_from)
            q.setdefault("date", {})["$gte"] = date_from
        if date_to:
            _validate_date(date_to)
            q.setdefault("date", {})["$lte"] = date_to
        if category_id:
            q["category_id"] = None if category_id == "uncategorized" else category_id
        if payment_method:
            q["payment_method"] = payment_method
        if project_id:
            q["project_id"] = project_id
        if search:
            q["title"] = {"$regex": re.escape(search), "$options": "i"}
        docs = (
            await db[collection]
            .find(q, {"_id": 0})
            .sort([("date", -1), ("created_at", -1)])
            .to_list(5000)
        )
        return await _enrich_transactions(docs, user["id"], company_id)

    @phase2_router.post(
        f"/companies/{{company_id}}/{collection}",
        response_model=Transaction,
        status_code=201,
        name=f"create_{kind}",
    )
    async def create_txn(
        company_id: str,
        body: TransactionBase,
        user: dict = Depends(get_current_user),
    ):
        await _get_company_or_404(company_id, user["id"])
        if body.category_id:
            cat = await db.categories.find_one(
                {
                    "id": body.category_id,
                    "user_id": user["id"],
                    "company_id": company_id,
                    "type": cat_type,
                }
            )
            if not cat:
                raise HTTPException(status_code=400, detail="Invalid category.")
        if body.project_id:
            proj = await db.projects.find_one(
                {
                    "id": body.project_id,
                    "user_id": user["id"],
                    "company_id": company_id,
                }
            )
            if not proj:
                raise HTTPException(status_code=400, detail="Invalid project.")
        now = _now()
        doc = {
            "id": str(uuid.uuid4()),
            "user_id": user["id"],
            "company_id": company_id,
            "title": body.title,
            "amount": body.amount,
            "category_id": body.category_id or None,
            "date": body.date,
            "payment_method": body.payment_method,
            "counterparty": body.counterparty or None,
            "project_id": body.project_id or None,
            "gst_amount": body.gst_amount,
            "reference": body.reference or None,
            "notes": body.notes or None,
            "created_at": now,
            "updated_at": now,
        }
        await db[collection].insert_one(doc)
        (enriched,) = await _enrich_transactions([doc], user["id"], company_id)
        return enriched

    @phase2_router.put(
        f"/{collection}/{{txn_id}}",
        response_model=Transaction,
        name=f"update_{kind}",
    )
    async def update_txn(
        txn_id: str,
        body: TransactionUpdate,
        user: dict = Depends(get_current_user),
    ):
        existing = await db[collection].find_one(
            {"id": txn_id, "user_id": user["id"]}, {"_id": 0}
        )
        if not existing:
            raise HTTPException(status_code=404, detail="Not found.")
        update: Dict[str, Any] = {}
        raw = body.model_dump(exclude_unset=True)
        if "title" in raw:
            update["title"] = (raw["title"] or "").strip()[:200]
            if not update["title"]:
                raise HTTPException(status_code=400, detail="Title required.")
        if "amount" in raw and raw["amount"] is not None:
            update["amount"] = _validate_amount(raw["amount"])
        if "date" in raw and raw["date"]:
            update["date"] = _validate_date(raw["date"])
        if "payment_method" in raw and raw["payment_method"]:
            update["payment_method"] = _validate_payment_method(raw["payment_method"])
        if "counterparty" in raw:
            update["counterparty"] = (raw["counterparty"] or "").strip() or None
        if "reference" in raw:
            update["reference"] = (raw["reference"] or "").strip() or None
        if "notes" in raw:
            update["notes"] = (raw["notes"] or "").strip() or None
        if "gst_amount" in raw:
            gst = raw["gst_amount"]
            update["gst_amount"] = (
                None if gst in (None, "") else _round2(float(gst))
            )
        if "category_id" in raw:
            cid = raw["category_id"] or None
            if cid:
                cat = await db.categories.find_one(
                    {
                        "id": cid,
                        "user_id": user["id"],
                        "company_id": existing["company_id"],
                        "type": cat_type,
                    }
                )
                if not cat:
                    raise HTTPException(status_code=400, detail="Invalid category.")
            update["category_id"] = cid
        if "project_id" in raw:
            pid = raw["project_id"] or None
            if pid:
                proj = await db.projects.find_one(
                    {
                        "id": pid,
                        "user_id": user["id"],
                        "company_id": existing["company_id"],
                    }
                )
                if not proj:
                    raise HTTPException(status_code=400, detail="Invalid project.")
            update["project_id"] = pid
        if not update:
            raise HTTPException(status_code=400, detail="No fields to update.")
        update["updated_at"] = _now()
        await db[collection].update_one(
            {"id": txn_id, "user_id": user["id"]}, {"$set": update}
        )
        merged = {**existing, **update}
        (enriched,) = await _enrich_transactions(
            [merged], user["id"], existing["company_id"]
        )
        return enriched

    @phase2_router.delete(f"/{collection}/{{txn_id}}", name=f"delete_{kind}")
    async def delete_txn(
        txn_id: str, user: dict = Depends(get_current_user)
    ):
        result = await db[collection].delete_one(
            {"id": txn_id, "user_id": user["id"]}
        )
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Not found.")
        return {"deleted": True, "id": txn_id}


_txn_router("expense", "expenses", "expense")
_txn_router("income", "incomes", "income")


# ---- Vendors ----
@phase2_router.get(
    "/companies/{company_id}/vendors", response_model=List[Vendor]
)
async def list_vendors(
    company_id: str,
    search: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    q: Dict[str, Any] = {"user_id": user["id"], "company_id": company_id}
    if search:
        q["name"] = {"$regex": re.escape(search), "$options": "i"}
    return (
        await db.vendors.find(q, {"_id": 0}).sort("name", 1).to_list(1000)
    )


@phase2_router.post(
    "/companies/{company_id}/vendors", response_model=Vendor, status_code=201
)
async def create_vendor(
    company_id: str,
    body: VendorBase,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    now = _now()
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": company_id,
        "name": body.name,
        "phone": (body.phone or "").strip() or None,
        "email": (body.email or "").strip() or None,
        "gstin": (body.gstin or "").strip() or None,
        "address": (body.address or "").strip() or None,
        "notes": (body.notes or "").strip() or None,
        "created_at": now,
        "updated_at": now,
    }
    await db.vendors.insert_one(doc)
    return doc


@phase2_router.put("/vendors/{vendor_id}", response_model=Vendor)
async def update_vendor(
    vendor_id: str,
    body: VendorUpdate,
    user: dict = Depends(get_current_user),
):
    existing = await db.vendors.find_one(
        {"id": vendor_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Vendor not found.")
    raw = body.model_dump(exclude_unset=True)
    update: Dict[str, Any] = {}
    for key in ("name", "phone", "email", "gstin", "address", "notes"):
        if key in raw:
            val = (raw[key] or "").strip() or None
            if key == "name" and not val:
                raise HTTPException(status_code=400, detail="Vendor name required.")
            update[key] = val
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update.")
    update["updated_at"] = _now()
    await db.vendors.update_one(
        {"id": vendor_id, "user_id": user["id"]}, {"$set": update}
    )
    return {**existing, **update}


@phase2_router.delete("/vendors/{vendor_id}")
async def delete_vendor(
    vendor_id: str, user: dict = Depends(get_current_user)
):
    existing = await db.vendors.find_one(
        {"id": vendor_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Vendor not found.")
    # Keep purchases; snapshot vendor_name, drop vendor_id.
    await db.purchases.update_many(
        {
            "user_id": user["id"],
            "company_id": existing["company_id"],
            "vendor_id": vendor_id,
        },
        {"$set": {"vendor_id": None, "vendor_name": existing["name"]}},
    )
    await db.vendors.delete_one({"id": vendor_id, "user_id": user["id"]})
    return {"deleted": True, "id": vendor_id}


@phase2_router.get("/vendors/{vendor_id}/summary", response_model=VendorSummary)
async def vendor_summary(
    vendor_id: str, user: dict = Depends(get_current_user)
):
    vendor = await db.vendors.find_one(
        {"id": vendor_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found.")
    pipeline = [
        {
            "$match": {
                "user_id": user["id"],
                "company_id": vendor["company_id"],
                "vendor_id": vendor_id,
            }
        },
        {
            "$group": {
                "_id": None,
                "total_purchases": {"$sum": "$total"},
                "total_paid": {"$sum": "$amount_paid"},
                "count": {"$sum": 1},
            }
        },
    ]
    agg = await db.purchases.aggregate(pipeline).to_list(1)
    total_purchases = _round2(agg[0]["total_purchases"]) if agg else 0.0
    total_paid = _round2(agg[0]["total_paid"]) if agg else 0.0
    count = agg[0]["count"] if agg else 0
    return VendorSummary(
        vendor=vendor,
        total_purchases=total_purchases,
        outstanding=_round2(max(0.0, total_purchases - total_paid)),
        purchase_count=count,
    )


# ---- Purchases ----
def _derive_purchase_totals(payload: dict) -> dict:
    qty = float(payload.get("quantity", 0))
    price = float(payload.get("unit_price", 0))
    total = payload.get("total")
    if total is None or float(total) <= 0:
        total = _round2(qty * price)
    else:
        total = _round2(float(total))
    amount_paid = _round2(float(payload.get("amount_paid", 0)))
    status = payload.get("payment_status") or "Unpaid"
    if amount_paid <= 0:
        status = "Unpaid"
    elif amount_paid >= total - 0.005:
        status = "Paid"
        amount_paid = total
    else:
        status = "Partial"
    return {
        "quantity": _round2(qty),
        "unit_price": _round2(price),
        "total": total,
        "amount_paid": amount_paid,
        "payment_status": status,
    }


@phase2_router.get(
    "/companies/{company_id}/purchases", response_model=List[Purchase]
)
async def list_purchases(
    company_id: str,
    vendor_id: Optional[str] = None,
    payment_status: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    project_id: Optional[str] = None,
    search: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    q: Dict[str, Any] = {"user_id": user["id"], "company_id": company_id}
    if vendor_id:
        q["vendor_id"] = vendor_id
    if payment_status:
        q["payment_status"] = payment_status
    if project_id:
        q["project_id"] = project_id
    if date_from:
        _validate_date(date_from)
        q.setdefault("date", {})["$gte"] = date_from
    if date_to:
        _validate_date(date_to)
        q.setdefault("date", {})["$lte"] = date_to
    if search:
        q["item"] = {"$regex": re.escape(search), "$options": "i"}
    docs = (
        await db.purchases.find(q, {"_id": 0})
        .sort([("date", -1), ("created_at", -1)])
        .to_list(5000)
    )
    return await _enrich_purchases(docs, user["id"], company_id)


@phase2_router.post(
    "/companies/{company_id}/purchases",
    response_model=Purchase,
    status_code=201,
)
async def create_purchase(
    company_id: str,
    body: PurchaseBase,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    if not body.vendor_id and not (body.vendor_name and body.vendor_name.strip()):
        raise HTTPException(
            status_code=400, detail="Vendor is required (pick one or type a name)."
        )
    vendor_name = (body.vendor_name or "").strip() or None
    if body.vendor_id:
        v = await db.vendors.find_one(
            {
                "id": body.vendor_id,
                "user_id": user["id"],
                "company_id": company_id,
            }
        )
        if not v:
            raise HTTPException(status_code=400, detail="Invalid vendor.")
        vendor_name = v["name"]
    if body.project_id:
        proj = await db.projects.find_one(
            {
                "id": body.project_id,
                "user_id": user["id"],
                "company_id": company_id,
            }
        )
        if not proj:
            raise HTTPException(status_code=400, detail="Invalid project.")
    derived = _derive_purchase_totals(body.model_dump())
    if float(body.amount_paid or 0) > derived["total"] + 0.005:
        raise HTTPException(
            status_code=400, detail="Amount paid cannot exceed total."
        )
    now = _now()
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": company_id,
        "item": body.item,
        "vendor_id": body.vendor_id or None,
        "vendor_name": vendor_name,
        "quantity": derived["quantity"],
        "unit_price": derived["unit_price"],
        "total": derived["total"],
        "date": body.date,
        "payment_status": derived["payment_status"],
        "amount_paid": derived["amount_paid"],
        "category_id": body.category_id or None,
        "project_id": body.project_id or None,
        "notes": body.notes or None,
        "created_at": now,
        "updated_at": now,
    }
    await db.purchases.insert_one(doc)
    (enriched,) = await _enrich_purchases([doc], user["id"], company_id)
    return enriched


@phase2_router.put("/purchases/{purchase_id}", response_model=Purchase)
async def update_purchase(
    purchase_id: str,
    body: PurchaseUpdate,
    user: dict = Depends(get_current_user),
):
    existing = await db.purchases.find_one(
        {"id": purchase_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Purchase not found.")
    raw = body.model_dump(exclude_unset=True)
    update: Dict[str, Any] = {}
    for key in ("item", "notes"):
        if key in raw:
            update[key] = (raw[key] or "").strip() or None
    if "vendor_id" in raw:
        vid = raw["vendor_id"] or None
        if vid:
            v = await db.vendors.find_one(
                {
                    "id": vid,
                    "user_id": user["id"],
                    "company_id": existing["company_id"],
                }
            )
            if not v:
                raise HTTPException(status_code=400, detail="Invalid vendor.")
            update["vendor_id"] = vid
            update["vendor_name"] = v["name"]
        else:
            update["vendor_id"] = None
    if "vendor_name" in raw and "vendor_id" not in raw:
        update["vendor_name"] = (raw["vendor_name"] or "").strip() or None
    if "date" in raw and raw["date"]:
        update["date"] = _validate_date(raw["date"])
    if "category_id" in raw:
        update["category_id"] = raw["category_id"] or None
    if "project_id" in raw:
        pid = raw["project_id"] or None
        if pid:
            proj = await db.projects.find_one(
                {
                    "id": pid,
                    "user_id": user["id"],
                    "company_id": existing["company_id"],
                }
            )
            if not proj:
                raise HTTPException(status_code=400, detail="Invalid project.")
        update["project_id"] = pid
    # Derive quantity/price/total/paid/status if any relevant field changed.
    financial_keys = {
        "quantity",
        "unit_price",
        "total",
        "amount_paid",
        "payment_status",
    }
    if financial_keys & raw.keys():
        merged = {**existing, **{k: v for k, v in raw.items() if k in financial_keys}}
        # If the client changed quantity or unit_price without explicitly
        # passing a new total, force re-derivation from qty * unit_price
        # (otherwise the old total from the DB would linger).
        client_supplied_total = "total" in raw and raw["total"] not in (None, "")
        if not client_supplied_total and (
            "quantity" in raw or "unit_price" in raw
        ):
            merged["total"] = None
        # Guard overpay against the *derived* total for this update.
        prospective_total = (
            _round2(float(merged["total"]))
            if merged.get("total") not in (None, "") and float(merged["total"]) > 0
            else _round2(
                float(merged.get("quantity", 0)) * float(merged.get("unit_price", 0))
            )
        )
        if float(merged.get("amount_paid", 0) or 0) > prospective_total + 0.005:
            raise HTTPException(
                status_code=400, detail="Amount paid cannot exceed total."
            )
        derived = _derive_purchase_totals(merged)
        update.update(derived)
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update.")
    update["updated_at"] = _now()
    await db.purchases.update_one(
        {"id": purchase_id, "user_id": user["id"]}, {"$set": update}
    )
    merged = {**existing, **update}
    (enriched,) = await _enrich_purchases(
        [merged], user["id"], existing["company_id"]
    )
    return enriched


@phase2_router.patch("/purchases/{purchase_id}/payment", response_model=Purchase)
async def update_purchase_payment(
    purchase_id: str,
    body: PaymentUpdate,
    user: dict = Depends(get_current_user),
):
    existing = await db.purchases.find_one(
        {"id": purchase_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Purchase not found.")
    if body.amount_paid < 0:
        raise HTTPException(status_code=400, detail="Amount paid cannot be negative.")
    if body.amount_paid > float(existing["total"]) + 0.005:
        raise HTTPException(
            status_code=400, detail="Amount paid cannot exceed total."
        )
    merged = {**existing, "amount_paid": body.amount_paid}
    if body.payment_status:
        merged["payment_status"] = body.payment_status
    derived = _derive_purchase_totals(merged)
    await db.purchases.update_one(
        {"id": purchase_id, "user_id": user["id"]},
        {
            "$set": {
                "amount_paid": derived["amount_paid"],
                "payment_status": derived["payment_status"],
                "updated_at": _now(),
            }
        },
    )
    merged.update(derived)
    merged["updated_at"] = _now()
    (enriched,) = await _enrich_purchases(
        [merged], user["id"], existing["company_id"]
    )
    return enriched


@phase2_router.delete("/purchases/{purchase_id}")
async def delete_purchase(
    purchase_id: str, user: dict = Depends(get_current_user)
):
    result = await db.purchases.delete_one(
        {"id": purchase_id, "user_id": user["id"]}
    )
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Purchase not found.")
    return {"deleted": True, "id": purchase_id}


# ---- Projects ----
@phase2_router.get(
    "/companies/{company_id}/projects", response_model=List[Project]
)
async def list_projects(
    company_id: str,
    status: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    q: Dict[str, Any] = {"user_id": user["id"], "company_id": company_id}
    if status:
        q["status"] = status
    return (
        await db.projects.find(q, {"_id": 0})
        .sort("created_at", -1)
        .to_list(1000)
    )


@phase2_router.post(
    "/companies/{company_id}/projects",
    response_model=Project,
    status_code=201,
)
async def create_project(
    company_id: str,
    body: ProjectBase,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    now = _now()
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "company_id": company_id,
        "name": body.name,
        "description": (body.description or "").strip() or None,
        "status": body.status,
        "start_date": body.start_date,
        "end_date": body.end_date,
        "budget_amount": body.budget_amount,
        "created_at": now,
        "updated_at": now,
    }
    await db.projects.insert_one(doc)
    return doc


@phase2_router.put("/projects/{project_id}", response_model=Project)
async def update_project(
    project_id: str,
    body: ProjectUpdate,
    user: dict = Depends(get_current_user),
):
    existing = await db.projects.find_one(
        {"id": project_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Project not found.")
    raw = body.model_dump(exclude_unset=True)
    update: Dict[str, Any] = {}
    if "name" in raw:
        name = (raw["name"] or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Project name required.")
        update["name"] = name[:120]
    if "description" in raw:
        update["description"] = (raw["description"] or "").strip() or None
    if "status" in raw and raw["status"]:
        if raw["status"] not in PROJECT_STATUSES:
            raise HTTPException(status_code=400, detail="Invalid status.")
        update["status"] = raw["status"]
    if "start_date" in raw and raw["start_date"]:
        update["start_date"] = _validate_date(raw["start_date"])
    if "end_date" in raw:
        update["end_date"] = (
            _validate_date(raw["end_date"]) if raw["end_date"] else None
        )
    if "budget_amount" in raw:
        b = raw["budget_amount"]
        update["budget_amount"] = (
            None if b in (None, "") else _round2(float(b))
        )
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update.")
    update["updated_at"] = _now()
    await db.projects.update_one(
        {"id": project_id, "user_id": user["id"]}, {"$set": update}
    )
    return {**existing, **update}


@phase2_router.delete("/projects/{project_id}")
async def delete_project(
    project_id: str, user: dict = Depends(get_current_user)
):
    existing = await db.projects.find_one(
        {"id": project_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Project not found.")
    # Un-link transactions/purchases from this project.
    scope = {
        "user_id": user["id"],
        "company_id": existing["company_id"],
        "project_id": project_id,
    }
    for coll in ("expenses", "incomes", "purchases"):
        await db[coll].update_many(scope, {"$set": {"project_id": None}})
    await db.projects.delete_one({"id": project_id, "user_id": user["id"]})
    return {"deleted": True, "id": project_id}


@phase2_router.get("/projects/{project_id}/detail", response_model=ProjectDetail)
async def project_detail(
    project_id: str, user: dict = Depends(get_current_user)
):
    project = await db.projects.find_one(
        {"id": project_id, "user_id": user["id"]}, {"_id": 0}
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    scope = {
        "user_id": user["id"],
        "company_id": project["company_id"],
        "project_id": project_id,
    }
    expenses = await db.expenses.find(scope, {"_id": 0}).sort("date", -1).to_list(5000)
    incomes = await db.incomes.find(scope, {"_id": 0}).sort("date", -1).to_list(5000)
    purchases = await db.purchases.find(scope, {"_id": 0}).sort("date", -1).to_list(5000)
    expenses = await _enrich_transactions(expenses, user["id"], project["company_id"])
    incomes = await _enrich_transactions(incomes, user["id"], project["company_id"])
    purchases = await _enrich_purchases(purchases, user["id"], project["company_id"])
    income_total = _round2(sum(t["amount"] for t in incomes))
    expense_total = _round2(sum(t["amount"] for t in expenses))
    purchase_total = _round2(sum(t["total"] for t in purchases))
    outstanding = _round2(sum(t["outstanding"] for t in purchases))
    return {
        "project": project,
        "totals": {
            "income_total": income_total,
            "expense_total": expense_total,
            "purchase_total": purchase_total,
            "net_profit": _round2(income_total - expense_total - purchase_total),
            "outstanding_purchases": outstanding,
            "transaction_count": len(expenses) + len(incomes) + len(purchases),
        },
        "incomes": incomes,
        "expenses": expenses,
        "purchases": purchases,
    }


# ---- Dashboard v2 ----
def _month_bounds(y: int, m: int) -> tuple[str, str]:
    _, last = calendar.monthrange(y, m)
    return f"{y:04d}-{m:02d}-01", f"{y:04d}-{m:02d}-{last:02d}"


def _shift_month(y: int, m: int, delta: int) -> tuple[int, int]:
    total = y * 12 + (m - 1) + delta
    return total // 12, (total % 12) + 1


async def _sum_amount(coll: str, filt: Dict[str, Any], field: str = "amount") -> float:
    pipeline = [{"$match": filt}, {"$group": {"_id": None, "s": {"$sum": f"${field}"}}}]
    doc = await db[coll].aggregate(pipeline).to_list(1)
    return _round2(doc[0]["s"]) if doc else 0.0


async def _compute_company_dashboard(user_id: str, company_id: str) -> dict:
    today = date.today()
    y, m = today.year, today.month
    cur_from, cur_to = _month_bounds(y, m)
    py, pm = _shift_month(y, m, -1)
    prev_from, prev_to = _month_bounds(py, pm)

    scope = {"user_id": user_id, "company_id": company_id}

    def _date_scope(a: str, b: str) -> Dict[str, Any]:
        return {**scope, "date": {"$gte": a, "$lte": b}}

    cur_income = await _sum_amount("incomes", _date_scope(cur_from, cur_to))
    prev_income = await _sum_amount("incomes", _date_scope(prev_from, prev_to))
    cur_expense = await _sum_amount("expenses", _date_scope(cur_from, cur_to))
    prev_expense = await _sum_amount("expenses", _date_scope(prev_from, prev_to))
    cur_purchase = await _sum_amount(
        "purchases", _date_scope(cur_from, cur_to), field="total"
    )
    prev_purchase = await _sum_amount(
        "purchases", _date_scope(prev_from, prev_to), field="total"
    )

    # Outstanding purchases (all-time)
    outstanding_pipeline = [
        {"$match": {**scope, "payment_status": {"$in": ["Partial", "Unpaid"]}}},
        {
            "$group": {
                "_id": None,
                "outstanding": {
                    "$sum": {"$subtract": ["$total", "$amount_paid"]}
                },
                "count": {"$sum": 1},
            }
        },
    ]
    out_doc = await db.purchases.aggregate(outstanding_pipeline).to_list(1)
    outstanding = _round2(out_doc[0]["outstanding"]) if out_doc else 0.0
    outstanding_count = out_doc[0]["count"] if out_doc else 0

    # 6-month trend
    trend: List[Dict[str, Any]] = []
    for i in range(5, -1, -1):
        ty, tm = _shift_month(y, m, -i)
        a, b = _month_bounds(ty, tm)
        month_income = await _sum_amount("incomes", _date_scope(a, b))
        month_expense = await _sum_amount("expenses", _date_scope(a, b))
        month_purchase = await _sum_amount(
            "purchases", _date_scope(a, b), field="total"
        )
        trend.append(
            {
                "month": f"{ty:04d}-{tm:02d}",
                "label": calendar.month_abbr[tm] + f" {str(ty)[-2:]}",
                "income": month_income,
                "expense": _round2(month_expense + month_purchase),
            }
        )

    # Expense category breakdown (this month)
    cat_pipeline = [
        {"$match": _date_scope(cur_from, cur_to)},
        {
            "$group": {
                "_id": "$category_id",
                "total": {"$sum": "$amount"},
                "count": {"$sum": 1},
            }
        },
        {"$sort": {"total": -1}},
    ]
    raw_cats = await db.expenses.aggregate(cat_pipeline).to_list(200)
    cat_ids = [c["_id"] for c in raw_cats if c["_id"]]
    cat_map: Dict[str, str] = {}
    if cat_ids:
        cats = await db.categories.find(
            {"user_id": user_id, "company_id": company_id, "id": {"$in": cat_ids}},
            {"_id": 0, "id": 1, "name": 1},
        ).to_list(1000)
        cat_map = {c["id"]: c["name"] for c in cats}
    breakdown = []
    for c in raw_cats:
        breakdown.append(
            {
                "category_id": c["_id"],
                "name": cat_map.get(c["_id"], "Uncategorized"),
                "total": _round2(c["total"]),
                "count": c["count"],
            }
        )

    # Recent transactions (mixed, last 8)
    recent: List[Dict[str, Any]] = []
    for coll, kind, amount_field in [
        ("incomes", "income", "amount"),
        ("expenses", "expense", "amount"),
        ("purchases", "purchase", "total"),
    ]:
        docs = (
            await db[coll]
            .find(scope, {"_id": 0})
            .sort([("date", -1), ("created_at", -1)])
            .limit(8)
            .to_list(8)
        )
        for d in docs:
            recent.append(
                {
                    "id": d["id"],
                    "kind": kind,
                    "title": d.get("title") or d.get("item"),
                    "amount": float(d.get(amount_field, 0)),
                    "date": d["date"],
                    "counterparty": d.get("counterparty") or d.get("vendor_name"),
                }
            )
    recent.sort(key=lambda x: (x["date"], x.get("id", "")), reverse=True)
    recent = recent[:8]

    def _pct(cur: float, prev: float) -> Optional[float]:
        if prev <= 0:
            return None
        return _round2(((cur - prev) / prev) * 100)

    cur_expense_combined = _round2(cur_expense + cur_purchase)
    prev_expense_combined = _round2(prev_expense + prev_purchase)

    return {
        "current_month": {
            "income": cur_income,
            "expense": cur_expense_combined,
            "net_profit": _round2(cur_income - cur_expense_combined),
            "outstanding_purchases": outstanding,
            "outstanding_count": outstanding_count,
        },
        "previous_month": {
            "income": prev_income,
            "expense": prev_expense_combined,
            "net_profit": _round2(prev_income - prev_expense_combined),
        },
        "change_pct": {
            "income": _pct(cur_income, prev_income),
            "expense": _pct(cur_expense_combined, prev_expense_combined),
        },
        "trend": trend,
        "expense_breakdown": breakdown,
        "recent_transactions": recent,
    }


@phase2_router.get("/dashboard/company")
async def dashboard_company_endpoint(
    company_id: str,
    user: dict = Depends(get_current_user),
):
    await _get_company_or_404(company_id, user["id"])
    return await _compute_company_dashboard(user["id"], company_id)


@phase2_router.get("/dashboard/global")
async def dashboard_global_endpoint(user: dict = Depends(get_current_user)):
    companies = (
        await db.companies.find({"user_id": user["id"]}, {"_id": 0})
        .sort("created_at", 1)
        .to_list(1000)
    )
    today = date.today()
    y, m = today.year, today.month
    cur_from, cur_to = _month_bounds(y, m)
    per_company = []
    totals_income = 0.0
    totals_expense = 0.0
    totals_outstanding = 0.0
    for c in companies:
        scope = {"user_id": user["id"], "company_id": c["id"]}
        date_scope = {**scope, "date": {"$gte": cur_from, "$lte": cur_to}}
        inc = await _sum_amount("incomes", date_scope)
        exp = await _sum_amount("expenses", date_scope)
        pur = await _sum_amount("purchases", date_scope, field="total")
        outstanding_pipe = [
            {"$match": {**scope, "payment_status": {"$in": ["Partial", "Unpaid"]}}},
            {
                "$group": {
                    "_id": None,
                    "s": {"$sum": {"$subtract": ["$total", "$amount_paid"]}},
                }
            },
        ]
        outstanding_doc = await db.purchases.aggregate(outstanding_pipe).to_list(1)
        outstanding = _round2(outstanding_doc[0]["s"]) if outstanding_doc else 0.0
        combined_expense = _round2(exp + pur)
        net = _round2(inc - combined_expense)
        per_company.append(
            {
                "company_id": c["id"],
                "name": c["name"],
                "industry": c["industry"],
                "logo_color": c["logo_color"],
                "income": inc,
                "expense": combined_expense,
                "net_profit": net,
                "outstanding_purchases": outstanding,
            }
        )
        totals_income += inc
        totals_expense += combined_expense
        totals_outstanding += outstanding
    return {
        "companies": per_company,
        "totals": {
            "total_companies": len(companies),
            "income": _round2(totals_income),
            "expense": _round2(totals_expense),
            "net_profit": _round2(totals_income - totals_expense),
            "outstanding_purchases": _round2(totals_outstanding),
        },
    }


# ---------------------------------------------------------------------------
# Seed helpers (called from server.py)
# ---------------------------------------------------------------------------

async def ensure_indexes():
    await db.categories.create_index([("user_id", 1), ("company_id", 1), ("type", 1)])
    await db.expenses.create_index([("user_id", 1), ("company_id", 1), ("date", -1)])
    await db.incomes.create_index([("user_id", 1), ("company_id", 1), ("date", -1)])
    await db.purchases.create_index([("user_id", 1), ("company_id", 1), ("date", -1)])
    await db.vendors.create_index([("user_id", 1), ("company_id", 1)])
    await db.projects.create_index([("user_id", 1), ("company_id", 1)])


async def ensure_category(
    user_id: str, company_id: str, name: str, cat_type: str
) -> dict:
    """Get-or-create a category by name for the given (company, type).

    Used by Phase 3 modules that auto-link a salary/loan payment to an
    Expense (e.g. Salaries, Loan Repayments).
    """
    existing = await db.categories.find_one(
        {
            "user_id": user_id,
            "company_id": company_id,
            "type": cat_type,
            "name": name,
        }
    )
    if existing:
        return existing
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "company_id": company_id,
        "name": name,
        "type": cat_type,
        "is_default": False,
        "created_at": _now(),
    }
    await db.categories.insert_one(doc)
    return doc


async def seed_default_categories(user_id: str, company_id: str) -> Dict[str, List[dict]]:
    existing = await db.categories.find(
        {"user_id": user_id, "company_id": company_id}, {"_id": 0}
    ).to_list(1000)
    if existing:
        return {
            "expense": [c for c in existing if c["type"] == "expense"],
            "income": [c for c in existing if c["type"] == "income"],
        }
    now = _now()
    docs = []
    for name in DEFAULT_EXPENSE_CATEGORIES:
        docs.append(
            {
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "company_id": company_id,
                "name": name,
                "type": "expense",
                "is_default": True,
                "created_at": now,
            }
        )
    for name in DEFAULT_INCOME_CATEGORIES:
        docs.append(
            {
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "company_id": company_id,
                "name": name,
                "type": "income",
                "is_default": True,
                "created_at": now,
            }
        )
    if docs:
        await db.categories.insert_many(docs)
    return {
        "expense": [d for d in docs if d["type"] == "expense"],
        "income": [d for d in docs if d["type"] == "income"],
    }


# ---- Demo seed data ----
_DEMO_VENDORS = [
    {"name": "Reliance Trends", "phone": "+91 98765 43210", "gstin": "27AABCU9603R1ZM", "address": "Andheri West, Mumbai"},
    {"name": "Bajaj Steel Traders", "phone": "+91 91234 56789", "gstin": "27ABCDE1234F1Z5", "address": "Bhiwandi, Thane"},
    {"name": "Sundar Electricals", "phone": "+91 90000 12345", "gstin": None, "address": "Pune Camp"},
    {"name": "TechnoServe Pvt Ltd", "phone": "+91 99887 76655", "gstin": "29AAECT1234M1Z0", "address": "HSR Layout, Bengaluru"},
]

_EXPENSE_TITLES = [
    "Office rent",
    "Electricity bill",
    "Internet subscription",
    "Team lunch",
    "Flight tickets",
    "Google Ads",
    "Printing supplies",
    "Water bottles",
    "Courier charges",
    "Software license",
    "Fuel expense",
    "Cleaning services",
    "Diwali gifts",
    "Diesel generator refill",
    "Marketing brochure design",
    "Legal fees",
]

_INCOME_TITLES = [
    "Customer invoice #INV",
    "Product sale batch",
    "Consulting fee",
    "Bulk order shipment",
    "Retainer payment",
    "Service upgrade",
    "Annual maintenance contract",
    "Referral commission",
]

_PURCHASE_ITEMS = [
    ("Laptops (Dell Latitude)", 45000, 1, 8),
    ("Office chairs", 6500, 2, 12),
    ("Cement bags (50kg)", 380, 20, 200),
    ("Steel rods (12mm)", 620, 10, 80),
    ("Uniforms", 850, 5, 30),
    ("Printer cartridges", 2200, 1, 8),
    ("LED bulbs", 180, 20, 100),
    ("Copper wiring reel", 8500, 1, 5),
    ("Safety helmets", 320, 10, 40),
    ("POS terminal", 12500, 1, 3),
]

_PROJECTS_BY_INDUSTRY = {
    "Retail": [
        ("Q1 Store Renovation", "Rebrand + facade rework for the Andheri store."),
        ("Diwali Sale Campaign", "Marketing + inventory push for Diwali quarter."),
        ("New Kiosk Rollout", "Pilot express kiosk at 3 metro stations."),
    ],
    "Construction": [
        ("Powai Tower Block-B", "20-storey residential tower, RCC + finishing."),
        ("Highway Bridge Repair", "PWD tendered bridge deck rehab."),
        ("Green Villa Complex", "12-villa gated community, phase 1."),
    ],
    "Manufacturing": [
        ("Line Modernisation", "Retool the packaging line with servo drives."),
        ("Export Batch Q2", "Bulk shipment against Rotterdam PO."),
    ],
    "IT": [
        ("Website Redesign", "Full site redesign and CMS migration."),
        ("Mobile App Launch", "iOS + Android launch and app-store rollout."),
    ],
}


async def seed_demo_phase2_data(demo_user_id: str) -> None:
    """Idempotent: only seeds if no expenses exist for the demo user."""
    if await db.expenses.count_documents({"user_id": demo_user_id}) > 0:
        return
    companies = await db.companies.find(
        {"user_id": demo_user_id}, {"_id": 0}
    ).to_list(1000)
    if not companies:
        return

    rng = random.Random(42)
    today = date.today()
    six_months_ago = today - timedelta(days=180)

    def _rand_date() -> str:
        offset = rng.randint(0, (today - six_months_ago).days)
        return (six_months_ago + timedelta(days=offset)).isoformat()

    for company in companies:
        cid = company["id"]
        cats = await seed_default_categories(demo_user_id, cid)
        exp_cats = cats["expense"]
        inc_cats = cats["income"]

        # Vendors
        vendors = []
        now = _now()
        for v in _DEMO_VENDORS:
            doc = {
                "id": str(uuid.uuid4()),
                "user_id": demo_user_id,
                "company_id": cid,
                "name": v["name"],
                "phone": v["phone"],
                "email": None,
                "gstin": v["gstin"],
                "address": v["address"],
                "notes": None,
                "created_at": now,
                "updated_at": now,
            }
            vendors.append(doc)
        if vendors:
            await db.vendors.insert_many([dict(v) for v in vendors])

        # Projects
        preset = _PROJECTS_BY_INDUSTRY.get(
            company["industry"], _PROJECTS_BY_INDUSTRY["IT"]
        )
        projects = []
        for i, (pname, pdesc) in enumerate(preset[:3]):
            start = today - timedelta(days=rng.randint(60, 160))
            status = ("Active", "On Hold", "Completed")[i % 3]
            projects.append(
                {
                    "id": str(uuid.uuid4()),
                    "user_id": demo_user_id,
                    "company_id": cid,
                    "name": pname,
                    "description": pdesc,
                    "status": status,
                    "start_date": start.isoformat(),
                    "end_date": None
                    if status == "Active"
                    else (start + timedelta(days=rng.randint(60, 150))).isoformat(),
                    "budget_amount": float(rng.randint(100, 800) * 1000),
                    "created_at": now,
                    "updated_at": now,
                }
            )
        if projects:
            await db.projects.insert_many([dict(p) for p in projects])

        # Expenses (40)
        exp_docs = []
        for _ in range(40):
            title_base = rng.choice(_EXPENSE_TITLES)
            cat = rng.choice(exp_cats) if exp_cats else None
            proj = rng.choice(projects) if rng.random() < 0.35 and projects else None
            amount = _round2(rng.uniform(500, 50000))
            exp_docs.append(
                {
                    "id": str(uuid.uuid4()),
                    "user_id": demo_user_id,
                    "company_id": cid,
                    "title": title_base,
                    "amount": amount,
                    "category_id": cat["id"] if cat else None,
                    "date": _rand_date(),
                    "payment_method": rng.choice(PAYMENT_METHODS),
                    "counterparty": None,
                    "project_id": proj["id"] if proj else None,
                    "gst_amount": _round2(amount * 0.18) if rng.random() < 0.5 else None,
                    "reference": f"BILL-{rng.randint(10000, 99999)}"
                    if rng.random() < 0.4
                    else None,
                    "notes": None,
                    "created_at": now,
                    "updated_at": now,
                }
            )
        if exp_docs:
            await db.expenses.insert_many(exp_docs)

        # Incomes (30)
        inc_docs = []
        for i in range(30):
            title_base = rng.choice(_INCOME_TITLES)
            title = (
                f"{title_base}-{2000 + i}"
                if title_base.endswith("INV")
                else title_base
            )
            cat = rng.choice(inc_cats) if inc_cats else None
            proj = rng.choice(projects) if rng.random() < 0.4 and projects else None
            amount = _round2(rng.uniform(5000, 250000))
            inc_docs.append(
                {
                    "id": str(uuid.uuid4()),
                    "user_id": demo_user_id,
                    "company_id": cid,
                    "title": title,
                    "amount": amount,
                    "category_id": cat["id"] if cat else None,
                    "date": _rand_date(),
                    "payment_method": rng.choice(PAYMENT_METHODS),
                    "counterparty": rng.choice(
                        [
                            "Aarav Enterprises",
                            "TCS Ltd",
                            "Kotak Bank",
                            "Reliance Retail",
                            "Local Walk-in",
                            "Infosys",
                        ]
                    ),
                    "project_id": proj["id"] if proj else None,
                    "gst_amount": _round2(amount * 0.18) if rng.random() < 0.6 else None,
                    "reference": f"INV-{2000 + i}"
                    if rng.random() < 0.7
                    else None,
                    "notes": None,
                    "created_at": now,
                    "updated_at": now,
                }
            )
        if inc_docs:
            await db.incomes.insert_many(inc_docs)

        # Purchases (15)
        pur_docs = []
        for _ in range(15):
            item, base_price, qty_lo, qty_hi = rng.choice(_PURCHASE_ITEMS)
            qty = rng.randint(qty_lo, qty_hi)
            unit_price = _round2(base_price * rng.uniform(0.9, 1.1))
            total = _round2(qty * unit_price)
            status_roll = rng.random()
            if status_roll < 0.7:
                paid = total
                status = "Paid"
            elif status_roll < 0.85:
                paid = _round2(total * rng.uniform(0.2, 0.7))
                status = "Partial"
            else:
                paid = 0.0
                status = "Unpaid"
            vendor = rng.choice(vendors)
            proj = rng.choice(projects) if rng.random() < 0.5 and projects else None
            pur_docs.append(
                {
                    "id": str(uuid.uuid4()),
                    "user_id": demo_user_id,
                    "company_id": cid,
                    "item": item,
                    "vendor_id": vendor["id"],
                    "vendor_name": vendor["name"],
                    "quantity": float(qty),
                    "unit_price": unit_price,
                    "total": total,
                    "date": _rand_date(),
                    "payment_status": status,
                    "amount_paid": paid,
                    "category_id": None,
                    "project_id": proj["id"] if proj else None,
                    "notes": None,
                    "created_at": now,
                    "updated_at": now,
                }
            )
        if pur_docs:
            await db.purchases.insert_many(pur_docs)

    logger.info("Phase 2 demo data seeded for %d companies.", len(companies))
