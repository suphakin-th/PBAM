"""Abstract repository protocols for the Finance bounded context."""
from datetime import date
from decimal import Decimal
from typing import Protocol
from uuid import UUID

from .entities import (
    Account,
    Transaction,
    TransactionCategory,
    TransactionComment,
    TransactionGroup,
)


class IAccountRepository(Protocol):
    async def get_by_id(self, account_id: UUID, user_id: UUID) -> Account | None: ...
    async def list_by_user(self, user_id: UUID) -> list[Account]: ...
    async def save(self, account: Account) -> Account: ...
    async def delete(self, account_id: UUID, user_id: UUID) -> None: ...


class ITransactionCategoryRepository(Protocol):
    async def get_by_id(self, category_id: UUID, user_id: UUID) -> TransactionCategory | None: ...
    async def list_tree_by_user(self, user_id: UUID) -> list[TransactionCategory]: ...
    async def save(self, category: TransactionCategory) -> TransactionCategory: ...
    async def delete(self, category_id: UUID, user_id: UUID) -> None: ...


class ITransactionRepository(Protocol):
    async def get_by_id(self, transaction_id: UUID, user_id: UUID) -> Transaction | None: ...
    async def list_by_user(
        self,
        user_id: UUID,
        *,
        date_from: date | None = None,
        date_to: date | None = None,
        account_id: UUID | None = None,
        category_id: UUID | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Transaction]: ...
    async def count_by_user(
        self,
        user_id: UUID,
        *,
        date_from: date | None = None,
        date_to: date | None = None,
        account_id: UUID | None = None,
        category_id: UUID | None = None,
    ) -> int: ...
    async def save(self, transaction: Transaction) -> Transaction: ...
    async def bulk_save(self, transactions: list[Transaction]) -> list[Transaction]: ...
    async def delete(self, transaction_id: UUID, user_id: UUID) -> None: ...
    async def find_duplicate(
        self,
        user_id: UUID,
        amount_thb: "Decimal",
        transaction_date: date,
        description: str,
        transaction_type: str,
    ) -> Transaction | None:
        """Check if a transaction with same amount, date, description, and type already exists."""
        ...

    async def aggregate_expenses(
        self,
        user_id: UUID,
        date_from: date,
        date_to: date,
    ) -> list[dict]:
        """Aggregate expenses by category directly in SQL.

        Returns list of dicts: {category_id, total_thb, count}.
        Much faster than fetching all rows — O(index scan) vs O(n) Python loop.
        """
        ...

    async def sum_expenses(
        self,
        user_id: UUID,
        date_from: date,
        date_to: date,
    ) -> "Decimal":
        """Total expense amount for the period. Single SQL aggregate."""
        ...

    async def aggregate_expenses_by_month(
        self,
        user_id: UUID,
        date_from: date,
        date_to: date,
    ) -> list[dict]:
        """Aggregate expenses by year-month + category.

        Returns list of dicts: {year_month, category_id, total_thb, count}.
        """
        ...


class ITransactionCommentRepository(Protocol):
    async def list_by_transaction(self, transaction_id: UUID, user_id: UUID) -> list[TransactionComment]: ...
    async def save(self, comment: TransactionComment) -> TransactionComment: ...
    async def delete(self, comment_id: UUID, user_id: UUID) -> None: ...


class ITransactionGroupRepository(Protocol):
    async def get_by_id(self, group_id: UUID, user_id: UUID) -> TransactionGroup | None: ...
    async def list_by_user(self, user_id: UUID) -> list[TransactionGroup]: ...
    async def save(self, group: TransactionGroup) -> TransactionGroup: ...
    async def add_member(self, group_id: UUID, transaction_id: UUID) -> None: ...
    async def remove_member(self, group_id: UUID, transaction_id: UUID) -> None: ...
    async def list_group_transactions(self, group_id: UUID, user_id: UUID) -> list[Transaction]: ...
    async def delete(self, group_id: UUID, user_id: UUID) -> None: ...
