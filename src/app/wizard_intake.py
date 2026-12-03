import logging
import re
from datetime import date as Date
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal, TypeVar
from urllib.parse import urlparse
from uuid import UUID

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth_routes import require_current_user
from app.asset_overview import sync_case_milestones
from app.case_access import resolve_case_access
from app.case_lifecycle import lifecycle_write_allowed
from app.config import get_settings
from app.database import get_db
from app.deletion import require_scope_active
from app.documents import DocumentExtractionError, extract_document_pages
from app.failure_logging import log_failure_event
from app.models import Case, Document, DocumentAnalysisJob, DocumentAnalysisRequest, User
from app.asset_consolidation import asset_ownership_key, consolidate_document_assets
from app.party_identity import case_party_context, extract_party_identities, match_account_party
from app.property_tracing import DocumentAssetRow, DocumentAssetSource, validate_iso_calendar_date
from app.settlement_routes import _authorize_case, _lock_case
from app.storage import ObjectStorage
from app.validation import UploadValidationError

logger = logging.getLogger(__name__)
router = APIRouter(tags=["wizard intake"])
storage = ObjectStorage()
WizardEntry = TypeVar("WizardEntry", bound=BaseModel)
PetitionDateKey = Literal["cohabitation", "marriage", "separation", "petition"]


class WizardIntakeDate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: Date | None = None
    unknown: bool = False

    @field_validator("date", mode="before")
    @classmethod
    def validate_date(cls, value: object) -> object:
        return validate_iso_calendar_date(value)

    @model_validator(mode="after")
    def unknown_date_must_be_empty(self) -> "WizardIntakeDate":
        if self.unknown and self.date is not None:
            raise ValueError("A date cannot be both entered and marked unknown.")
        return self


class WizardIntakeDates(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cohabitation: WizardIntakeDate = Field(default_factory=WizardIntakeDate)
    marriage: WizardIntakeDate = Field(default_factory=WizardIntakeDate)
    separation: WizardIntakeDate = Field(default_factory=WizardIntakeDate)
    petition: WizardIntakeDate = Field(default_factory=WizardIntakeDate)


class WizardFinanceDocument(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: UUID
    filename: str = Field(default="", max_length=255)


class WizardFinanceEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=100)
    kind: Literal["asset", "debt"] = "asset"
    category: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=1000)
    acquired_date: Date | None = None
    acquired_date_basis: Literal["acquisition", "agreement", "proposed_closing", "closing", "recorded"] | None = None
    acquisition_method: Literal[
        "purchase", "inheritance", "gift", "pre_existing", "other"
    ] | None = None
    amount: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    owners: str = Field(default="", max_length=240)
    holding: Literal["individual", "joint", "unclear"] | None = None
    source_document_id: UUID | None = None
    source_filename: str = Field(default="", max_length=255)
    analysis_key: UUID | None = None
    source_documents: list[WizardFinanceDocument] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def normalize_sources(self) -> "WizardFinanceEntry":
        if not self.source_documents and self.source_document_id is not None:
            self.source_documents = [WizardFinanceDocument(document_id=self.source_document_id, filename=self.source_filename)]
        if len({source.document_id for source in self.source_documents}) != len(self.source_documents):
            raise ValueError("Source documents must be unique within an entry.")
        if self.source_documents:
            self.source_document_id = self.source_documents[0].document_id
            self.source_filename = self.source_documents[0].filename
        return self

    @field_validator("acquired_date", mode="before")
    @classmethod
    def validate_acquired_date(cls, value: object) -> object:
        return validate_iso_calendar_date(value)

    @field_validator("amount", mode="before")
    @classmethod
    def empty_amount_is_none(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator("acquisition_method", "holding", mode="before")
    @classmethod
    def empty_selection_is_none(cls, value: object) -> object:
        return None if value == "" else value


class WizardIssueEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=100)
    finance_id: str | None = Field(default=None, min_length=1, max_length=100)
    topic: str = Field(default="", max_length=240)
    outcome: str = Field(default="", max_length=2000)


class WizardAgreementEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=100)
    finance_id: str | None = Field(default=None, min_length=1, max_length=100)
    summary: str = Field(default="", max_length=2000)
    date: Date | None = None

    @field_validator("date", mode="before")
    @classmethod
    def validate_date(cls, value: object) -> object:
        return validate_iso_calendar_date(value)


