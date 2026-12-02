import re
from datetime import date, datetime
from typing import Literal

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

AcquisitionMethod = Literal["purchase", "inheritance", "gift", "pre_existing", "other"]
TitleStatus = Literal["joint", "individual"]
AssetClassification = Literal[
    "separate_property_candidate",
    "community_property_candidate",
    "post_separation_candidate",
    "needs_review",
]


class AssetEvidence(BaseModel):
    model_config = ConfigDict(extra="forbid")

    field: Literal["identity", "amount", "date", "ownership", "status", "acquisition_date", "acquisition_method", "title_status", "transaction_date"]
    source_quote: str = Field(min_length=1, max_length=2000, pattern=r"\S")
    source_page_number: int | None = Field(default=None, ge=1, strict=True)


class ExtractedAsset(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["asset", "liability"]
    asset_type: Literal["house", "mortgage", "bank_account", "retirement", "vehicle", "credit_card", "loan", "other"]
    name: str = Field(min_length=1, max_length=200)
    identity: str = Field(min_length=1, max_length=300)
    amount_cents: int | None = Field(default=None, ge=0, le=10**14, strict=True)
    amount_basis: Literal["market_value", "purchase_price", "balance", "payoff", "estimate", "unknown"]
    as_of_date: date | None = None
    acquisition_date: date | None = None
    transaction_date: date | None = None
    transaction_date_kind: Literal["agreement", "proposed_closing", "closing", "recorded"] | None = None
    acquisition_method: AcquisitionMethod | None = None
    title_status: Literal["individual", "joint", "unclear"] | None = None
    ownership: str | None = Field(default=None, max_length=500)
    holding_status: Literal["owned", "proposed", "unknown"]
    explanation: str = Field(min_length=1, max_length=1000)
    uncertainty: str = Field(max_length=1000)
    evidence: list[AssetEvidence] = Field(min_length=1, max_length=12)

    @field_validator("as_of_date", "acquisition_date", "transaction_date", mode="before")
    @classmethod
    def calendar_date_only(cls, value: object) -> object:
        return validate_iso_calendar_date(value)

    @model_validator(mode="after")
    def populated_values_require_evidence(self) -> "ExtractedAsset":
        fields = {item.field for item in self.evidence}
        required = {"identity"}
        if self.amount_cents is not None:
            required.add("amount")
        if self.as_of_date is not None:
            required.add("date")
        if self.ownership is not None:
            required.add("ownership")
        if self.holding_status != "unknown":
            required.add("status")
        for field in ("acquisition_date", "acquisition_method", "title_status", "transaction_date"):
            if getattr(self, field) is not None:
                required.add(field)
        if not getattr(self, "user_edited", False) and not required.issubset(fields):
            raise ValueError("Each populated amount, date, ownership and holding status requires source evidence.")
        if (self.transaction_date is None) != (self.transaction_date_kind is None):
            raise ValueError("A transaction date and its date kind must be provided together.")
        if self.asset_type in {"mortgage", "credit_card", "loan"} and self.kind != "liability":
            raise ValueError("Mortgages, credit cards and loans must be liabilities.")
        return self


class DocumentAssetSource(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: UUID
    source_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    analysis_job_id: UUID | None = None
    asset: ExtractedAsset


class PartyIdentityEvidence(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: UUID
    source_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    petitioner: str = Field(min_length=1, max_length=200)
    respondent: str = Field(min_length=1, max_length=200)
    source_quote: str = Field(min_length=1, max_length=2000)
    source_page_number: int | None = Field(default=None, ge=1, strict=True)


class CasePartyContext(BaseModel):
    model_config = ConfigDict(extra="forbid")

    your_role: Literal["petitioner", "respondent"] | None = None
    petitioner: str | None = None
    respondent: str | None = None
    conflict: bool = False
    sources: list[PartyIdentityEvidence] = Field(default_factory=list, max_length=200)


class AssetPartyMatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["petitioner", "respondent", "joint"]
    name: str
    sources: list[PartyIdentityEvidence] = Field(min_length=1, max_length=200)


class DatedAssetValue(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amount_cents: int | None = Field(default=None, ge=0, le=10**14, strict=True)
    you_cents: int | None = Field(default=None, ge=-10**14, le=10**14, strict=True)
    other_cents: int | None = Field(default=None, ge=-10**14, le=10**14, strict=True)


class DocumentAssetRow(ExtractedAsset):
    id: UUID
    category: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=1000)
    you_cents: int | None = Field(default=None, ge=-10**14, le=10**14, strict=True)
    other_cents: int | None = Field(default=None, ge=-10**14, le=10**14, strict=True)
    sources: list[DocumentAssetSource] = Field(min_length=1, max_length=100)
    conflict: bool = False
    user_edited: bool = False
    party_match: AssetPartyMatch | None = None
    comparison_values: dict[date, DatedAssetValue] = Field(default_factory=dict, max_length=1000)

    @model_validator(mode="after")
    def allocations_match_total(self) -> "DocumentAssetRow":
        if self.you_cents is not None and self.other_cents is not None:
            allocated = self.you_cents + self.other_cents
            if (self.kind == "liability" and allocated > 0) or (self.kind == "asset" and allocated < 0):
                raise ValueError("Combined allocations must use the asset or liability sign.")
        if self.you_cents is not None and self.other_cents is not None and self.amount_cents is not None:
            total = self.amount_cents * (-1 if self.kind == "liability" else 1)
            if self.you_cents + self.other_cents != total:
                raise ValueError("Party allocations must equal the signed asset or liability amount.")
        for value in self.comparison_values.values():
            if value.you_cents is not None and value.other_cents is not None:
                total = value.you_cents + value.other_cents
                if (self.kind == "liability" and total > 0) or (self.kind == "asset" and total < 0):
                    raise ValueError("Dated allocations must use the asset or liability sign.")
                if value.amount_cents is not None and total != value.amount_cents * (-1 if self.kind == "liability" else 1):
                    raise ValueError("Dated allocations must equal the signed asset or liability amount.")
        return self


class RelationshipMilestones(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cohabitation_start_date: date | None = None
    marriage_date: date | None = None
    separation_start_date: date | None = None
    divorce_filing_date: date | None = None

    @field_validator(
        "cohabitation_start_date",
        "marriage_date",
        "separation_start_date",
        "divorce_filing_date",
        mode="before",
    )
    @classmethod
    def milestone_dates_must_be_iso_calendar_dates(cls, value: object) -> object:
        return validate_iso_calendar_date(value)


class PropertyAsset(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    acquisition_date: date
    acquisition_method: AcquisitionMethod
    title_status: TitleStatus

    @field_validator("acquisition_date", mode="before")
    @classmethod
    def acquisition_date_must_be_iso_calendar_date(cls, value: object) -> object:
        return validate_iso_calendar_date(value)

    @field_validator("name")
    @classmethod
    def name_must_not_be_blank(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Asset name cannot be blank.")
        return normalized


class PropertyTracingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    relationship_milestones: RelationshipMilestones
    assets: list[PropertyAsset] = Field(max_length=250)


def validate_iso_calendar_date(value: object) -> object:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        raise ValueError("Use an ISO calendar date in YYYY-MM-DD format.")
    if isinstance(value, date):
        return value
    if not isinstance(value, str) or re.fullmatch(r"\d{4}-\d{2}-\d{2}", value) is None:
        raise ValueError("Use an ISO calendar date in YYYY-MM-DD format.")
    return value


def classify_asset(
    asset: PropertyAsset,
    milestones: RelationshipMilestones,
) -> AssetClassification:
    if asset.acquisition_method in {"inheritance", "gift", "pre_existing"}:
        return "separate_property_candidate"

    relationship_starts = [
        milestone
        for milestone in (
            milestones.cohabitation_start_date,
            milestones.marriage_date,
        )
        if milestone is not None
    ]
    relationship_start = min(relationship_starts) if relationship_starts else None
    separation = milestones.separation_start_date

    if relationship_start is not None and asset.acquisition_date < relationship_start:
        return "separate_property_candidate"
    if separation is not None and asset.acquisition_date > separation:
        return "post_separation_candidate"
    if relationship_start is None or separation is None:
        return "needs_review"
    if (
        asset.acquisition_date <= separation
        and asset.acquisition_method == "purchase"
        and asset.title_status == "joint"
    ):
        return "community_property_candidate"
    return "needs_review"
