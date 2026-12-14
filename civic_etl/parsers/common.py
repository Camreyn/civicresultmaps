from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from ..models import EtlConfig, SourceConfig


def int_text(value: Any) -> int:
    if value is None or value == "":
        return 0
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value)
    cleaned = re.sub(r"[^\d.-]", "", str(value))
    if cleaned in {"", "-", "."}:
        return 0
    return int(float(cleaned))


def pct(numerator: int, denominator: int) -> float:
    return round((numerator / denominator) * 100, 4) if denominator else 0


def _source_map(config: EtlConfig) -> dict[str, SourceConfig]:
    return {source.id: source for source in config.sources}


def _artifact_path(source: SourceConfig) -> Path:
    path = Path(source.local_file)
    if not path.exists():
        raise FileNotFoundError(
            f"missing local artifact for {source.id}: {source.local_file}. "
            "Place the official source file at this path before running native import."
        )
    return path


def _candidate_column(header: list[Any], rule: dict[str, Any]) -> int:
    needle = " ".join(str(rule["candidateContains"]).lower().split())
    for index, value in enumerate(header):
        haystack = " ".join(str(value).lower().split())
        if value is not None and needle in haystack:
            return index
    raise ValueError(f"could not find candidate column containing {rule['candidateContains']!r}")


def _column_index(header: list[Any]) -> dict[str, int]:
    return {str(name).strip(): index for index, name in enumerate(header) if str(name).strip()}


def _row_value(row: list[Any], columns: dict[str, int], name: str) -> Any:
    index = columns[name]
    return row[index] if len(row) > index else ""


def _county_name(raw: Any) -> str:
    value = str(raw or "").strip()
    if not value or value.lower() in {"multiple counties", "total", "percentage"}:
        return ""
    if re.fullmatch(r"district\s+of\s+columbia(?:\s+county)?", value, re.IGNORECASE):
        return "District of Columbia"
    titled = value.title() if value.isupper() else value
    return titled if re.search(r"\bcounty\b$", titled, re.IGNORECASE) else f"{titled} County"


def _candidate_bucket(candidate: str, dem_needles: list[str], rep_needles: list[str]) -> str:
    normalized = " ".join(candidate.lower().split())
    if any(needle.lower() in normalized for needle in dem_needles):
        return "dem"
    if any(needle.lower() in normalized for needle in rep_needles):
        return "rep"
    return "other"


def _party_bucket(party: Any, candidate: Any = "") -> str | None:
    normalized_party = str(party or "").strip().lower()
    if normalized_party in {"dem", "democrat", "democratic"}:
        return "dem"
    if normalized_party in {"rep", "republican"}:
        return "rep"
    normalized_candidate = " ".join(str(candidate or "").lower().split())
    if normalized_candidate in {"over votes", "under votes", "blank ballots"}:
        return None
    return "other"
