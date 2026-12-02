import re
from uuid import NAMESPACE_URL, uuid5
from collections import defaultdict

from pydantic import TypeAdapter

from app.party_identity import match_asset_party
from app.property_tracing import CasePartyContext, DocumentAssetRow, ExtractedAsset

_ALIASES = {
    "northwest": "nw", "northeast": "ne", "southwest": "sw", "southeast": "se",
    "north": "n", "south": "s", "east": "e", "west": "w",
    "street": "st", "avenue": "ave", "road": "rd", "drive": "dr",
    "boulevard": "blvd", "lane": "ln", "court": "ct", "circle": "cir",
    "place": "pl", "terrace": "ter", "trail": "trl", "highway": "hwy", "parkway": "pkwy",
}
_ADDRESS = re.compile(
    r"(?P<number>\d+[a-z]?)\s+"
    r"(?P<street>(?:[a-z0-9]+\s+){1,7}"
    r"(?:street|st|avenue|ave|road|rd|drive|dr|boulevard|blvd|lane|ln|court|ct|"
    r"circle|cir|place|pl|way|terrace|ter|trail|trl|highway|hwy|parkway|pkwy|loop))\b"
    r"(?:\s+(?P<direction>nw|ne|sw|se|northwest|northeast|southwest|southeast|north|south|east|west))?"
)
_UNIT = re.compile(r"\b(?:unit|apt|apartment|suite|ste)\s*(?:(?:no|number)\.?\s*)?#?\s*([a-z0-9-]+)")
_ACCOUNT = re.compile(r"\b(?:loan|account)\s*(?:number|no\.?|#)\s*[:#]?\s*([a-z0-9*-]+)")
_LOAN_WORDS = set(
    "proposed residential fixed rate conventional purchase loan mortgage for at on the "
    "property secured by lender of no number".split()
)


def _normalized(text: str) -> str:
    return " ".join(_ALIASES.get(word, word) for word in re.findall(r"[a-z0-9*]+", text.casefold()))


def _reference(record: ExtractedAsset) -> tuple[str, str, str, str]:
    addresses = set()
    units = set()
    lender = ""
    for text in (record.identity, record.name):
        lowered = text.casefold()
        for candidate in re.finditer(r"\b\d+[a-z]?\b", lowered):
            match = _ADDRESS.match(lowered, candidate.start())
            if match is None:
                continue
            street = match["street"].split()
            if any(word.isdigit() for word in street[:-2]):
                continue
            addresses.add(_normalized(match[0]))
            if record.asset_type == "mortgage" and text == record.identity:
                prefix = _ACCOUNT.sub("", lowered[:match.start()])
                prefix = re.sub(r"\bnew\s+(?=loan\b|mortgage\b)", "", prefix)
                lender = " ".join(sorted(word for word in _normalized(prefix).split() if word not in _LOAN_WORDS))
        for match in _UNIT.finditer(lowered):
            value = match[1]
            if any(character.isdigit() for character in value) or len(value) == 1:
                units.add(value)
    if record.asset_type in {"house", "mortgage"} and len(addresses) == 1 and len(units) <= 1:
        address = next(iter(addresses))
    else:
        address = f"identity:{_normalized(record.identity)}"
        units.clear()
        lender = ""
    accounts = {
        match[1] for match in _ACCOUNT.finditer(record.identity.casefold())
        if any(character.isdigit() for character in match[1])
    }
    return address, next(iter(units), ""), lender, next(iter(accounts), "") if len(accounts) <= 1 else record.identity


def _compatible(first: DocumentAssetRow, second: DocumentAssetRow) -> bool:
    if (first.user_edited or second.user_edited) and first.as_of_date and second.as_of_date and first.as_of_date != second.as_of_date:
        return False
    for left in first.sources:
        for right in second.sources:
            a, b = left.asset, right.asset
            if a.amount_basis != "unknown" and b.amount_basis != "unknown" and a.amount_basis != b.amount_basis:
                return False
            if (
                a.amount_cents is not None and b.amount_cents is not None and a.amount_cents != b.amount_cents
                and a.as_of_date is not None and b.as_of_date is not None and a.as_of_date != b.as_of_date
            ):
                return False
    return True


def _row_reference(record: DocumentAssetRow) -> tuple[str, str, str, str]:
    if record.user_edited:
        return _reference(record)
    references = [_reference(source.asset) for source in record.sources]
    parts = [{reference[index] for reference in references if reference[index]} for index in range(4)]
    if any(len(part) > 1 for part in parts):
        return f"unresolved:{record.id}", "", "", ""
    return (
        next(iter(parts[0]), ""), next(iter(parts[1]), ""),
        next(iter(parts[2]), ""), next(iter(parts[3]), ""),
    )


def asset_ownership_key(asset: ExtractedAsset, context: CasePartyContext | None) -> str | None:
    if not asset.ownership:
        return None
    match = match_asset_party(asset, context) if context is not None else None
    owner = re.sub(r"^(?:(?:proposed\s+)?(?:insureds?|buyers?|borrowers?|account holders?|owners?)\s*:\s*)", "", asset.ownership, flags=re.IGNORECASE)
    return match.role if match else _normalized(owner)


def asset_history_key(record: DocumentAssetRow) -> str:
    return str(uuid5(NAMESPACE_URL, repr(("casework:asset-history", record.kind, record.asset_type, *_row_reference(record)))))


