from __future__ import annotations

import csv
from typing import Any

from ..models import EtlConfig, SourceConfig
from .common import int_text, pct, _artifact_path, _county_name


def _truthy(value: Any) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "y"}


def _normalized_turnout_rows(config: EtlConfig, sources: dict[str, SourceConfig]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    section = config.raw["turnout"]
    source = sources[section["sourceId"]]
    required = {
        "state",
        "election_year",
        "jurisdiction_name",
        "level",
        "ballots_cast",
        "registered_voters",
        "denominator_note",
        "warning_required",
        "source_url",
    }

    output: list[dict[str, Any]] = []
    with _artifact_path(source).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        fieldnames = set(reader.fieldnames or [])
        missing = sorted(required.difference(fieldnames))
        if missing:
            raise ValueError(f"normalized turnout CSV missing columns: {', '.join(missing)}")

        for index, row in enumerate(reader, start=2):
            state = str(row.get("state") or "").strip().upper()
            if state != config.code:
                raise ValueError(f"normalized turnout row {index} has wrong state: {row.get('state')!r}")
            year = int_text(row.get("election_year"))
            if year != config.election_year:
                raise ValueError(f"normalized turnout row {index} has wrong election year: {row.get('election_year')!r}")

            jurisdiction = str(row.get("jurisdiction_name") or "").strip()
            if not jurisdiction:
                raise ValueError(f"normalized turnout row {index} is missing jurisdiction_name")
            county = _county_name(row.get("county") or jurisdiction)
            local_unit = str(row.get("local_unit") or jurisdiction).strip()
            registered_raw = str(row.get("registered_voters") or "").strip()
            ballots_raw = str(row.get("ballots_cast") or "").strip()
            registered = int_text(registered_raw)
            ballots = int_text(ballots_raw)
            turnout_raw = str(row.get("turnout_pct") or "").strip()
            has_ballots_cast = bool(ballots_raw) and ballots >= 0
            has_positive_denominator = bool(registered_raw) and registered > 0
            ballots_for_output = ballots if has_ballots_cast else 0
            registered_for_output = registered if has_positive_denominator else None

            output.append(
                {
                    "county": county,
                    "localUnit": local_unit,
                    "level": str(row.get("level") or section.get("sourceLevel", "jurisdiction")).strip(),
                    "ballotsCast": ballots_for_output,
                    "registeredVoters": registered_for_output,
                    "turnoutPct": float(turnout_raw) if turnout_raw and has_ballots_cast and has_positive_denominator else pct(ballots_for_output, registered) if has_ballots_cast and has_positive_denominator else None,
                    "denominatorType": row.get("denominator_type") or section.get("denominatorType", "registeredVoters"),
                    "registrationDenominatorTiming": row.get("denominator_note")
                    or row.get("denominator_timing")
                    or section.get("registrationDenominatorTiming", "notRecorded"),
                    "warningRequired": bool(section.get("warningRequired", False))
                    or _truthy(row.get("warning_required"))
                    or not has_ballots_cast
                    or not has_positive_denominator,
                    "sourceId": source.id,
                }
            )

    expected = section.get("expected", {})
    metrics = {
        "nativeTurnoutRows": len(output),
        "nativeRegisteredVoters": sum(int(row["registeredVoters"] or 0) for row in output),
        "nativeBallotsCast": sum(row["ballotsCast"] for row in output),
        "nativeTurnoutParser": section.get("format", "normalizedTurnoutCsv"),
        "nativeTurnoutWarningRows": sum(1 for row in output if row["warningRequired"]),
    }
    checks = {
        "nativeTurnoutRows": expected.get("rowCount"),
        "nativeRegisteredVoters": expected.get("registeredVoters"),
        "nativeBallotsCast": expected.get("ballotsCast"),
    }
    mismatches = {
        key: {"actual": metrics[key], "expected": expected_value}
        for key, expected_value in checks.items()
        if expected_value is not None and metrics[key] != expected_value
    }
    if mismatches:
        raise ValueError(f"normalized turnout validation failed: {mismatches}")

    return output, metrics
