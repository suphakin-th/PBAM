"""Document use-case commands: OCR submit, staging edit, commit."""
from __future__ import annotations

import asyncio
import hashlib
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import UUID, uuid4

from pbam.application.finance.commands import create_transaction
from pbam.config import get_settings
from pbam.domain.document.entities import OcrJob, StagingTransaction
from pbam.domain.document.repositories import IOcrJobRepository, IStagingTransactionRepository
from pbam.domain.finance.repositories import ITransactionRepository
from pbam.infrastructure.ocr.processor import OcrResult, process_pdf

logger = logging.getLogger(__name__)

# Thread pool for CPU-bound OCR work so it doesn't block the event loop
_ocr_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="ocr")


class DocumentError(Exception):
    pass


class DuplicateFileError(DocumentError):
    pass


class JobNotReadyError(DocumentError):
    pass


async def submit_ocr_job(
    *,
    user_id: UUID,
    filename: str,
    file_bytes: bytes,
    job_repo: IOcrJobRepository,
    staging_repo: IStagingTransactionRepository,
) -> OcrJob:
    """Save the PDF and create a job record. OCR runs in background via run_ocr_background()."""
    settings = get_settings()
    file_hash = hashlib.sha256(file_bytes).hexdigest()

    # File-level dedup
    existing = await job_repo.get_by_file_hash(file_hash, user_id)
    if existing is not None:
        if existing.status == "review":
            return existing
        elif existing.status == "committed":
            # Mark as processing — background task will re-run OCR
            existing.mark_processing()
            existing.update_progress(0, 1, "Re-processing...")
            return await job_repo.save(existing)
        else:
            raise DuplicateFileError(str(existing.id))

    # Persist file to storage
    storage_dir = settings.storage_path / str(user_id)
    storage_dir.mkdir(parents=True, exist_ok=True)
    storage_path = storage_dir / f"{uuid4().hex}_{filename}"
    storage_path.write_bytes(file_bytes)

    job = OcrJob(
        id=uuid4(),
        user_id=user_id,
        original_name=filename,
        storage_path=str(storage_path),
        file_hash=file_hash,
        file_size_bytes=len(file_bytes),
    )
    job.mark_processing()
    job.update_progress(0, 3, "Uploading...")
    return await job_repo.save(job)


async def _update_job_progress(job_id: UUID, user_id: UUID, current: int, total: int, message: str) -> None:
    """Update job progress using a separate short-lived session (thread-safe)."""
    from pbam.infrastructure.database.connection import get_db_session
    from pbam.infrastructure.database.repositories.document import OcrJobRepository

    async with get_db_session() as session:
        repo = OcrJobRepository(session)
        job = await repo.get_by_id(job_id, user_id)
        if job:
            job.update_progress(current, total, message)
            await repo.save(job)


async def run_ocr_background(*, job_id: UUID, user_id: UUID, file_bytes: bytes) -> None:
    """Run OCR in background with its own DB session and progress updates."""
    import functools
    from pbam.infrastructure.database.connection import get_db_session
    from pbam.infrastructure.database.repositories.document import OcrJobRepository, StagingTransactionRepository

    async with get_db_session() as session:
        job_repo = OcrJobRepository(session)
        staging_repo = StagingTransactionRepository(session)

        job = await job_repo.get_by_id(job_id, user_id)
        if job is None:
            logger.error("OCR background: job %s not found", job_id)
            return

        try:
            # Progress callback — uses a separate DB session per update (thread-safe)
            loop = asyncio.get_event_loop()

            def _on_progress(current: int, total: int, message: str) -> None:
                asyncio.run_coroutine_threadsafe(
                    _update_job_progress(job_id, user_id, current, total, message), loop
                ).result(timeout=10)

            # Run CPU-bound OCR in thread pool with page-level progress
            result: OcrResult = await loop.run_in_executor(
                _ocr_executor,
                functools.partial(process_pdf, file_bytes, on_progress=_on_progress),
            )

            # Re-fetch job after thread work (session may be stale)
            job = await job_repo.get_by_id(job_id, user_id)
            if job is None:
                logger.error("OCR background: job %s disappeared", job_id)
                return

            # Creating staging rows
            total_rows = len(result.rows)
            job.update_progress(0, total_rows or 1, f"Creating {total_rows} staging rows...")
            await job_repo.save(job)
            await session.commit()

            staging_rows = [
                StagingTransaction(
                    id=uuid4(),
                    ocr_job_id=job.id,
                    user_id=job.user_id,
                    sort_order=row.sort_order,
                    amount_thb=row.amount,
                    transaction_type=row.transaction_type,
                    payment_method=row.payment_method,
                    counterparty_ref=row.counterparty_ref,
                    counterparty_name=row.counterparty_name,
                    description=row.description,
                    transaction_date=row.transaction_date,
                    confidence={
                        **row.confidence,
                        **({"transaction_time": row.transaction_time} if row.transaction_time else {}),
                    },
                    raw_text=row.raw_text,
                )
                for row in result.rows
            ]
            await staging_repo.bulk_save(staging_rows)

            # Done
            job.mark_review({"detections": result.raw_output, "row_count": total_rows})
            await job_repo.save(job)
            await session.commit()
            logger.info("OCR job %s completed: %d rows", job_id, total_rows)

        except Exception as exc:
            await session.rollback()
            # Re-fetch job after rollback
            job = await job_repo.get_by_id(job_id, user_id)
            if job:
                job.mark_failed(str(exc))
                await job_repo.save(job)
                await session.commit()
            logger.exception("OCR background failed for job %s", job_id)


