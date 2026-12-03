from types import SimpleNamespace
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AccountAttemptUsage,
    AttemptCreditPackagePurchase,
    Case,
    DocumentCreditLedgerEntry,
    SettlementNegotiationAttempt,
    User,
)

PACKAGE_SIZES = (5, 10)
ATTEMPT_PLAN_LIMITS = {"free": 1, "essential": 3, "pro": 10}


def account_attempt_limit(user: User) -> int:
    plan = getattr(user, "attempt_plan", None)
    if plan is None:
        legacy_limit = getattr(user, "settlement_attempt_limit", None)
        if isinstance(legacy_limit, int) and legacy_limit in (1, 3, 5, 10):
            return legacy_limit
        plan = "free"
    if plan not in ATTEMPT_PLAN_LIMITS:
        raise HTTPException(status_code=503, detail="Account attempt plan is unavailable. Contact support.")
    return ATTEMPT_PLAN_LIMITS[plan]


def require_attempt_within_plan(user: User, ordinal: int) -> None:
    if ordinal > account_attempt_limit(user):
        raise HTTPException(status_code=403, detail="Your account's attempt limit has been reached.")


def account_attempt_usage(db: Session, user: User, *, lock: bool = False) -> int:
    usage = db.get(AccountAttemptUsage, user.id, with_for_update=lock)
    if usage is None:
        usage = AccountAttemptUsage(user_id=user.id, attempts_used=0)
        db.add(usage)
        db.flush()
    return usage.attempts_used


def account_attempt_usage_read(db: Session, user: User) -> dict[str, int | str]:
    limit = account_attempt_limit(user)
    used = account_attempt_usage(db, user)
    remaining = max(0, limit - used)
    return {
        "plan": user.attempt_plan,
        "attempts_used": used,
        "attempt_limit": limit,
        "attempts_remaining": remaining,
    }


def reserve_account_attempt(
    db: Session,
    user: User,
    *,
    case_id: UUID,
    attempt_ordinal: int,
    predecessor_id: UUID | None = None,
) -> bool:
    """Atomically reserve one account attempt and remain idempotent for existing attempts."""
    locked_user = db.get(User, user.id, with_for_update=True)
    if not isinstance(locked_user, User):
        locked_user = user

    existing = db.scalar(
        select(SettlementNegotiationAttempt)
        .where(
            SettlementNegotiationAttempt.case_id == case_id,
            SettlementNegotiationAttempt.attempt_ordinal == attempt_ordinal,
        )
        .limit(1)
    )
    if existing is not None:
        return False
    if predecessor_id is not None:
        existing = db.scalar(
            select(SettlementNegotiationAttempt)
            .where(SettlementNegotiationAttempt.predecessor_id == predecessor_id)
            .limit(1)
        )
        if existing is not None:
            return False

    limit = account_attempt_limit(locked_user)
    if attempt_ordinal > limit:
        raise HTTPException(status_code=403, detail="Your account's attempt limit has been reached.")

    usage = db.get(AccountAttemptUsage, locked_user.id, with_for_update=True)
    if usage is None:
        usage = AccountAttemptUsage(user_id=locked_user.id, attempts_used=0)
        db.add(usage)
        db.flush()
    elif not isinstance(usage, AccountAttemptUsage):
        usage = SimpleNamespace(attempts_used=0)
    if usage.attempts_used >= limit:
        raise HTTPException(status_code=403, detail="Your account's attempt limit has been reached.")
    usage.attempts_used += 1
    db.flush()
    return True


PACKAGE_CATALOG = {
    5: {"price_amount": 500, "currency": "usd"},
    10: {"price_amount": 800, "currency": "usd"},
}


def assign_pending_account_credits(db: Session, case: Case, user_id: UUID) -> None:
    grants = db.scalars(
        select(DocumentCreditLedgerEntry).where(
            DocumentCreditLedgerEntry.user_id == user_id,
            DocumentCreditLedgerEntry.case_id.is_(None),
            DocumentCreditLedgerEntry.source_type == "package_purchase",
            DocumentCreditLedgerEntry.delta > 0,
        ).order_by(DocumentCreditLedgerEntry.created_at, DocumentCreditLedgerEntry.id).with_for_update()
    ).all()
    for grant in grants:
        case.attempt_credit_balance += grant.delta
        grant.case_id = case.id
        grant.balance_after = case.attempt_credit_balance