def _unique_entry_ids(entries: list[WizardEntry]) -> list[WizardEntry]:
    ids = [getattr(entry, "id") for entry in entries]
    if len(ids) != len(set(ids)):
        raise ValueError("Wizard entry IDs must be unique within a section.")
    return entries


class WizardIntakeDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal[1] = 1
    active_section: Literal["dates", "finances", "counteroffer", "issues", "agreements", "review"] | None = None
    filed: Literal["yes", "no"] | None = None
    role: Literal["petitioner", "respondent"] | None = None
    petition_document_id: UUID | None = None
    dates: WizardIntakeDates = Field(default_factory=WizardIntakeDates)
    finances: list[WizardFinanceEntry] = Field(default_factory=list, max_length=250)
    issues: list[WizardIssueEntry] = Field(default_factory=list, max_length=250)
    agreements: list[WizardAgreementEntry] = Field(default_factory=list, max_length=250)

    @field_validator("finances", "issues", "agreements")
    @classmethod
    def entries_have_unique_ids(cls, value: list[WizardEntry]) -> list[WizardEntry]:
        return _unique_entry_ids(value)

    @model_validator(mode="after")
    def notes_reference_existing_finances(self) -> "WizardIntakeDraft":
        ids = {entry.id for entry in self.finances}
        if any(entry.finance_id is not None and entry.finance_id not in ids
               for entry in [*self.issues, *self.agreements]):
            raise ValueError("An issue or agreement must reference an existing asset or debt.")
        return self


TEST_ACCOUNT_PREFILL_EMAILS = frozenset({
    "local-test@example.com",
    "essential-test@localhost.invalid",
    "essential-preview@example.com",
    "pro-preview@example.com",
    "preview@example.com",
})


def test_account_prefill_draft(
    db: Session,
    user_id: UUID,
    database_url: str,
    auth_public_base_url: str,
) -> dict | None:
    database_host = urlparse(database_url).hostname
    preview_origin = urlparse(auth_public_base_url).netloc
    if database_host != "local-test-db" and preview_origin != "192.168.1.17:8002":
        return None
    user = db.get(User, user_id)
    if user is None or str(getattr(user, "email", "")).strip().casefold() not in TEST_ACCOUNT_PREFILL_EMAILS:
        return None
    return WizardIntakeDraft(
        active_section="dates",
        role="petitioner",
        dates=WizardIntakeDates(
            cohabitation=WizardIntakeDate(date=Date(2020, 9, 1)),
            marriage=WizardIntakeDate(date=Date(2023, 9, 1)),
            separation=WizardIntakeDate(date=Date(2026, 4, 1)),
            petition=WizardIntakeDate(date=Date(2026, 10, 1)),
        ),
        finances=[
            WizardFinanceEntry(
                id="demo-home-equity",
                kind="asset",
                category="Home equity",
                description="Fictional home equity",
                acquired_date=Date(2024, 2, 1),
                acquisition_method="purchase",
                amount=Decimal("350000"),
                owners="Joint",
                holding="joint",
            ),
            WizardFinanceEntry(
                id="demo-retirement",
                kind="asset",
                category="Retirement accounts",
                description="Sam's retirement account",
                acquired_date=Date(2017, 6, 1),
                acquisition_method="purchase",
                amount=Decimal("220000"),
                owners="Petitioner",
                holding="individual",
            ),
            WizardFinanceEntry(
                id="demo-savings",
                kind="asset",
                category="Cash and savings",
                description="Fictional joint savings",
                acquired_date=Date(2020, 10, 1),
                acquisition_method="purchase",
                amount=Decimal("75000"),
                owners="Joint",
                holding="joint",
            ),
            WizardFinanceEntry(
                id="demo-vehicle",
                kind="asset",
                category="Vehicles",
                description="Alex's car",
                acquired_date=Date(2019, 3, 1),
                acquisition_method="purchase",
                amount=Decimal("30000"),
                owners="Respondent",
                holding="individual",
            ),
            WizardFinanceEntry(
                id="demo-debt",
                kind="debt",
                category="Debt",
                description="Fictional outstanding debt",
                acquired_date=Date(2024, 5, 1),
                acquisition_method="purchase",
                amount=Decimal("45000"),
                owners="Joint",
                holding="joint",
            ),
        ],
    ).model_dump(mode="json")


class WizardIntakeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_revision: int = Field(ge=0)
    draft: WizardIntakeDraft


