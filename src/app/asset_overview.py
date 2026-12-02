"""Validated, explicitly entered dated balances for the case overview."""

from datetime import date
from typing import Literal
from uuid import uuid5

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.property_tracing import AssetEvidence, CasePartyContext, DatedAssetValue, DocumentAssetRow, DocumentAssetSource
from app.models import Case
OVERVIEW_CATEGORIES = frozenset({
    "Home equity", "Retirement accounts", "Cash and savings", "Vehicles",
})

class OverviewBalance(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: str = Field(min_length=1, max_length=120, pattern=r"\S")
    you_cents: int | None = Field(default=None, ge=-10**14, le=10**14, strict=True)
    other_cents: int | None = Field(default=None, ge=-10**14, le=10**14, strict=True)


class OverviewSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: date
    balances: list[OverviewBalance] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def unique_categories(self) -> "OverviewSnapshot":
        if len({item.category for item in self.balances}) != len(self.balances):
            raise ValueError("Balance categories must be unique within a dated snapshot.")
        you = sum(item.you_cents or 0 for item in self.balances)
        other = sum(item.other_cents or 0 for item in self.balances)
        if any(abs(total) > 9_007_199_254_740_991 for total in (you, other, you + other)):
            raise ValueError("Snapshot totals exceed the supported exact-integer range.")
        return self


class OverviewMilestone(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1, max_length=80, pattern=r"\S")
    date: date
    intake_key: Literal["cohabitation", "marriage", "separation", "petition"] | None = None


class IntakeAssetRow(DocumentAssetRow):
    finance_id: str = Field(min_length=1, max_length=100)
    intake_baseline: bool = True
    user_edited: Literal[True] = True
    evidence: list[AssetEvidence] = Field(default_factory=list, max_length=12)
    sources: list[DocumentAssetSource] = Field(default_factory=list, max_length=100)


class AssetOverview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    snapshots: list[OverviewSnapshot] = Field(default_factory=list, max_length=200)
    milestones: list[OverviewMilestone] = Field(default_factory=list, max_length=100)
    document_assets: list[DocumentAssetRow] = Field(default_factory=list, max_length=250)
    intake_assets: list[IntakeAssetRow] = Field(default_factory=list, max_length=250)
    dated_category_values: dict[date, list[OverviewBalance]] = Field(default_factory=dict, max_length=1000)

    @model_validator(mode="after")
    def unique_dates(self) -> "AssetOverview":
        if len({item.date for item in self.snapshots}) != len(self.snapshots):
            raise ValueError("Snapshot dates must be unique.")
        for day, balances in self.dated_category_values.items():
            OverviewSnapshot(date=day, balances=balances)
        assets = [*self.document_assets, *self.intake_assets]
        if len({item.id for item in assets}) != len(assets):
            raise ValueError("Document asset row identities must be unique.")
        keys = [item.intake_key for item in self.milestones if item.intake_key is not None]
        if len(set(keys)) != len(keys):
            raise ValueError("Standard relationship milestone identities must be unique.")
        return self


class AssetOverviewUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_revision: int = Field(ge=0, strict=True)
    overview: AssetOverview
    your_role: Literal["petitioner", "respondent"] | None = None


class AssetOverviewRead(BaseModel):
    revision: int = Field(default=0, ge=0)
    overview: AssetOverview = Field(default_factory=AssetOverview)
    party_context: CasePartyContext = Field(default_factory=CasePartyContext)
    history_keys: dict[str, str] = Field(default_factory=dict)


STANDARD_MILESTONES = {
    "cohabitation": ("cohabitation_start_date", "Cohabitation / CIR start"),
    "marriage": ("marriage_date", "Marriage"),
    "separation": ("separation_start_date", "Separation"),
    "petition": ("divorce_filing_date", "Petition filing"),
}


def with_case_finances(case: Case, overview: AssetOverview) -> AssetOverview:
    from app.wizard_intake import WizardIntakeDraft

    draft = WizardIntakeDraft.model_validate(case.wizard_intake_json or {})
    result = overview.model_copy(deep=True)
    previous_baselines = {item.finance_id: item for item in result.intake_assets if item.intake_baseline}
    result.intake_assets = [item for item in result.intake_assets if not item.intake_baseline]
    for index, entry in enumerate(draft.finances, 1):
        name = entry.description.strip() or entry.category.strip()
        if not (name or entry.amount is not None or entry.acquired_date or entry.owners
                or entry.holding or entry.acquisition_method):
            continue
        name = name or f"{'Debt' if entry.kind == 'debt' else 'Asset'} {index}"
        document_ids = {source.document_id for source in entry.source_documents}
        kind = "liability" if entry.kind == "debt" else "asset"
        amount = int(entry.amount * 100) if entry.amount is not None else None
        you = other = None
        owner = entry.owners.strip().casefold()
        if amount is not None:
            sign = -1 if kind == "liability" else 1
            if owner == "joint" or (entry.holding == "joint" and owner in {"", "petitioner", "respondent"}):
                you = (amount // 2) * sign
                other = (amount - amount // 2) * sign
            elif owner in {"petitioner", "respondent"} and draft.role is not None:
                you, other = (amount * sign, 0) if owner == draft.role else (0, amount * sign)
        if any(
            row.kind == kind and row.identity.casefold() in entry.description.casefold()
            and any(source.document_id in document_ids for source in row.sources)
            for row in result.document_assets
        ):
            continue
        previous = previous_baselines.get(entry.id)
        values = dict(previous.comparison_values) if previous else {}
        if previous and (previous.amount_cents, previous.you_cents, previous.other_cents) != (amount, you, other):
            dates = {item.date for item in result.milestones} | {item.date for item in result.snapshots}
            dates.update(
                observed for row in overview.intake_assets
                if (observed := row.as_of_date or row.acquisition_date or row.transaction_date) is not None
            )
            dates.update(
                observed for row in overview.document_assets
                if (observed := row.as_of_date or row.acquisition_date or row.transaction_date) is not None
            )
            dates.update(overview.dated_category_values)
            if entry.acquired_date is not None:
                dates.add(entry.acquired_date)
            for row in [*overview.intake_assets, *overview.document_assets]:
                dates.update(row.comparison_values)
                dates.update(
                    observed for source in row.sources
                    if (observed := source.asset.as_of_date or source.asset.acquisition_date or source.asset.transaction_date) is not None
                )
            if dates:
                latest = max(dates)
                for selected in dates:
                    if selected >= latest or selected in values:
                        continue
                    history = [
                        row for row in overview.intake_assets if row.finance_id == entry.id
                        and (observed := row.as_of_date or row.acquisition_date or row.transaction_date) is not None
                        and observed <= selected
                        and (row.acquisition_date is None or row.acquisition_date <= selected)
                    ]
                    if history:
                        old = max(history, key=lambda row: (
                            row.as_of_date or row.acquisition_date or row.transaction_date,
                            not row.intake_baseline,
                        ))
                        values[selected] = DatedAssetValue(
                            amount_cents=old.amount_cents, you_cents=old.you_cents, other_cents=old.other_cents,
                        )
                values[latest] = DatedAssetValue(
                    amount_cents=amount, you_cents=you, other_cents=other,
                )
        result.intake_assets.append(IntakeAssetRow(
            id=uuid5(case.id, f"intake-asset:{entry.id}"), finance_id=entry.id,
            kind=kind, asset_type="other", name=name[:200], identity=entry.id,
            category=entry.category, description=entry.description,
            amount_cents=amount, you_cents=you, other_cents=other,
            amount_basis="estimate", as_of_date=entry.acquired_date,
            acquisition_date=entry.acquired_date if entry.acquired_date_basis in {None, "acquisition"} else None,
            transaction_date=entry.acquired_date if entry.acquired_date_basis not in {None, "acquisition"} else None,
            transaction_date_kind=entry.acquired_date_basis if entry.acquired_date is not None and entry.acquired_date_basis not in {None, "acquisition"} else None,
            acquisition_method=entry.acquisition_method, title_status=entry.holding,
            ownership=entry.owners or None, holding_status="unknown",
            explanation=name, uncertainty="User-entered information, not a document-verified valuation.",
            comparison_values=values,
        ))
    return AssetOverview.model_validate(result.model_dump())


def with_case_milestones(case: Case, overview: AssetOverview) -> AssetOverview:
    result = overview.model_copy(deep=True)
    dates = (case.wizard_intake_json or {}).get("dates", {})
    profile = case.relationship_milestones or {}
    for key, (field, label) in STANDARD_MILESTONES.items():
        existing = next((item for item in result.milestones if item.intake_key == key), None)
        raw = dates[key].get("date") if key in dates and not dates[key].get("unknown") else None
        if key not in dates:
            raw = profile.get(field)
        result.milestones = [item for item in result.milestones if item.intake_key != key]
        if raw:
            result.milestones.append(OverviewMilestone(
                label=existing.label if existing else label, date=raw, intake_key=key,
            ))
    return with_case_finances(case, result)


def sync_case_milestones(case: Case) -> None:
    metadata = dict(case.metadata_json or {})
    current = AssetOverviewRead.model_validate(metadata.get("asset_overview", {}))
    overview = with_case_milestones(case, current.overview)
    dates = (case.wizard_intake_json or {}).get("dates", {})
    profile = dict(case.relationship_milestones or {})
    for key, (field, _label) in STANDARD_MILESTONES.items():
        if key in dates:
            profile[field] = None if dates[key].get("unknown") else dates[key].get("date")
    case.relationship_milestones = profile
    if overview != current.overview:
        metadata["asset_overview"] = AssetOverviewRead(
            revision=current.revision + 1, overview=overview,
        ).model_dump(mode="json", exclude={"party_context", "history_keys"})
        case.metadata_json = metadata


class OverviewProposalRow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str = Field(min_length=1, max_length=400)
    name: str = Field(min_length=1, max_length=200)
    kind: Literal["asset", "liability"]
    category: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=1000)
    observed_date: date | None = None
    acquisition_method: str | None = Field(default=None, max_length=40)
    ownership: str | None = Field(default=None, max_length=500)
    title_status: Literal["individual", "joint", "unclear"] | None = None
    you_cents: int = Field(ge=-10**14, le=10**14, strict=True)
    other_cents: int = Field(ge=-10**14, le=10**14, strict=True)
    amount_cents: int = Field(ge=-10**14, le=10**14, strict=True)

    @model_validator(mode="after")
    def consistent_amounts(self) -> "OverviewProposalRow":
        if self.you_cents + self.other_cents != self.amount_cents:
            raise ValueError("Both party amounts must add up to the combined amount.")
        if self.kind == "asset":
            valid = 0 <= self.you_cents <= self.amount_cents and 0 <= self.other_cents <= self.amount_cents
        else:
            valid = self.amount_cents <= self.you_cents <= 0 and self.amount_cents <= self.other_cents <= 0
        if not valid:
            raise ValueError("Party amounts must have the asset or debt sign and stay within the combined amount.")
        return self


class OverviewScenarioExport(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_revision: int = Field(ge=0, strict=True)
    attempt_ordinal: int = Field(ge=1, strict=True)
    start_date: date
    end_date: date
    community_share_bps: int = Field(ge=0, le=10000, strict=True)
    proposal_date: date | None = None
    proposal_rows: list[OverviewProposalRow] = Field(default_factory=list, max_length=600)
    proposal_redacted: bool = False

    @model_validator(mode="after")
    def ordered_dates(self) -> "OverviewScenarioExport":
        if self.start_date > self.end_date:
            raise ValueError("Start date must not follow the division date.")
        if self.proposal_date is not None and not self.proposal_rows:
            raise ValueError("The selected comparison date has no proposal rows.")
        if len({row.key for row in self.proposal_rows}) != len(self.proposal_rows):
            raise ValueError("Proposal row identities must be unique.")
        return self

    def snapshots(self, overview: AssetOverview) -> tuple[OverviewSnapshot, OverviewSnapshot]:
        def dated(snapshot: OverviewSnapshot) -> OverviewSnapshot:
            balances = {item.category: item for item in snapshot.balances}
            balances.update({item.category: item for item in overview.dated_category_values.get(snapshot.date, [])})
            return OverviewSnapshot(date=snapshot.date, balances=list(balances.values()))

        dates = {snapshot.date: snapshot for snapshot in overview.snapshots}
        start, end = dates.get(self.start_date), dates.get(self.end_date)
        if start is not None and end is not None and all(
            snapshot.balances
            and all(balance.you_cents is not None and balance.other_cents is not None for balance in snapshot.balances)
            and (not overview.intake_assets
                 or OVERVIEW_CATEGORIES.issubset({balance.category for balance in snapshot.balances}))
            for snapshot in (start, end)
        ):
            return dated(start), dated(end)
        if not overview.intake_assets:
            result = []
            for selected in (self.start_date, self.end_date):
                balances: dict[str, OverviewBalance] = {}
                for snapshot in sorted(overview.snapshots, key=lambda item: item.date, reverse=True):
                    if snapshot.date <= selected:
                        for balance in snapshot.balances:
                            balances.setdefault(balance.category, balance)
                balances.update({item.category: item for item in overview.dated_category_values.get(selected, [])})
                if not balances or any(
                    balance.you_cents is None or balance.other_cents is None
                    for balance in balances.values()
                ):
                    raise ValueError("Both dates require saved balances with known amounts for both parties.")
                result.append(OverviewSnapshot(date=selected, balances=list(balances.values())))
            return result[0], result[1]
        return (
            dated(intake_scenario_snapshot(overview.intake_assets, self.start_date)),
            dated(intake_scenario_snapshot(overview.intake_assets, self.end_date)),
        )


def intake_scenario_snapshot(rows: list[IntakeAssetRow], selected_date: date) -> OverviewSnapshot:
    history: dict[str, list[IntakeAssetRow]] = {}
    for row in rows:
        history.setdefault(row.finance_id, []).append(row)
    totals: dict[str, tuple[int, int]] = {}
    issues: list[str] = []
    for observations in history.values():
        dated = [
            (observed, not row.intake_baseline, row)
            for row in observations
            if (observed := row.as_of_date or row.acquisition_date or row.transaction_date) is not None
            and observed <= selected_date
            and (row.acquisition_date is None or row.acquisition_date <= selected_date)
        ]
        if not dated:
            undated = next((row for row in observations
                            if not (row.as_of_date or row.acquisition_date or row.transaction_date)), None)
            if undated is not None:
                issues.append(f"{undated.name}: add a date")
            continue
        row = max(dated, key=lambda item: (item[0], item[1]))[2]
        override = next((item.comparison_values[selected_date] for item in observations
                         if selected_date in item.comparison_values), None)
        if override is not None:
            row = row.model_copy(update=override.model_dump())
        category = row.category.strip()
        if row.conflict or row.you_cents is None or row.other_cents is None:
            issues.append(f"{row.name}: verify and save both party amounts")
            continue
        label = "Debt" if row.kind == "liability" else category or row.name[:120]
        you, other = totals.get(label, (0, 0))
        totals[label] = you + row.you_cents, other + row.other_cents
    if issues:
        raise ValueError(f"{selected_date}: {'; '.join(issues)}.")
    if any(abs(amount) > 10**14 for pair in totals.values() for amount in pair) or len(totals) > 100:
        raise ValueError(f"{selected_date}: category balances exceed the supported limits.")
    return OverviewSnapshot(date=selected_date, balances=[
        OverviewBalance(category=label, you_cents=you, other_cents=other)
        for label, (you, other) in totals.items()
    ])
