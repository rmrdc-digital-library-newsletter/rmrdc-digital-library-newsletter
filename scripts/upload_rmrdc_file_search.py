#!/usr/bin/env python3
"""Create/reuse an RMRDC Gemini File Search Store and upload approved public PDFs."""

from __future__ import annotations

import argparse
import csv
import getpass
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any, Iterator


REQUIRED_COLUMNS = {"relative_path", "visibility", "sector", "doc_type", "year"}
BLOCKED_TERMS = re.compile(
    r"\b(?:locked|data[\s_-]*room|lab[\s_-]*assays?|(?:five|5)[\s_-]*year[\s_-]*financial|"
    r"financial[\s_-]*models?|equipment[\s_-]*quotes?|buyer[\s_-]*lois?|loi|"
    r"letters?[\s_-]*of[\s_-]*intent)\b",
    re.IGNORECASE,
)


def _secret(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if value:
        return value

    try:
        from google.colab import userdata

        value = str(userdata.get(name) or "").strip()
    except (ImportError, ModuleNotFoundError):
        value = ""
    except Exception as error:
        raise RuntimeError(f"Could not read the Colab secret {name}.") from error

    if value:
        return value
    if sys.stdin.isatty():
        return getpass.getpass(f"{name}: ").strip()
    return ""


def read_public_manifest(manifest_path: Path, pdf_root: Path) -> Iterator[dict[str, Any]]:
    root = pdf_root.resolve()
    with manifest_path.open("r", encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        columns = set(reader.fieldnames or [])
        missing = REQUIRED_COLUMNS - columns
        if missing:
            raise ValueError(f"Manifest is missing required columns: {', '.join(sorted(missing))}")

        for line_number, row in enumerate(reader, start=2):
            visibility = str(row.get("visibility") or "").strip().casefold()
            if visibility not in {"public", "demo"}:
                print(f"Skipping manifest row {line_number}: visibility is not public/demo.", file=sys.stderr)
                continue

            relative_path = Path(str(row.get("relative_path") or "").strip())
            if relative_path.is_absolute():
                raise ValueError(f"Manifest row {line_number} must use a relative_path.")
            path = (root / relative_path).resolve()
            if not path.is_relative_to(root):
                raise ValueError(f"Manifest row {line_number} resolves outside the PDF folder.")
            if path.suffix.casefold() != ".pdf":
                print(f"Skipping manifest row {line_number}: only PDF files can be indexed.", file=sys.stderr)
                continue
            if not path.is_file():
                raise FileNotFoundError(f"Manifest row {line_number} file does not exist: {path}")

            sector = str(row.get("sector") or "").strip()
            doc_type = str(row.get("doc_type") or "").strip()
            year_text = str(row.get("year") or "").strip()
            if BLOCKED_TERMS.search(" ".join((str(relative_path), sector, doc_type))):
                raise ValueError(
                    f"Manifest row {line_number} contains a restricted-looking path; review it manually."
                )
            if not sector or not doc_type or not year_text.isdigit():
                raise ValueError(
                    f"Manifest row {line_number} needs sector, doc_type, and a numeric year."
                )
            year = int(year_text)
            if not 1800 <= year <= 2100:
                raise ValueError(f"Manifest row {line_number} has an invalid year.")

            yield {
                "path": path,
                "sector": sector[:120],
                "doc_type": doc_type[:120],
                "year": year,
            }


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_state(state_path: Path) -> dict[str, str]:
    if not state_path.exists():
        return {}
    try:
        state = json.loads(state_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"Could not read upload state file {state_path}.") from error
    if not isinstance(state, dict) or not all(
        isinstance(key, str) and isinstance(value, str) for key, value in state.items()
    ):
        raise ValueError(f"Upload state file {state_path} has an invalid format.")
    return state


def save_state(state_path: Path, state: dict[str, str]) -> None:
    state_path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = state_path.with_suffix(state_path.suffix + ".tmp")
    temporary_path.write_text(json.dumps(state, indent=2), encoding="utf-8")
    temporary_path.replace(state_path)


def create_client(api_key: str) -> Any:
    try:
        from google import genai
    except ImportError as error:
        raise RuntimeError("Install the official SDK first: pip install -U google-genai") from error
    return genai.Client(api_key=api_key)


def create_store(client: Any, display_name: str) -> str:
    store = client.file_search_stores.create(config={"display_name": display_name})
    store_name = getattr(store, "name", "")
    if not isinstance(store_name, str) or not re.fullmatch(r"fileSearchStores/[A-Za-z0-9_-]+", store_name):
        raise RuntimeError("Gemini created a store but returned an invalid store name.")
    return store_name


def upload_pdf(client: Any, store_name: str, record: dict[str, Any]) -> str:
    path: Path = record["path"]
    operation = client.file_search_stores.upload_to_file_search_store(
        file=str(path),
        file_search_store_name=store_name,
        config={
            "display_name": path.name,
            "custom_metadata": [
                {"key": "sector", "string_value": record["sector"]},
                {"key": "doc_type", "string_value": record["doc_type"]},
                {"key": "year", "numeric_value": record["year"]},
                {"key": "visibility", "string_value": "public"},
                {"key": "outputType", "string_value": record["doc_type"]},
            ],
        },
    )
    while not operation.done:
        time.sleep(5)
        operation = client.operations.get(operation)

    error = getattr(operation, "error", None)
    if error:
        raise RuntimeError(f"Gemini failed to index {path.name}: {error}")
    response = getattr(operation, "response", None)
    document_name = getattr(response, "document_name", "") or getattr(response, "documentName", "")
    if not document_name:
        raise RuntimeError(f"Gemini completed indexing {path.name} without returning a document name.")
    return str(document_name)


def run(args: argparse.Namespace) -> int:
    api_key = _secret("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("Set GEMINI_API_KEY in Colab Secrets or the local environment.")

    pdf_root = Path(args.pdf_dir).expanduser()
    manifest_path = Path(args.manifest).expanduser()
    if not pdf_root.is_dir():
        raise NotADirectoryError(f"PDF folder does not exist: {pdf_root}")
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Manifest CSV does not exist: {manifest_path}")

    client = create_client(api_key)
    store_name = args.store_id or _secret("RMRDC_STORE_ID")
    if store_name:
        if not re.fullmatch(r"fileSearchStores/[A-Za-z0-9_-]+", store_name):
            raise ValueError("RMRDC_STORE_ID must use the full fileSearchStores/<id> format.")
    else:
        store_name = create_store(client, args.display_name)
    print(f"Store ID: {store_name}")
    print("Save this exact value as GEMINI_FILE_SEARCH_STORE_NAME in Supabase and Netlify.")

    state_path = Path(args.state_file).expanduser() if args.state_file else pdf_root / ".rmrdc_file_search_uploads.json"
    state = load_state(state_path)
    indexed = 0
    skipped = 0
    for record in read_public_manifest(manifest_path, pdf_root):
        digest = file_sha256(record["path"])
        state_key = f"{store_name}:{digest}"
        if state_key in state:
            skipped += 1
            continue
        document_name = upload_pdf(client, store_name, record)
        state[state_key] = document_name
        save_state(state_path, state)
        indexed += 1
        print(f"Indexed {record['path'].name}: {document_name}")

    print(f"Finished. Indexed {indexed} PDF(s); skipped {skipped} already-indexed PDF(s).")
    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pdf-dir", required=True, help="Root folder containing approved public PDFs.")
    parser.add_argument("--manifest", required=True, help="CSV with relative_path, visibility, sector, doc_type, year.")
    parser.add_argument("--store-id", help="Reuse a store name such as fileSearchStores/example-id.")
    parser.add_argument("--display-name", default="RMRDC-CAS-Knowledge-Base")
    parser.add_argument("--state-file", help="Persistent JSON state file; defaults inside --pdf-dir.")
    return parser.parse_args(argv)


if __name__ == "__main__":
    try:
        raise SystemExit(run(parse_args()))
    except Exception as error:
        print(f"Upload failed: {error}", file=sys.stderr)
        raise SystemExit(1) from error