class WizardIntakeRead(BaseModel):
    revision: int
    draft: WizardIntakeDraft
    updated_at: datetime | None


class PetitionRoleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: UUID


class PetitionRoleRead(BaseModel):
    document_id: UUID
    filename: str | None
    account_name: str
    matched_role: Literal["petitioner", "respondent"] | None
    petitioner: str | None
    respondent: str | None
    dates: dict[PetitionDateKey, Date] = Field(default_factory=dict)


_PETITION_MONTH = (
    r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?"
    r"|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
)
_PETITION_DATE = (
    rf"(?:\d{{4}}-\d{{1,2}}-\d{{1,2}}|\d{{1,2}}[/.-]\d{{1,2}}[/.-](?:\d{{4}}|\d{{2}})"
    rf"|{_PETITION_MONTH}\.?\s+\d{{1,2}}(?:st|nd|rd|th)?,?\s+\d{{4}}"
    rf"|\d{{4}}\s+{_PETITION_MONTH}\.?\s+\d{{1,2}})"
)
_PETITION_DATE_LABELS: dict[PetitionDateKey, str] = {
    "cohabitation": r"(?:began|started)\s+(?:living\s+together|cohabiting)|(?:cohabitation|CIR)\s+(?:start\s+)?date",
    "marriage": r"(?:we\s+(?:were|got)\s+)?married|date\s+of\s+marriage|marriage\s+date",
    "separation": r"(?:we\s+)?(?:began|started)\s+living\s+in\s+separate\s+households|(?:we\s+)?separated|date\s+of\s+separation|separation\s+date",
    "petition": r"petition\s+(?:filing(?:\s+date)?|(?:was\s+)?filed)|date\s+(?:this\s+|the\s+)?petition\s+(?:was\s+)?filed|filing\s+date|^[ \t]*FILED",
}


def extract_petition_dates(text: str) -> dict[PetitionDateKey, Date]:
    result: dict[PetitionDateKey, Date] = {}
    for key, label in _PETITION_DATE_LABELS.items():
        pattern = rf"(?:{label})\s*(?:on\s*)?(?:\(\s*date\s*\)\s*)?:?\s*({_PETITION_DATE})(?!\d)"
        candidates: set[Date] = set()
        for match in re.finditer(pattern, text, re.IGNORECASE | re.MULTILINE):
            value = re.sub(r"(\d)(?:st|nd|rd|th)\b", r"\1", match[1], flags=re.IGNORECASE)
            value = re.sub(r"[,.]", "", value) if re.search(r"[A-Za-z]", value) else value.replace(".", "/").replace("-", "/")
            value = " ".join(value.split())
            for format_string in ("%Y/%m/%d", "%m/%d/%Y", "%m/%d/%y", "%B %d %Y", "%b %d %Y", "%Y %b %d", "%Y %B %d"):
                try:
                    candidates.add(datetime.strptime(value, format_string).date())
                    break
                except ValueError:
                    continue
        if len(candidates) == 1:
            result[key] = candidates.pop()
    return result


def _wizard_document(db: Session, case_id: UUID, document_id: UUID) -> Document:
    document = db.get(Document, document_id)
    if document is None or document.case_id != case_id:
        raise HTTPException(status_code=404, detail="The source file is no longer available in this case.")
    require_scope_active(db, "document", document_id)
    return document