def _combine(group: list[DocumentAssetRow], context: CasePartyContext | None) -> DocumentAssetRow:
    anchor = next((record for record in group if record.user_edited), group[0])
    comparison_values = {}
    for record in group:
        for day, value in record.comparison_values.items():
            if day in comparison_values and comparison_values[day] != value:
                raise ValueError("Conflicting dated comparison values cannot be consolidated.")
            comparison_values[day] = value
    sources = []
    for record in group:
        for source in record.sources:
            if source not in sources:
                sources.append(source)
    if len(sources) > 100:
        raise ValueError("The consolidated asset source limit has been reached.")
    assets = [source.asset for source in sources]
    primary = max(assets, key=lambda asset: (
        asset.amount_cents is not None,
        bool(context is not None and match_asset_party(asset, context)),
        asset.amount_basis != "unknown", asset.ownership is not None,
        asset.holding_status == "owned", asset.holding_status != "unknown", asset.as_of_date is not None,
    ))
    values = primary.model_dump()
    if not anchor.user_edited:
        for field in ("amount_cents", "as_of_date"):
            if values[field] is None:
                values[field] = next((getattr(asset, field) for asset in assets if getattr(asset, field) is not None), None)
        if values["ownership"] is None:
            owner_candidates = [asset for asset in assets if asset.ownership is not None and (
                primary.holding_status == "unknown" or asset.holding_status == primary.holding_status
            )]
            matched = [asset for asset in owner_candidates if context is not None and match_asset_party(asset, context)]
            values["ownership"] = next((asset.ownership for asset in matched or owner_candidates), None)
        if values["amount_basis"] == "unknown":
            values["amount_basis"] = next((asset.amount_basis for asset in assets if asset.amount_basis != "unknown"), "unknown")
        if len({asset.as_of_date for asset in assets if asset.as_of_date is not None}) > 1:
            values["as_of_date"] = None
        for field in ("acquisition_date", "acquisition_method", "title_status"):
            known = {getattr(asset, field) for asset in assets if getattr(asset, field) is not None}
            values[field] = known.pop() if len(known) == 1 else None
        transaction_dates = {(asset.transaction_date, asset.transaction_date_kind) for asset in assets if asset.transaction_date is not None}
        values["transaction_date"], values["transaction_date_kind"] = next(iter(transaction_dates)) if len(transaction_dates) == 1 else (None, None)
        evidence = []
        for field, attribute in (
            ("identity", "identity"), ("amount", "amount_cents"), ("date", "as_of_date"),
            ("ownership", "ownership"), ("status", "holding_status"),
            ("acquisition_date", "acquisition_date"), ("acquisition_method", "acquisition_method"),
            ("title_status", "title_status"), ("transaction_date", "transaction_date"),
        ):
            for asset in assets:
                if getattr(asset, attribute) == values[attribute]:
                    item = next((item for item in asset.evidence if item.field == field), None)
                    if item is not None:
                        evidence.append(item)
                        break
        values["evidence"] = evidence
    else:
        values = {field: getattr(anchor, field) for field in ExtractedAsset.model_fields}
    owners = {
        owner for asset in assets
        if asset.holding_status == primary.holding_status
        and (owner := asset_ownership_key(asset, context)) is not None
    }
    conflict = (
        len({asset.amount_cents for asset in assets if asset.amount_cents is not None}) > 1
        or len({asset.amount_basis for asset in assets if asset.amount_basis != "unknown"}) > 1
        or len(owners) > 1
        or any(len({getattr(asset, field) for asset in assets if getattr(asset, field) is not None}) > 1
               for field in ("acquisition_date", "acquisition_method", "title_status"))
        or len({(asset.transaction_date, asset.transaction_date_kind) for asset in assets if asset.transaction_date is not None}) > 1
    )
    preserve_allocations = anchor.user_edited or (
        not conflict and values["amount_cents"] == anchor.amount_cents
        and values["ownership"] == anchor.ownership
    )
    return DocumentAssetRow(
        **values, id=anchor.id, sources=sources, conflict=conflict,
        user_edited=anchor.user_edited, party_match=anchor.party_match,
        category=anchor.category, description=anchor.description,
        you_cents=anchor.you_cents if preserve_allocations else None,
        other_cents=anchor.other_cents if preserve_allocations else None,
        comparison_values=comparison_values,
    )


def consolidate_document_assets(
    values: list[dict], context: CasePartyContext | None = None,
) -> list[dict]:
    records = TypeAdapter(list[DocumentAssetRow]).validate_python(values)
    references = [_row_reference(record) for record in records]
    known_units = defaultdict(set)
    for record, (address, unit, lender, account) in zip(records, references):
        if unit:
            known_units[(record.kind, record.asset_type, address)].add(unit)
    keyed = []
    known_lenders = defaultdict(set)
    known_accounts = defaultdict(set)
    for record, (address, unit, lender, account) in zip(records, references):
        units = known_units[(record.kind, record.asset_type, address)]
        key = (record.kind, record.asset_type, address, unit or (next(iter(units)) if len(units) == 1 else ""))
        keyed.append((key, lender, account))
        if lender:
            known_lenders[key].add(lender)
        if account:
            known_accounts[key].add(account)
    groups: list[tuple[tuple[str, ...], list[DocumentAssetRow]]] = []
    for record, (key, lender, account) in zip(records, keyed):
        lenders, accounts = known_lenders[key], known_accounts[key]
        full_key = (*key, lender or (next(iter(lenders)) if len(lenders) == 1 else ""),
                    account or (next(iter(accounts)) if len(accounts) == 1 else ""))
        candidates = [
            group for group_key, group in groups if group_key == full_key
            and all(_compatible(record, item) for item in group)
            and not (record.user_edited and any(item.user_edited for item in group))
        ]
        if len(candidates) == 1:
            candidates[0].append(record)
        else:
            groups.append((full_key, [record]))
    return [_combine(group, context).model_dump(mode="json") for _, group in groups]
