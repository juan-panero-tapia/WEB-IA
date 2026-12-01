from __future__ import annotations

import argparse
import asyncio
import importlib.util
import os
import sys
import tempfile
import zipfile
from contextlib import ExitStack
from pathlib import Path
from types import ModuleType

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import AsyncSessionLocal
from app.modules.integrations import service


def _find_extractor_path() -> Path:
    """Locate extract_garmin_fit_zip_streams.py searching upward from this file."""
    candidate_name = 'extract_garmin_fit_zip_streams.py'
    # Walk up looking for a sibling 'scripts/' directory containing the extractor
    current = Path(__file__).resolve().parent
    for _ in range(6):
        candidate = current / 'scripts' / candidate_name
        if candidate.exists():
            return candidate
        # Also check /workspace/scripts (inside container)
        ws = Path('/workspace/scripts') / candidate_name
        if ws.exists():
            return ws
        current = current.parent
    # Last resort: /workspace/scripts
    return Path('/workspace/scripts') / candidate_name


EXTRACTOR_PATH = _find_extractor_path()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Import Garmin file history into activity_records/activity_streams')
    parser.add_argument('--user-id', type=int, required=True)
    parser.add_argument('--manifest', default=None)
    parser.add_argument('--source-dir', help='Folder to scan recursively for TrainingPeaks ZIP files')
    parser.add_argument('--extract-out', help='Folder where extracted csv.gz files and manifest will be written')
    parser.add_argument('--keep-extracted', action='store_true', help='Keep auto-generated extracted files after import')
    parser.add_argument('--years', type=int, default=4)
    parser.add_argument('--limit', type=int, default=None)
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    if args.extract_out and not args.source_dir:
        parser.error('--extract-out requires --source-dir')
    if args.keep_extracted and not args.source_dir:
        parser.error('--keep-extracted requires --source-dir')
    return args


def load_extractor_module() -> ModuleType:
    if not EXTRACTOR_PATH.exists():
        raise FileNotFoundError(f'Garmin extractor not found: {EXTRACTOR_PATH}')

    spec = importlib.util.spec_from_file_location('extract_garmin_fit_zip_streams', EXTRACTOR_PATH)
    if spec is None or spec.loader is None:
        raise RuntimeError(f'Unable to load Garmin extractor module: {EXTRACTOR_PATH}')

    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def iter_source_zip_entries(source_dir: Path) -> list[tuple[Path, str]]:
    zip_paths = sorted(path for path in source_dir.rglob('*.zip') if path.is_file())

    entries: list[tuple[Path, str]] = []
    for zip_path in zip_paths:
        with zipfile.ZipFile(zip_path) as archive:
            for entry_name in sorted(archive.namelist()):
                if entry_name.lower().endswith('.fit.gz'):
                    entries.append((zip_path, entry_name))
    return entries


def iter_source_fit_gz_files(source_dir: Path) -> list[Path]:
    return sorted(
        path for path in source_dir.rglob('*.fit.gz')
        if path.is_file()
    )


def build_manifest_from_source_dir(args: argparse.Namespace, stack: ExitStack) -> Path:
    source_dir = Path(args.source_dir).resolve()
    if not source_dir.exists():
        raise FileNotFoundError(f'Source directory not found: {source_dir}')
    if not source_dir.is_dir():
        raise NotADirectoryError(f'Source path is not a directory: {source_dir}')

    zip_entries = iter_source_zip_entries(source_dir)
    fit_gz_files = iter_source_fit_gz_files(source_dir)

    if not zip_entries and not fit_gz_files:
        raise FileNotFoundError(
            f'No TrainingPeaks ZIP files or standalone .fit.gz files found in: {source_dir}'
        )

    if args.extract_out:
        extract_root = Path(args.extract_out).resolve()
    elif args.keep_extracted:
        extract_root = Path(tempfile.mkdtemp(prefix='garmin_fit_import_')).resolve()
    else:
        extract_root = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix='garmin_fit_import_'))).resolve()

    streams_root = extract_root / 'streams'
    streams_root.mkdir(parents=True, exist_ok=True)

    manifest_path = Path(args.manifest).resolve() if args.manifest else extract_root / 'garmin_zip_streams_manifest.csv'
    extractor = load_extractor_module()
    manifest_rows: list[dict[str, object]] = []
    errors: list[str] = []

    work_items: list[tuple[str, Path, str | None]] = []
    work_items.extend(('zip', zip_path, entry_name) for zip_path, entry_name in zip_entries)
    work_items.extend(('fit_gz', fit_gz_path, None) for fit_gz_path in fit_gz_files)
    work_items.sort(key=lambda item: ((item[2] or item[1].name).lower(), str(item[1]).lower()))

    if args.limit is not None:
        work_items = work_items[: args.limit]

    for item_type, item_path, entry_name in work_items:
        try:
            if item_type == 'zip':
                result = extractor.process_zip_entry(item_path, entry_name or '', streams_root)
            else:
                result = extractor.process_fit_gz_file(item_path, streams_root)
        except Exception as exc:
            item_label = f'{item_path}:{entry_name}' if entry_name else str(item_path)
            errors.append(f'{item_label}: {exc}')
            continue
        if result is not None:
            manifest_rows.append(result)

    extractor.write_manifest(manifest_path, manifest_rows)

    if not manifest_rows:
        raise RuntimeError(f'ZIP files were found in {source_dir}, but no importable .FIT.gz activities were extracted')

    if errors:
        print('Extraction warnings:', file=sys.stderr)
        for error in errors:
            print(f'- {error}', file=sys.stderr)

    print(f'Generated manifest: {manifest_path}')
    print(f'Extracted streams: {streams_root}')
    return manifest_path


def resolve_manifest_path(args: argparse.Namespace, stack: ExitStack) -> Path:
    if args.source_dir:
        return build_manifest_from_source_dir(args, stack)
    if args.manifest:
        return Path(args.manifest).resolve()
    return Path(service.default_garmin_file_manifest_path()).resolve()


async def main() -> None:
    args = parse_args()
    with ExitStack() as stack:
        manifest_path = resolve_manifest_path(args, stack)
        async with AsyncSessionLocal() as db:
            result = await service.import_garmin_file_history(
                db,
                args.user_id,
                manifest_path,
                max_years=args.years,
                dry_run=args.dry_run,
                limit=args.limit,
            )
    for key, value in result.items():
        print(f'{key}: {value}')


if __name__ == "__main__":
    asyncio.run(main())
