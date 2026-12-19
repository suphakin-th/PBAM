"""Immutable value objects for the Planner bounded context."""
from dataclasses import dataclass
from decimal import Decimal


# Thai progressive tax brackets (2024 onward)
THAI_TAX_BRACKETS: list[tuple[Decimal, Decimal]] = [
    (Decimal("150000"), Decimal("0")),
    (Decimal("300000"), Decimal("0.05")),
    (Decimal("500000"), Decimal("0.10")),
    (Decimal("750000"), Decimal("0.15")),
    (Decimal("1000000"), Decimal("0.20")),
    (Decimal("2000000"), Decimal("0.25")),
    (Decimal("5000000"), Decimal("0.30")),
    (Decimal("999999999999"), Decimal("0.35")),
]


@dataclass(frozen=True)
class Percentage:
    """A percentage value constrained to 0–100."""
    value: Decimal

    def __post_init__(self) -> None:
        if not (0 <= self.value <= 100):
            raise ValueError(f"Percentage must be 0–100, got {self.value}")

    @property
    def as_fraction(self) -> Decimal:
        return self.value / Decimal("100")

    def __float__(self) -> float:
        return float(self.value)


@dataclass(frozen=True)
class MonthlyAmount:
    """A non-negative monthly monetary amount in THB."""
    value: Decimal

    def __post_init__(self) -> None:
        if self.value < 0:
            raise ValueError(f"Monthly amount cannot be negative: {self.value}")

    @property
    def yearly(self) -> Decimal:
        return self.value * 12