@router.post("/cases/{case_id}/wizard-intake/petition-role", response_model=PetitionRoleRead)
def read_petition_role(
    case_id: UUID, payload: PetitionRoleRequest, response: Response,
    user: Annotated[User, Depends(require_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> PetitionRoleRead:
    response.headers["Cache-Control"] = "no-store"
    try:
        _authorize_case(db, user, case_id, write=False)
        document = _wizard_document(db, case_id, payload.document_id)
        content = storage.get(document.object_key)
        petition = extract_document_pages(content, document.extension)
        if not petition.pages[0].text.strip():
            raise HTTPException(status_code=422, detail="The petition cover has no readable text. OCR is not supported. Upload a readable PDF, DOCX or DOC copy, or choose your role manually.")
        identities = extract_party_identities(
            document.id, document.sha256,
            [{"page_number": page.page_number, "text": page.text} for page in petition.pages[:1]],
        )
        matched_role = match_account_party(identities, user.first_name, user.last_name)
        return PetitionRoleRead(
            document_id=document.id, filename=document.original_filename,
            account_name=", ".join(part.strip() for part in (user.first_name, user.last_name) if part and part.strip()),
            matched_role=matched_role,
            petitioner=identities[0].petitioner if len(identities) == 1 else None,
            respondent=identities[0].respondent if len(identities) == 1 else None,
            dates=extract_petition_dates(petition.text),
        )
    except HTTPException:
        raise
    except DocumentExtractionError as error:
        log_failure_event(logger, "petition_cover_extraction_failed", error)
        status = 503 if error.error_code in {"converter_unavailable", "conversion_failed", "conversion_timeout"} else 422
        raise HTTPException(status_code=status, detail=str(error)) from error
    except UploadValidationError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    except FileNotFoundError as error:
        raise HTTPException(status_code=404, detail="The petition file could not be found. Upload it again or choose your role manually.") from error
    except (OSError, BotoCoreError, ClientError, SQLAlchemyError) as error:
        log_failure_event(logger, "petition_cover_read_failed", error)
        raise HTTPException(status_code=503, detail="The petition cover could not be read. Retry or choose your role manually.") from error


def _read(case: Case) -> WizardIntakeRead:
    try:
        draft = WizardIntakeDraft.model_validate(case.wizard_intake_json or {})
    except ValidationError as error:
        logger.error("Stored wizard-intake draft failed schema validation.")
        raise HTTPException(
            status_code=503,
            detail="The saved wizard draft is unavailable. Please contact support.",
        ) from error
    return WizardIntakeRead(
        revision=case.wizard_intake_revision,
        draft=draft,
        updated_at=case.updated_at,
    )


@router.get(
    "/cases/{case_id}/wizard-intake",
    response_model=WizardIntakeRead,
)
def read_wizard_intake(
    case_id: UUID,
    response: Response,
    user: Annotated[User, Depends(require_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> WizardIntakeRead:
    response.headers["Cache-Control"] = "no-store"
    try:
        case = _authorize_case(db, user, case_id, write=False)
        stored = case.wizard_intake_json or {}
        saved_draft = WizardIntakeDraft.model_validate(stored)
        has_saved_values = (
            saved_draft.role == "respondent"
            or any(
                date_entry.date is not None or date_entry.unknown
                for date_entry in (
                    saved_draft.dates.cohabitation,
                    saved_draft.dates.marriage,
                    saved_draft.dates.separation,
                    saved_draft.dates.petition,
                )
            )
            or bool(saved_draft.finances)
            or bool(saved_draft.issues)
            or bool(saved_draft.agreements)
        )
        if not has_saved_values:
            settings = get_settings()
            prefill = test_account_prefill_draft(
                db,
                user.id,
                settings.database_url,
                settings.auth_public_base_url,
            )
            if prefill is not None:
                case.wizard_intake_json = prefill
                case.wizard_intake_revision = (case.wizard_intake_revision or 0) + 1
                db.commit()
        return _read(case)
    except HTTPException:
        raise
    except SQLAlchemyError as error:
        log_failure_event(logger, "wizard_intake_read_failed", error)
        raise HTTPException(
            status_code=503,
            detail="The saved wizard draft is unavailable. Please try again.",
        ) from error


@router.put(
    "/cases/{case_id}/wizard-intake",
    response_model=WizardIntakeRead,
)
def update_wizard_intake(
    case_id: UUID,
    payload: WizardIntakeUpdate,
    user: Annotated[User, Depends(require_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> WizardIntakeRead:
    try:
        membership = resolve_case_access(db, case_id, user.id)
        if membership is None or membership.suspended_at is not None:
            raise HTTPException(status_code=404, detail="Case not found.")
        if membership.role == "viewer":
            raise HTTPException(status_code=403, detail="Case is read-only.")
        case = _lock_case(db, case_id)
        if (case.metadata_json or {}).get("onboarding_reset"):
            raise HTTPException(status_code=409, detail="Finish discarding onboarding before editing its wizard.")
        if not lifecycle_write_allowed(case, f"/cases/{case_id}/wizard-intake"):
            raise HTTPException(
                status_code=409,
                detail="This case is closed and read-only. Reopen it to make changes.",
            )
        if case.wizard_intake_revision != payload.expected_revision:
            db.rollback()
            raise HTTPException(
                status_code=409,
                detail="This wizard draft changed elsewhere. Reload the case before saving again.",
            )
        if payload.draft.petition_document_id is not None:
            _wizard_document(db, case_id, payload.draft.petition_document_id)
        existing_ids = {entry.id for entry in _read(case).draft.finances}
        for index, entry in enumerate(payload.draft.finances, 1):
            if entry.id not in existing_ids and not entry.source_documents:
                missing = []
                if not entry.category.strip():
                    missing.append("category")
                if entry.acquired_date is None:
                    missing.append("date")
                if entry.amount is None:
                    missing.append("amount")
                if entry.owners not in {"Petitioner", "Respondent", "Joint"}:
                    missing.append("names on title or account")
                if payload.draft.role is None:
                    missing.append("case role")
                if missing:
                    raise HTTPException(
                        status_code=422,
                        detail=f"New asset or debt entry {index} requires: {', '.join(missing)}.",
                    )
                entry.category = entry.category.strip()
            for source in entry.source_documents:
                _wizard_document(db, case_id, source.document_id)
        case.wizard_intake_json = payload.draft.model_dump(mode="json")
        case.metadata_json = {**(case.metadata_json or {}), "resume_stage": "wizard"}
        sync_case_milestones(case)
        case.wizard_intake_revision += 1
        db.commit()
        return _read(case)
    except HTTPException:
        raise
    except (SQLAlchemyError, ValueError) as error:
        db.rollback()
        log_failure_event(logger, "wizard_intake_write_failed", error)
        raise HTTPException(
            status_code=503,
            detail="The wizard draft could not be saved. Please try again.",
        ) from error


class WizardFinanceResultsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    analysis_key: UUID


class WizardFinanceResults(BaseModel):
    assets: list[DocumentAssetRow]
    failed_document_ids: list[UUID]


@router.post("/cases/{case_id}/wizard-finance-results", response_model=WizardFinanceResults)
def read_wizard_finance_results(
    case_id: UUID,
    payload: WizardFinanceResultsRequest,
    user: Annotated[User, Depends(require_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> WizardFinanceResults:
    try:
        case = _authorize_case(db, user, case_id, write=False)
        request = db.get(DocumentAnalysisRequest, payload.analysis_key)
        if request is None or request.case_id != case_id:
            raise HTTPException(status_code=404, detail="This analysis is not available in your case.")
        jobs = db.scalars(select(DocumentAnalysisJob).where(DocumentAnalysisJob.request_id == request.id)).all()
        if not jobs or any(job.status in {"queued", "processing"} for job in jobs):
            raise HTTPException(status_code=409, detail="Wait until all selected files have finished processing.")
        successful = {job.document_id: job.source_sha256 for job in jobs if job.status in {"completed", "partial"}}
        job_ids = {job.document_id: job.id for job in jobs if job.status in {"completed", "partial"}}
        for document_id in successful:
            document = _wizard_document(db, case_id, document_id)
            if document.sha256 != successful[document_id]:
                raise HTTPException(status_code=409, detail="A source file changed. Analyze its current copy.")
        observations = []
        rows = (case.metadata_json or {}).get("asset_overview", {}).get("overview", {}).get("document_assets", [])
        for row in rows:
            for value in row.get("sources", []):
                source = DocumentAssetSource.model_validate(value)
                if job_ids.get(source.document_id) != source.analysis_job_id or successful.get(source.document_id) != source.source_sha256:
                    continue
                observations.append(DocumentAssetRow(
                    **source.asset.model_dump(), id=row["id"], sources=[source],
                ).model_dump(mode="json"))
        context = case_party_context(db, case)
        merged = consolidate_document_assets(observations, context)
        for row in merged:
            assets = [DocumentAssetSource.model_validate(value).asset for value in row["sources"]]
            for field in ("amount_cents", "ownership", "acquisition_date", "acquisition_method", "title_status"):
                known = {
                    asset_ownership_key(asset, context) if field == "ownership" else getattr(asset, field)
                    for asset in assets if getattr(asset, field) is not None
                }
                if len(known) > 1:
                    row[field] = None
                    row["conflict"] = True
        return WizardFinanceResults(
            assets=[DocumentAssetRow.model_validate(row) for row in merged],
            failed_document_ids=[job.document_id for job in jobs if job.status not in {"completed", "partial"}],
        )
    except HTTPException:
        raise
    except (SQLAlchemyError, ValueError, KeyError) as error:
        log_failure_event(logger, "wizard_finance_results_failed", error)
        raise HTTPException(status_code=503, detail="Source-backed asset results could not be loaded. Retry without uploading again.") from error
