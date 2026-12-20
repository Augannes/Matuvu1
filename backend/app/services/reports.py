"""Dashboard KPIs and period financial reports. Client funds are never counted as revenue."""
from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database.base import utcnow
from ..models import (Claim, Client, ClientFundEntry, Expense, Order, Parcel, Payment, Product, Quote, Revenue, Sale,
                      ServiceRequest)


def _sum(db: Session, col, *where) -> int:
    return int(db.execute(select(func.coalesce(func.sum(col), 0)).where(*where)).scalar_one())


def _count(db: Session, model, *where) -> int:
    return int(db.execute(select(func.count()).select_from(model).where(*where)).scalar_one())


def _month_start(d: date) -> date:
    return d.replace(day=1)


def _add_months(d: date, n: int) -> date:
    y, m = divmod(d.month - 1 + n, 12)
    return date(d.year + y, m + 1, 1)


def dashboard(db: Session) -> dict:
    today = date.today()
    m0 = _month_start(today)
    now = utcnow()
    months = []
    for i in range(-11, 1):
        start = _add_months(m0, i)
        end = _add_months(m0, i + 1)
        months.append({
            "month": start.strftime("%Y-%m"),
            "revenue_cents": _sum(db, Revenue.amount_cents, Revenue.date >= start, Revenue.date < end),
            "expense_cents": _sum(db, Expense.amount_cents, Expense.date >= start, Expense.date < end),
        })
    status_rows = db.execute(select(Order.status, func.count()).group_by(Order.status)).all()
    cat_rows = db.execute(select(Revenue.category, func.coalesce(func.sum(Revenue.amount_cents), 0))
                          .where(Revenue.date >= date(today.year, 1, 1)).group_by(Revenue.category)).all()
    low_stock = db.execute(select(Product).where(Product.is_active.is_(True),
                                                 Product.quantity - Product.reserved_qty <= Product.low_stock_threshold)
                           .order_by(Product.quantity).limit(8)).scalars().all()
    recent_orders = db.execute(select(Order).order_by(Order.created_at.desc()).limit(6)).scalars().all()
    return {
        "kpis": {
            "revenue_month_cents": _sum(db, Revenue.amount_cents, Revenue.date >= m0),
            "expense_month_cents": _sum(db, Expense.amount_cents, Expense.date >= m0),
            "funds_balance_cents": _sum(db, ClientFundEntry.amount_cents),
            "clients": _count(db, Client, Client.is_active.is_(True)),
            "new_requests": _count(db, ServiceRequest, ServiceRequest.status.in_(("new", "in_review"))),
            "quotes_pending": _count(db, Quote, Quote.status == "sent"),
            "orders_open": _count(db, Order, Order.status.notin_(("delivered", "closed", "cancelled"))),
            "orders_awaiting_payment": _count(db, Order, Order.status == "pending_payment"),
            "payments_pending": _count(db, Payment, Payment.status == "pending"),
            "parcels_ready": _count(db, Parcel, Parcel.status == "ready"),
            "parcels_in_transit": _count(db, Parcel, Parcel.status.in_(("at_forwarder", "in_transit", "customs"))),
            "claims_open": _count(db, Claim, Claim.status.in_(("open", "in_progress"))),
            "claims_overdue": _count(db, Claim, Claim.status == "open", Claim.due_response_at < now),
            "low_stock": len(low_stock),
        },
        "months": months,
        "orders_by_status": {s: c for s, c in status_rows},
        "revenue_by_category": {c: int(v) for c, v in cat_rows},
        "low_stock": [{"id": p.id, "sku": p.sku, "name": p.name, "available": p.quantity - p.reserved_qty}
                      for p in low_stock],
        "recent_orders": [{"id": o.id, "number": o.number, "client": o.client.full_name, "status": o.status,
                           "total_cents": o.total_cents} for o in recent_orders],
    }


def financial_report(db: Session, start: date, end: date) -> dict:
    end_excl = end + timedelta(days=1)
    rev = db.execute(select(Revenue.category, func.coalesce(func.sum(Revenue.amount_cents), 0))
                     .where(Revenue.date >= start, Revenue.date < end_excl).group_by(Revenue.category)).all()
    exp = db.execute(select(Expense.category, func.coalesce(func.sum(Expense.amount_cents), 0))
                     .where(Expense.date >= start, Expense.date < end_excl).group_by(Expense.category)).all()
    revenue = sum(int(v) for _, v in rev)
    expense = sum(int(v) for _, v in exp)
    funds_in = _sum(db, ClientFundEntry.amount_cents, ClientFundEntry.amount_cents > 0,
                    ClientFundEntry.date >= start, ClientFundEntry.date < end_excl)
    funds_out = -_sum(db, ClientFundEntry.amount_cents, ClientFundEntry.amount_cents < 0,
                      ClientFundEntry.date >= start, ClientFundEntry.date < end_excl)
    from datetime import datetime as _dt
    s_dt, e_dt = _dt.combine(start, _dt.min.time()), _dt.combine(end_excl, _dt.min.time())
    return {
        "start": start.isoformat(), "end": end.isoformat(),
        "summary": {
            "revenue_cents": revenue, "expense_cents": expense, "result_cents": revenue - expense,
            "funds_in_cents": funds_in, "funds_out_cents": funds_out,
            "funds_balance_cents": _sum(db, ClientFundEntry.amount_cents, ClientFundEntry.date < end_excl),
        },
        "revenue_by_category": {c: int(v) for c, v in rev},
        "expense_by_category": {c: int(v) for c, v in exp},
        "activity": {
            "new_clients": _count(db, Client, Client.created_at >= s_dt, Client.created_at < e_dt),
            "requests": _count(db, ServiceRequest, ServiceRequest.created_at >= s_dt, ServiceRequest.created_at < e_dt),
            "quotes": _count(db, Quote, Quote.created_at >= s_dt, Quote.created_at < e_dt),
            "orders": _count(db, Order, Order.created_at >= s_dt, Order.created_at < e_dt),
            "payments": _count(db, Payment, Payment.status == "confirmed", Payment.received_at >= s_dt,
                               Payment.received_at < e_dt),
            "parcels_received": _count(db, Parcel, Parcel.arrived_at >= s_dt, Parcel.arrived_at < e_dt),
            "sales": _count(db, Sale, Sale.created_at >= s_dt, Sale.created_at < e_dt),
            "claims": _count(db, Claim, Claim.created_at >= s_dt, Claim.created_at < e_dt),
        },
    }
