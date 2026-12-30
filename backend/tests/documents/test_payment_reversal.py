"""QĐ7 offline: cancelling or lowering a payment never lifts debt above the type limit."""

from decimal import Decimal
from unittest.mock import MagicMock

import pytest

from app.common.pagination import CursorCodec
from app.core.exceptions import ApiError
from app.modules.document_core.service import DocumentService

LIMIT = Decimal(10_000_000)
RECEIPT = {"id": 3, "agencyId": 7, "totalAmount": Decimal(5_000_000)}


def payments(debt: int) -> DocumentService:
    service = DocumentService(
        MagicMock(),
        CursorCodec(b"h" * 32),
        1,
        "request",
        lambda _: None,
        kind="PAYMENT_RECEIPT",
    )
    service.repo = MagicMock()
    service.repo.agency.return_value = {"id": 7, "debt": Decimal(debt), "maxDebt": LIMIT}
    return service


def rejected(service: DocumentService, **options) -> ApiError:
    with pytest.raises(ApiError) as error:
        service.apply_cancel(RECEIPT, "Lập nhầm phiếu", **options)
    service.repo.mark_cancelled.assert_not_called()
    service.repo.change_debt.assert_not_called()
    return error.value


def test_cancel_up_to_the_limit_restores_the_debt():
    service = payments(5_000_000)
    service.apply_cancel(RECEIPT, "Lập nhầm phiếu")
    service.repo.agency.assert_called_once_with(7, lock=True)
    service.repo.mark_cancelled.assert_called_once_with(3, 1, "Lập nhầm phiếu")
    service.repo.change_debt.assert_called_once_with(7, Decimal(5_000_000))


def test_cancel_one_dong_over_the_limit_is_rejected_before_any_write():
    error = rejected(payments(5_000_001))
    assert (error.status, error.code) == (409, "DEBT_LIMIT_EXCEEDED")
    assert error.details == {
        "debt": "5000001",
        "maxDebt": "10000000",
        "totalAmount": "5000000",
    }


def test_correction_is_judged_on_its_net_effect():
    # 5,200,000 owed; lowering the 5,000,000 receipt to 200,000 lands exactly on the limit.
    service = payments(5_200_000)
    service.apply_cancel(RECEIPT, "Ghi dư tiền", replacing=True, replacement=Decimal(200_000))
    service.repo.change_debt.assert_called_once_with(7, Decimal(5_000_000))
    error = rejected(payments(5_200_000), replacing=True, replacement=Decimal(199_999))
    assert error.code == "DEBT_LIMIT_EXCEEDED" and error.details["totalAmount"] == "4800001"


@pytest.mark.parametrize("replacement", [5_000_000, 6_000_000])
def test_correction_that_does_not_raise_debt_passes_for_an_agency_already_over(replacement):
    # Balances from before 30/12/2026 may sit above the limit; they may still improve.
    service = payments(11_000_000)
    service.apply_cancel(RECEIPT, "Sai ngày", replacing=True, replacement=Decimal(replacement))
    service.repo.change_debt.assert_called_once_with(7, Decimal(5_000_000))


def test_cancel_for_an_agency_already_over_the_limit_is_rejected():
    assert rejected(payments(11_000_000)).code == "DEBT_LIMIT_EXCEEDED"
