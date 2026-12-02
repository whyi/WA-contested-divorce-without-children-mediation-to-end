import re
import unicodedata
from copy import deepcopy
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Case, DeletionTombstone, Document, DocumentExtraction
from app.property_tracing import (
    AssetPartyMatch,
    CasePartyContext,
    DocumentAssetRow,
    ExtractedAsset,
    PartyIdentityEvidence,
)

_CAPTION = re.compile(
    r"^\s*Petitioner(?:[ \t]*\([^\n)]{1,120}\))?\s*:\s*"
    r"(?P<petitioner>[^\r\n|]+)\s*\n\s*(?:And\s+)?"
    r"Respondent(?:[ \t]*\([^\n)]{1,120}\))?\s*:\s*"
    r"(?P<respondent>[^\r\n|]+)",
    re.IGNORECASE | re.MULTILINE,
)


def _words(text: str) -> list[str]:
    normalized = unicodedata.normalize("NFKC", text).casefold()
    return re.findall(r"[^\W\d_]+", re.sub(r"(?<=\w)['\u2019](?=\w)", "", normalized))


def _name_words(name: str) -> list[str]:
    if "," in name:
        family, given = name.split(",", 1)
        return _words(given) + _words(family)
    return _words(name)


def extract_party_identities(
    document_id: UUID, source_sha256: str, pages: list[dict],
) -> list[PartyIdentityEvidence]:
    identities = []
    seen = set()
    for page in pages:
        text = page["text"]
        for match in _CAPTION.finditer(text):
            petitioner, respondent = (match[name].strip() for name in ("petitioner", "respondent"))
            key = (tuple(_name_words(petitioner)), tuple(_name_words(respondent)))
            if (
                min(len(key[0]), len(key[1])) < 2 or key in seen
                or max(len(petitioner), len(respondent)) > 200 or len(match[0].strip()) > 2000
            ):
                continue
            identities.append(PartyIdentityEvidence(
                document_id=document_id, source_sha256=source_sha256,
                petitioner=petitioner, respondent=respondent,
                source_quote=match[0].strip(), source_page_number=page["page_number"],
            ))
            seen.add(key)
    return identities


def match_account_party(
    identities: list[PartyIdentityEvidence], first_name: str | None, last_name: str | None,
) -> Literal["petitioner", "respondent"] | None:
    given, family = _words(first_name or ""), _words(last_name or "")
    if not given or not family or not identities:
        return None
    names = {
        role: {tuple(_name_words(getattr(source, role))) for source in identities}
        for role in ("petitioner", "respondent")
    }
    if any(len(values) != 1 for values in names.values()):
        return None

    def matches(role: str) -> bool:
        name = list(next(iter(names[role])))
        return (
            len(name) >= len(given) + len(family)
            and name[:len(given)] == given and name[-len(family):] == family
        )

    petitioner, respondent = matches("petitioner"), matches("respondent")
    if petitioner == respondent:
        return None
    return "petitioner" if petitioner else "respondent"


def case_party_context(db: Session, case: Case) -> CasePartyContext:
    sources = []
    seen = set()
    rows = db.execute(
        select(DocumentExtraction, Document)
        .join(Document, Document.id == DocumentExtraction.document_id)
        .where(
            Document.case_id == case.id,
            ~select(DeletionTombstone.id).where(
                DeletionTombstone.scope_type == "document",
                DeletionTombstone.scope_id == Document.id,
            ).exists(),
        )
        .order_by(DocumentExtraction.created_at.desc(), DocumentExtraction.id.desc())
    ).all()
    for extraction, document in rows:
        if document.id in seen:
            continue
        seen.add(document.id)
        sources.extend(extract_party_identities(
            document.id, document.sha256, extraction.pages_json,
        ))
    names = {
        role: {" ".join(_name_words(getattr(source, role))) for source in sources}
        for role in ("petitioner", "respondent")
    }
    conflict = any(len(values) > 1 for values in names.values()) or bool(
        sources and names["petitioner"] == names["respondent"]
    )
    return CasePartyContext(
        your_role=(case.wizard_intake_json or {}).get("role"),
        petitioner=sources[0].petitioner if sources and not conflict else None,
        respondent=sources[0].respondent if sources and not conflict else None,
        conflict=conflict, sources=sources,
    )


def _name_spans(owner: str, name: str) -> list[tuple[int, int]]:
    words = _name_words(name)
    forms = [words, [words[-1], *words[:-1]]]
    if len(words) == 3 and len(words[1]) == 1:
        forms.extend(([words[0], words[-1]], [words[-1], words[0]]))
    spans = []
    for form in forms:
        spans.extend(
            match.span() for match in re.finditer(r"\b" + r"\s+".join(map(re.escape, form)) + r"\b", owner)
        )
    return spans


def match_asset_party(record: ExtractedAsset, context: CasePartyContext) -> AssetPartyMatch | None:
    if context.conflict or not context.petitioner or not context.respondent or not record.ownership:
        return None
    owner = " ".join(_words(record.ownership))
    petitioner = _name_spans(owner, context.petitioner)
    respondent = _name_spans(owner, context.respondent)
    if not petitioner and not respondent:
        return None
    if petitioner and respondent:
        if any(start < other_end and other_start < end
               for start, end in petitioner for other_start, other_end in respondent):
            return None
        return AssetPartyMatch(
            role="joint", name=f"{context.petitioner} / {context.respondent}", sources=context.sources[:1],
        )
    return AssetPartyMatch(
        role="petitioner" if petitioner else "respondent",
        name=context.petitioner if petitioner else context.respondent,
        sources=context.sources[:1],
    )


def map_party_assets(records: list[dict], context: CasePartyContext) -> list[dict]:
    mapped = []
    for values in records:
        record = DocumentAssetRow.model_validate(values)
        previous = record.party_match
        record.party_match = match_asset_party(record, context)
        if not record.user_edited and (
            previous is not None or (record.you_cents is None and record.other_cents is None)
        ):
            record.you_cents = record.other_cents = None
            if (
                record.party_match is not None and record.party_match.role != "joint"
                and context.your_role is not None and record.amount_cents is not None
                and not record.conflict
            ):
                amount = record.amount_cents * (-1 if record.kind == "liability" else 1)
                record.you_cents = amount if record.party_match.role == context.your_role else 0
                record.other_cents = 0 if record.party_match.role == context.your_role else amount
        mapped.append(record.model_dump(mode="json"))
    return mapped


def map_party_metadata(metadata: dict, context: CasePartyContext) -> dict:
    saved = metadata.get("asset_overview", {})
    records = saved.get("overview", {}).get("document_assets", [])
    mapped = map_party_assets(records, context)
    if records == mapped:
        return metadata
    result = deepcopy(metadata)
    result["asset_overview"]["overview"]["document_assets"] = mapped
    result["asset_overview"]["revision"] = saved.get("revision", 0) + 1
    return result