def package_size_for_price(settings: object, price_id: str | None) -> int | None:
    if not isinstance(price_id, str) or not price_id:
        return None
    configured = (
        (getattr(settings, "stripe_price_id_attempt_credits_5", None), 5),
        (getattr(settings, "stripe_price_id_attempt_credits_10", None), 10),
    )
    matches = [size for configured_id, size in configured if configured_id == price_id]
    return matches[0] if len(matches) == 1 else None


def consume_finalization_credit(
    db: Session,
    case: Case,
    actor: User,
    attempt: SettlementNegotiationAttempt,
) -> dict[str, int | str | None]:
    if not case.first_finalization_used:
        case.first_finalization_used = True
        return {
            "policy": "free_first_case_finalization",
            "credit_cost": 0,
            "ledger_entry_id": None,
            "balance_after": case.attempt_credit_balance,
        }
    if case.attempt_credit_balance < 1:
        raise HTTPException(
            status_code=402,
            detail=(
                "This finalized proposal needs 1 attempt credit. Your edits are saved; "
                "purchase a 5- or 10-credit package to continue."
            ),
        )

    purchase = db.scalar(
        select(AttemptCreditPackagePurchase)
        .where(
            AttemptCreditPackagePurchase.case_id == case.id,
            AttemptCreditPackagePurchase.status.in_(("paid", "refund_pending")),
            AttemptCreditPackagePurchase.credits_used < AttemptCreditPackagePurchase.package_size,
        )
        .order_by(AttemptCreditPackagePurchase.created_at)
        .with_for_update()
        .limit(1)
    )
    if isinstance(purchase, AttemptCreditPackagePurchase) and purchase.status == "refund_pending":
        raise HTTPException(
            status_code=409,
            detail="A package refund is being processed; finalization is temporarily unavailable.",
        )
    case.attempt_credit_balance -= 1
    if isinstance(purchase, AttemptCreditPackagePurchase):
        purchase.credits_used += 1
    entry = DocumentCreditLedgerEntry(
        id=uuid4(),
        user_id=actor.id,
        case_id=case.id,
        proposal_version_id=None,
        idempotency_key=f"finalization:{attempt.id}",
        source_type="attempt_finalization",
        source_reference=str(attempt.id),
        package_purchase_id=purchase.id if isinstance(purchase, AttemptCreditPackagePurchase) else None,
        delta=-1,
        balance_after=case.attempt_credit_balance,
    )
    db.add(entry)
    return {
        "policy": "attempt_credit",
        "credit_cost": 1,
        "ledger_entry_id": str(entry.id),
        "balance_after": case.attempt_credit_balance,
    }


def grant_package_credits(
    db: Session,
    case: Case,
    buyer: User,
    *,
    package_size: int,
    checkout_session_id: str,
    purchase: AttemptCreditPackagePurchase | None = None,
) -> bool:
    if package_size not in PACKAGE_SIZES:
        return False
    idempotency_key = f"stripe-checkout:{checkout_session_id}"
    existing = db.scalar(
        select(DocumentCreditLedgerEntry.id).where(
            DocumentCreditLedgerEntry.case_id == case.id,
            DocumentCreditLedgerEntry.idempotency_key == idempotency_key,
        )
    )
    if existing is not None:
        return False

    case.attempt_credit_balance += package_size
    db.add(
        DocumentCreditLedgerEntry(
            id=uuid4(),
            user_id=buyer.id,
            case_id=case.id,
            proposal_version_id=None,
            idempotency_key=idempotency_key,
            source_type="package_purchase",
            source_reference=checkout_session_id,
            package_purchase_id=purchase.id if purchase else None,
            delta=package_size,
            balance_after=case.attempt_credit_balance,
        )
    )
    return True