async def update_staging_row(
    *,
    staging_id: UUID,
    user_id: UUID,
    updates: dict,
    staging_repo: IStagingTransactionRepository,
) -> StagingTransaction:
    """User corrects a staging row field by field."""
    row = await staging_repo.get_by_id(staging_id, user_id)
    if row is None:
        raise DocumentError("Staging row not found")

    allowed = {
        "account_id", "category_id", "amount_thb", "original_amount",
        "original_currency", "exchange_rate", "transaction_type", "payment_method",
        "counterparty_ref", "counterparty_name",
        "description", "transaction_date", "tags",
    }
    for key, value in updates.items():
        if key in allowed:
            setattr(row, key, value)

    row.mark_edited()
    return await staging_repo.save(row)


async def discard_staging_row(
    *,
    staging_id: UUID,
    user_id: UUID,
    staging_repo: IStagingTransactionRepository,
) -> None:
    """Mark a staging row as discarded (won't be committed)."""
    row = await staging_repo.get_by_id(staging_id, user_id)
    if row is None:
        raise DocumentError("Staging row not found")
    row.discard()
    await staging_repo.save(row)


async def commit_staging(
    *,
    job_id: UUID,
    user_id: UUID,
    default_account_id: UUID,
    job_repo: IOcrJobRepository,
    staging_repo: IStagingTransactionRepository,
    transaction_repo: ITransactionRepository,
) -> int:
    """Atomically move all non-discarded staging rows → finance.transactions.

    Deduplication: skips any staging row that matches an existing transaction
    on (amount, date, description, type). This allows users to safely re-import
    the same PDF — only genuinely new transactions are created.

    Returns the count of committed transactions.
    """
    job = await job_repo.get_by_id(job_id, user_id)
    if job is None:
        raise DocumentError("OCR job not found")
    if job.status not in ("review", "committed"):
        raise JobNotReadyError(f"Job is not in review/committed state (current: {job.status})")

    rows = await staging_repo.list_by_job(job_id, user_id)
    committable = [r for r in rows if r.is_committable]
    total = len(committable)

    # Update progress: committing
    job.update_progress(0, total, f"Committing 0/{total} transactions...")
    await job_repo.save(job)

    committed = []
    skipped_duplicates = 0

    for idx, row in enumerate(committable):
        if row.amount_thb is None or row.transaction_type is None:
            continue  # skip incomplete rows

        try:
            tx_date = date.fromisoformat(row.transaction_date) if row.transaction_date else date.today()
        except ValueError:
            tx_date = date.today()

        description = row.description or "(imported)"

        # ── Deduplication check ───────────────────────────────────────────
        # Match on: same user + amount + date + description + transaction type
        existing = await transaction_repo.find_duplicate(
            user_id=user_id,
            amount_thb=row.amount_thb,
            transaction_date=tx_date,
            description=description,
            transaction_type=row.transaction_type,
        )
        if existing is not None:
            # Mark as confirmed (already exists) and skip creation
            row.confirm()
            await staging_repo.save(row)
            skipped_duplicates += 1
            continue

        tx = await create_transaction(
            user_id=user_id,
            account_id=row.account_id or default_account_id,
            amount=row.amount_thb,
            currency=row.original_currency or "THB",
            exchange_rate=row.exchange_rate,
            transaction_type=row.transaction_type,
            payment_method=row.payment_method or "unknown",
            counterparty_ref=row.counterparty_ref,
            counterparty_name=row.counterparty_name,
            description=description,
            transaction_date=tx_date,
            category_id=row.category_id,
            tags=row.tags,
            source_document_id=job_id,
            metadata={
                "ocr_staging_id": str(row.id),
                # Preserve the HH:MM time extracted from the PDF statement line
                **({"transaction_time": row.confidence["transaction_time"]}
                   if row.confidence.get("transaction_time") else {}),
            },
            repo=transaction_repo,
        )
        row.confirm()
        await staging_repo.save(row)
        committed.append(tx)

        # Update progress every 10 rows or on last row
        if (idx + 1) % 10 == 0 or idx == total - 1:
            job.update_progress(idx + 1, total, f"Committed {len(committed)}/{total} ({skipped_duplicates} duplicates skipped)")
            await job_repo.save(job)

    job.mark_committed()
    job.update_progress(total, total, f"Done! {len(committed)} imported, {skipped_duplicates} duplicates skipped")
    await job_repo.save(job)
    return len(committed)
