"""Reports on real PostgreSQL: Σ over POSTED documents only (handoff 3.4).

Every scenario mixes posted, cancelled and draft documents and a document dated on the
last day of the previous month, so exclusion and month boundaries are always exercised.
"""

from decimal import Decimal

import pytest
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from app.common.pagination import CursorCodec
from app.core.exceptions import ApiError
from app.modules.reports.service import ReportService
from tests.integration.reports.conftest import issue, payment, receipt

pytestmark = pytest.mark.integration


@pytest.fixture
def reports(engine):
    with Session(engine) as session:
        yield ReportService(session, CursorCodec(b"r" * 32))


def by_id(response, field):
    return {getattr(row, field): row for row in response.items}


@pytest.fixture
def distinct_agency_types(engine, world):
    with engine.begin() as connection:
        connection.execute(
            text('UPDATE dms.agency SET "typeId"=2 WHERE id=:id'),
            {"id": world.second_agency},
        )


def test_sales_product_lines_distinct_issues_ward_scope_and_global_denominator(
    reports, ledger, world, dates, stocked, distinct_agency_types
):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 1), (world.rice, "1.5")))
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.rice, "0.5")))
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 2)))
    ledger.post("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 1), (world.rice, 2)))
    cancelled = ledger.post("STOCK_ISSUE", issue(world.agency, (world.rice, 3)))
    ledger.cancel("STOCK_ISSUE", cancelled)
    ledger.draft("STOCK_ISSUE", issue(world.agency, (world.rice, 4)))
    ledger.post(
        "STOCK_ISSUE", issue(world.agency, (world.rice, 1), business_date=dates["previousLast"])
    )
    filters = {
        "agencyIds": [str(world.agency), str(world.second_agency)],
        "typeIds": [1, 2],
        "wardIds": [1, 2],
        "productIds": [str(world.rice)],
    }
    selected = reports.read("sales", dates["start"], dates["end"], filters=filters, limit=1)
    assert selected.pagination.hasMore and len(selected.items) == 1
    assert selected.totals.model_dump(mode="json") == {
        "numberOfIssues": 3,
        "salesAmount": "81600",
        "companySalesAmount": "489600",
    }
    mine = selected.items[0]
    assert mine.agencyId == str(world.agency)
    assert (mine.numberOfIssues, mine.salesAmount, mine.salesRate) == (2, 40800, Decimal("8.3333"))
    narrowed_filters = filters | {
        "wardId": 1,
        "typeId": 1,
        "productIds": [str(world.rice), str(world.noodles)],
        "productId": str(world.rice),
    }
    narrowed = reports.read("sales", dates["start"], dates["end"], filters=narrowed_filters)
    assert [(row.agencyId, row.numberOfIssues, row.salesAmount) for row in narrowed.items] == [
        (str(world.agency), 2, 40800)
    ]
    assert narrowed.totals.companySalesAmount == 489600
    all_lines = reports.read(
        "sales",
        dates["start"],
        dates["end"],
        filters=filters | {"wardId": 1, "productIds": [str(world.rice), str(world.noodles)]},
    )
    assert all_lines.totals.numberOfIssues == 3  # Four matched lines in only three issues.
    assert all_lines.totals.salesAmount == 346800
    for restriction in (
        {"wardId": 3},
        {"wardId": 1, "wardIds": [2]},
        {"productId": str(world.noodles)},
        {"productIds": [str(world.unpriced)]},
        {"typeId": 2, "wardId": 1},
    ):
        empty = reports.read("sales", dates["start"], dates["end"], filters=filters | restriction)
        assert empty.items == [] and empty.totals.salesAmount == empty.totals.numberOfIssues == 0
        assert empty.totals.companySalesAmount == 489600
    export = reports.read("sales", dates["start"], dates["end"], filters=filters, export=True)
    assert len(export["rows"]) == 2
    assert export["totals"] == selected.totals.model_dump(mode="json")
    assert export["filters"]["productIds"] == [str(world.rice)]


def test_product_sales_type_and_ward_scope_denominator_ignores_only_product(
    reports, ledger, world, dates, stocked, distinct_agency_types
):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 2), (world.rice, "1.5")))
    ledger.post("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 1), (world.rice, 2)))
    filters = {
        "agencyIds": [str(world.agency), str(world.second_agency)],
        "typeIds": [1, 2],
        "wardIds": [1, 2],
        "productIds": [str(world.rice)],
    }
    selected = reports.read("product-sales", dates["start"], dates["end"], filters=filters)
    assert selected.items[0].soldQuantity == Decimal("3.5")
    assert selected.totals.salesAmount == 71400
    assert selected.totals.allProductsSalesAmount == 377400
    for scope in ({"typeId": 1}, {"wardId": 1}, {"typeIds": [1]}, {"wardIds": [1]}):
        scoped = filters | scope
        result = reports.read("product-sales", dates["start"], dates["end"], filters=scoped)
        assert result.items[0].soldQuantity == Decimal("1.5")
        assert result.items[0].numberOfIssues == 1
        assert result.totals.salesAmount == 30600
        assert result.totals.allProductsSalesAmount == 234600
        export = reports.read(
            "product-sales", dates["start"], dates["end"], filters=scoped, export=True
        )
        assert export["totals"] == result.totals.model_dump(mode="json")
    missing_product = reports.read(
        "product-sales",
        dates["start"],
        dates["end"],
        filters=filters | {"wardId": 1, "productId": str(world.noodles)},
    )
    assert missing_product.items == [] and missing_product.totals.salesAmount == 0
    assert missing_product.totals.allProductsSalesAmount == 234600
    for scope in (
        {"typeId": 1, "typeIds": [2]},
        {"wardId": 1, "wardIds": [2]},
        {"typeIds": [2], "wardIds": [1]},
    ):
        empty = reports.read("product-sales", dates["start"], dates["end"], filters=filters | scope)
        assert empty.items == [] and empty.totals.allProductsSalesAmount == 0


def test_collections_type_and_ward_restrict_actual_receipts_and_export_scope(
    reports, ledger, world, dates, stocked, distinct_agency_types
):
    for agency in (world.agency, world.second_agency):
        ledger.post("STOCK_ISSUE", issue(agency, (world.noodles, 2)))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 10000, "CASH"))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 20000, "BANK_TRANSFER"))
    ledger.online(world.agency, 30000)
    ledger.post("PAYMENT_RECEIPT", payment(world.second_agency, 40000, "CASH"))
    ledger.online(world.second_agency, 50000)
    filters = {
        "agencyIds": [str(world.agency), str(world.second_agency)],
        "typeIds": [1, 2],
        "wardIds": [1, 2],
        "receiptTypes": ["CASH", "ONLINE", "BANK_TRANSFER"],
    }
    all_receipts = reports.read("collections", dates["start"], dates["end"], filters=filters)
    assert all_receipts.totals.totalAmount == 150000 and all_receipts.totals.receiptCount == 5
    for scope in ({"typeId": 1}, {"wardId": 1}, {"typeIds": [1]}, {"wardIds": [1]}):
        scoped = filters | scope
        result = reports.read("collections", dates["start"], dates["end"], filters=scoped)
        assert result.totals.model_dump(mode="json") == {
            "receiptCount": 3,
            "cashAmount": "10000",
            "bankTransferAmount": "20000",
            "onlineAmount": "30000",
            "totalAmount": "60000",
        }
        assert result.items[0].receiptCount == 3 and result.items[0].totalAmount == 60000
        export = reports.read(
            "collections", dates["start"], dates["end"], filters=scoped, export=True
        )
        assert export["totals"] == result.totals.model_dump(mode="json")
    online = reports.read(
        "collections",
        dates["start"],
        dates["end"],
        filters=filters | {"typeId": 2, "wardId": 2, "receiptType": "ONLINE"},
    )
    assert online.totals.receiptCount == 1 and online.totals.totalAmount == 50000
    for scope in (
        {"typeId": 1, "typeIds": [2]},
        {"wardId": 1, "wardIds": [2]},
        {"typeIds": [2], "wardIds": [1]},
    ):
        empty = reports.read("collections", dates["start"], dates["end"], filters=filters | scope)
        assert empty.items == [] and empty.totals.receiptCount == empty.totals.totalAmount == 0


def test_plural_sales_and_debt_intersections_keep_company_scope(
    reports, ledger, world, dates, stocked
):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 2)))
    ledger.post("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 1)))
    agencies = [str(world.second_agency), str(world.agency), str(world.agency)]
    selected = reports.read(
        "sales",
        dates["start"],
        dates["end"],
        filters={"agencyIds": agencies, "typeIds": [1, 2]},
        limit=1,
    )
    assert selected.totals.salesAmount == selected.totals.companySalesAmount == 306000
    assert len(selected.items) == 1 and selected.pagination.hasMore
    narrowed = reports.read(
        "sales",
        dates["start"],
        dates["end"],
        filters={"agencyIds": agencies, "agencyId": str(world.second_agency), "typeIds": [1]},
    )
    assert [row.agencyId for row in narrowed.items] == [str(world.second_agency)]
    assert narrowed.totals.salesAmount == 102000
    assert narrowed.totals.companySalesAmount == 306000
    assert narrowed.items[0].salesRate == Decimal("33.3333")
    for kind, filters in (
        ("sales", {"agencyId": str(world.agency), "agencyIds": [str(world.second_agency)]}),
        ("sales", {"agencyIds": agencies, "typeIds": [2]}),
        ("debt", {"agencyIds": agencies, "typeIds": [1, 2], "wardIds": [2, 3]}),
    ):
        result = reports.read(kind, dates["start"], dates["end"], filters=filters)
        expected = [str(world.second_agency)] if kind == "debt" else []
        assert [row.agencyId for row in result.items] == expected
    contradictory = reports.read(
        "debt",
        dates["start"],
        dates["end"],
        filters={"agencyIds": agencies, "wardId": 1, "wardIds": [2]},
    )
    assert contradictory.items == [] and contradictory.totals.closingDebt == 0


def test_plural_product_scope_preserves_fractional_quantity_and_all_products_amount(
    reports, ledger, world, dates, stocked
):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 2), (world.rice, "1.5")))
    ledger.post("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 1)))
    agencies = [str(world.agency), str(world.second_agency)]
    filters = {"agencyIds": agencies, "productIds": [str(world.rice)]}
    result = reports.read("product-sales", dates["start"], dates["end"], filters=filters)
    assert [row.productId for row in result.items] == [str(world.rice)]
    assert result.items[0].soldQuantity == Decimal("1.5")
    assert result.totals.salesAmount == 30600
    assert result.totals.allProductsSalesAmount == 336600
    narrowed = reports.read(
        "product-sales",
        dates["start"],
        dates["end"],
        filters=filters | {"agencyId": str(world.agency)},
    )
    assert narrowed.totals.allProductsSalesAmount == 234600
    exported = reports.read(
        "product-sales",
        dates["start"],
        dates["end"],
        filters=filters,
        export=True,
    )
    assert exported["totals"] == result.totals.model_dump(mode="json")
    inventory = reports.read(
        "inventory",
        dates["start"],
        dates["end"],
        filters={"productIds": [str(world.rice), str(world.noodles), str(world.rice)]},
    )
    assert {row.productId for row in inventory.items} == {str(world.rice), str(world.noodles)}
    assert by_id(inventory, "productId")[str(world.rice)].issueQuantity == Decimal("1.5")
    contradiction = reports.read(
        "inventory",
        dates["start"],
        dates["end"],
        filters={"productId": str(world.noodles), "productIds": [str(world.rice)]},
    )
    assert contradiction.items == []


def test_plural_collections_receipt_types_and_agencies_compute_exact_amounts(
    reports, ledger, world, dates, stocked
):
    for agency in (world.agency, world.second_agency):
        ledger.post("STOCK_ISSUE", issue(agency, (world.noodles, 2)))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 10000, "CASH"))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 20000, "BANK_TRANSFER"))
    ledger.online(world.agency, 30000)
    ledger.post("PAYMENT_RECEIPT", payment(world.second_agency, 40000, "CASH"))
    ledger.post("PAYMENT_RECEIPT", payment(world.second_agency, 50000, "BANK_TRANSFER"))
    filters = {
        "agencyIds": [str(world.agency), str(world.second_agency)],
        "receiptTypes": ["BANK_TRANSFER", "CASH", "CASH"],
    }
    result = reports.read("collections", dates["start"], dates["end"], filters=filters)
    assert result.totals.model_dump(mode="json") == {
        "receiptCount": 4,
        "cashAmount": "50000",
        "bankTransferAmount": "70000",
        "onlineAmount": "0",
        "totalAmount": "120000",
    }
    export = reports.read("collections", dates["start"], dates["end"], filters=filters, export=True)
    assert export["totals"] == result.totals.model_dump(mode="json")
    scalar = reports.read(
        "collections",
        dates["start"],
        dates["end"],
        filters=filters | {"receiptType": "CASH", "agencyId": str(world.agency)},
    )
    assert scalar.totals.totalAmount == 10000 and scalar.totals.receiptCount == 1
    contradiction = reports.read(
        "collections",
        dates["start"],
        dates["end"],
        filters=filters | {"receiptType": "ONLINE"},
    )
    assert contradiction.items == [] and contradiction.totals.totalAmount == 0


def test_plural_cursor_reorders_equivalently_and_rejects_changed_selection(
    reports, ledger, world, dates, stocked
):
    for agency in (world.agency, world.second_agency):
        ledger.post("STOCK_ISSUE", issue(agency, (world.noodles, 1)))
    agencies = [str(world.second_agency), str(world.agency), str(world.agency)]
    first = reports.read(
        "sales",
        dates["start"],
        dates["end"],
        filters={"agencyIds": agencies},
        limit=1,
    )
    second = reports.read(
        "sales",
        dates["start"],
        dates["end"],
        filters={"agencyIds": list(reversed(agencies))},
        limit=1,
        cursor=first.pagination.nextCursor,
    )
    assert len(second.items) == 1 and second.items[0].agencyId != first.items[0].agencyId
    with pytest.raises(ApiError) as error:
        reports.read(
            "sales",
            dates["start"],
            dates["end"],
            filters={"agencyIds": [str(world.agency)]},
            cursor=first.pagination.nextCursor,
        )
    assert error.value.code == "INVALID_CURSOR"


@pytest.mark.parametrize("kind", ["sales", "product-sales", "collections"])
def test_plural_query_count_and_read_only_plan_are_independent_of_selection_size(
    kind, reports, ledger, world, dates, stocked
):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 1)))
    statements = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        statements.append((statement, parameters))

    event.listen(reports.session.bind, "before_cursor_execute", capture)
    try:
        for count in (1, 50):
            before = len(statements)
            reports.read(
                kind,
                dates["start"],
                dates["end"],
                filters={
                    "agencyIds": [str(world.agency + i) for i in range(count)],
                    "typeIds": list(range(1, count + 1)),
                    "wardIds": list(range(1, count + 1)),
                    **(
                        {"productIds": [str(world.noodles + i) for i in range(count)]}
                        if kind != "collections"
                        else {}
                    ),
                },
            )
            assert len(statements) - before == 1
    finally:
        event.remove(reports.session.bind, "before_cursor_execute", capture)
    statement, parameters = statements[-1]
    assert len(parameters["agencyIds"]) == 50
    assert len(parameters["typeIds"]) == len(parameters["wardIds"]) == 50
    if kind != "collections":
        assert len(parameters["productIds"]) == 50
    # EXPLAIN without ANALYZE only plans this read, against the disposable test DB.
    plan = (
        reports.session.connection()
        .exec_driver_sql("EXPLAIN (FORMAT JSON) " + statement, parameters)
        .scalar_one()
    )
    assert "Plan" in plan[0]


# ------------------------------------------------------------------ sales ----


def test_sales_counts_posted_issues_only_with_exact_shares(reports, ledger, world, dates, stocked):
    first = ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 1)))
    second = ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 2)))
    other = ledger.post("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 1)))
    cancelled = ledger.post("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 5)))
    ledger.cancel("STOCK_ISSUE", cancelled)
    ledger.draft("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 7)))
    ledger.post(
        "STOCK_ISSUE",
        issue(world.second_agency, (world.noodles, 9), business_date=dates["previousLast"]),
    )

    result = reports.read("sales", dates["start"], dates["end"])
    rows = by_id(result, "agencyId")
    assert set(rows) == {str(world.agency), str(world.second_agency)}
    mine, theirs = rows[str(world.agency)], rows[str(world.second_agency)]
    assert mine.numberOfIssues == 2
    assert mine.salesAmount == first.totalAmount + second.totalAmount == Decimal(306000)
    assert theirs.numberOfIssues == 1 and theirs.salesAmount == other.totalAmount
    assert (mine.salesRate, theirs.salesRate) == (Decimal(75), Decimal(25))
    assert sum(row.salesRate for row in result.items) == 100
    assert result.totals.numberOfIssues == 3
    assert result.totals.salesAmount == result.totals.companySalesAmount == Decimal(408000)
    assert mine.agencyCode == f"DL-{world.agency}" and mine.agencyName == "Tạp hóa Hồng Phúc"


def test_sales_rate_rounds_once_and_filter_keeps_company_denominator(
    reports, ledger, world, dates, stocked
):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 2)))
    ledger.post("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 1)))
    result = reports.read("sales", dates["start"], dates["end"])
    rates = {row.agencyId: row.salesRate for row in result.items}
    assert rates == {
        str(world.agency): Decimal("66.6667"),
        str(world.second_agency): Decimal("33.3333"),
    }
    assert sum(rates.values()) == 100

    filtered = reports.read(
        "sales", dates["start"], dates["end"], filters={"agencyId": str(world.second_agency)}
    )
    assert [row.agencyId for row in filtered.items] == [str(world.second_agency)]
    assert filtered.items[0].salesRate == Decimal("33.3333")
    assert filtered.totals.salesAmount == Decimal(102000)
    assert filtered.totals.companySalesAmount == Decimal(306000)


def test_sales_empty_period_and_previous_month_boundary(reports, ledger, world, dates, stocked):
    ledger.post(
        "STOCK_ISSUE",
        issue(world.agency, (world.noodles, 1), business_date=dates["previousLast"]),
    )
    current = reports.read("sales", dates["start"], dates["end"])
    assert current.items == [] and current.totals.companySalesAmount == 0
    previous = reports.read("sales", dates["previousStart"], dates["start"])
    assert [(row.agencyId, row.numberOfIssues) for row in previous.items] == [
        (str(world.agency), 1)
    ]
    assert previous.items[0].salesRate == 100


# ------------------------------------------------------------------- debt ----


def debt_scenario(ledger, world, dates):
    previous = dates["previousLast"]
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 10), business_date=previous))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 200000, business_date=previous))
    # Second agency: opening debt only, no movement this month.
    ledger.post(
        "STOCK_ISSUE", issue(world.second_agency, (world.noodles, 1), business_date=previous)
    )
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 3)))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 100000))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 50000, "BANK_TRANSFER"))
    cancelled = ledger.post("PAYMENT_RECEIPT", payment(world.agency, 70000))
    ledger.cancel("PAYMENT_RECEIPT", cancelled)
    cancelled_issue = ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 4)))
    ledger.cancel("STOCK_ISSUE", cancelled_issue)
    ledger.draft("PAYMENT_RECEIPT", payment(world.agency, 10000))
    ledger.draft("STOCK_ISSUE", issue(world.agency, (world.noodles, 2)))


def test_debt_report_formula_and_current_closing_equals_agency_debt(
    reports, ledger, world, dates, stocked
):
    debt_scenario(ledger, world, dates)
    result = reports.read("debt", dates["start"], dates["end"])
    rows = by_id(result, "agencyId")
    # The terminated agency has no history and is not listed.
    assert set(rows) == {str(world.agency), str(world.second_agency)}
    mine = rows[str(world.agency)]
    assert mine.openingDebt == Decimal(1020000 - 200000)
    assert mine.debtIncrease == Decimal(306000)
    assert mine.paidAmount == Decimal(150000)
    assert mine.closingDebt == mine.openingDebt + mine.debtIncrease - mine.paidAmount
    theirs = rows[str(world.second_agency)]
    assert (theirs.openingDebt, theirs.debtIncrease, theirs.paidAmount) == (102000, 0, 0)
    assert theirs.closingDebt == 102000

    _, debt = ledger.current()
    for agency, row in rows.items():
        assert row.closingDebt == debt[agency]
    assert result.totals.closingDebt == sum(row.closingDebt for row in result.items)
    assert result.totals.openingDebt == Decimal(922000)


def test_debt_previous_month_counts_last_day_as_increase(reports, ledger, world, dates, stocked):
    debt_scenario(ledger, world, dates)
    previous = reports.read("debt", dates["previousStart"], dates["start"])
    mine = by_id(previous, "agencyId")[str(world.agency)]
    assert (mine.openingDebt, mine.debtIncrease, mine.paidAmount) == (0, 1020000, 200000)
    current = reports.read("debt", dates["start"], dates["end"])
    # Closing of the previous month is the opening of the current one.
    assert by_id(current, "agencyId")[str(world.agency)].openingDebt == mine.closingDebt


def test_debt_report_keeps_legacy_negative_debt(reports, ledger, world, dates, stocked):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 1)))
    with pytest.raises(ApiError, match="PAYMENT_EXCEEDS_DEBT"):
        ledger.online(world.agency, 150000)
    ledger.legacy_online(world.agency, 150000)
    result = reports.read("debt", dates["start"], dates["end"])
    mine = by_id(result, "agencyId")[str(world.agency)]
    assert mine.paidAmount == 150000 and mine.closingDebt == Decimal(-48000)
    assert mine.closingDebt == ledger.current()[1][str(world.agency)]


def test_debt_filters_by_type_and_ward(reports, ledger, world, dates, stocked):
    debt_scenario(ledger, world, dates)
    ward = reports.read("debt", dates["start"], dates["end"], filters={"wardId": 2})
    assert [row.agencyId for row in ward.items] == [str(world.second_agency)]
    other_type = reports.read("debt", dates["start"], dates["end"], filters={"typeId": 2})
    assert other_type.items == [] and other_type.totals.closingDebt == 0


# -------------------------------------------------------------- inventory ----


def test_inventory_period_and_current_closing_equals_product_stock(
    reports, ledger, world, dates, stocked
):
    ledger.post("STOCK_RECEIPT", receipt((world.rice, Decimal("2.5"), 21000)))
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 3), (world.rice, 1)))
    cancelled = ledger.post("STOCK_RECEIPT", receipt((world.noodles, 5, 90000)))
    ledger.cancel("STOCK_RECEIPT", cancelled)
    ledger.draft("STOCK_RECEIPT", receipt((world.noodles, 40, 90000)))
    ledger.draft("STOCK_ISSUE", issue(world.agency, (world.noodles, 6)))

    result = reports.read("inventory", dates["start"], dates["end"])
    rows = by_id(result, "productId")
    noodles, rice = rows[str(world.noodles)], rows[str(world.rice)]
    assert (noodles.openingStock, noodles.receiptQuantity, noodles.issueQuantity) == (100, 0, 3)
    assert noodles.closingStock == 97
    assert (rice.openingStock, rice.receiptQuantity, rice.issueQuantity) == (
        50,
        Decimal("2.5"),
        1,
    )
    assert rice.closingStock == Decimal("51.5")
    assert noodles.unitName == "Thùng" and rice.unitName == "Kg"
    unpriced = rows[str(world.unpriced)]
    assert (unpriced.openingStock, unpriced.closingStock) == (0, 0)
    stock, _ = ledger.current()
    assert {product: row.closingStock for product, row in rows.items()} == stock

    previous = reports.read(
        "inventory",
        dates["previousStart"],
        dates["start"],
        filters={"productId": str(world.noodles)},
    )
    assert len(previous.items) == 1
    row = previous.items[0]
    assert (row.openingStock, row.receiptQuantity, row.issueQuantity, row.closingStock) == (
        0,
        100,
        0,
        100,
    )


# ---------------------------------------------------------- product sales ----


def test_product_sales_quantity_value_and_agency_filter(reports, ledger, world, dates, stocked):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 2), (world.rice, "1.5")))
    ledger.post("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 1)))
    cancelled = ledger.post("STOCK_ISSUE", issue(world.agency, (world.rice, 3)))
    ledger.cancel("STOCK_ISSUE", cancelled)
    ledger.draft("STOCK_ISSUE", issue(world.agency, (world.noodles, 4)))

    result = reports.read("product-sales", dates["start"], dates["end"])
    rows = by_id(result, "productId")
    assert set(rows) == {str(world.noodles), str(world.rice)}
    noodles, rice = rows[str(world.noodles)], rows[str(world.rice)]
    assert (noodles.numberOfIssues, noodles.soldQuantity, noodles.salesAmount) == (
        2,
        3,
        306000,
    )
    assert (rice.numberOfIssues, rice.soldQuantity, rice.salesAmount) == (
        1,
        Decimal("1.5"),
        30600,
    )
    assert [row.productId for row in result.items] == [str(world.noodles), str(world.rice)]
    assert result.totals.salesAmount == 336600
    assert result.totals.allProductsSalesAmount == 336600

    selected = reports.read(
        "product-sales",
        dates["start"],
        dates["end"],
        filters={"agencyId": str(world.agency), "productId": str(world.noodles)},
    )
    assert len(selected.items) == 1
    assert selected.totals.salesAmount == 204000
    assert selected.totals.allProductsSalesAmount == 234600

    filtered = reports.read(
        "product-sales",
        dates["start"],
        dates["end"],
        filters={"agencyId": str(world.second_agency)},
    )
    assert [(row.productId, row.soldQuantity) for row in filtered.items] == [
        (str(world.noodles), 1)
    ]


# ------------------------------------------------------------ collections ----


def test_collections_split_by_receipt_type_and_date(reports, ledger, world, dates, stocked):
    previous = dates["previousLast"]
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 10), business_date=previous))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 300000, business_date=previous))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 100000, business_date=dates["start"]))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 120000))
    ledger.post("PAYMENT_RECEIPT", payment(world.agency, 80000, "BANK_TRANSFER"))
    ledger.online(world.agency, 50000)
    cancelled = ledger.post("PAYMENT_RECEIPT", payment(world.agency, 1000))
    ledger.cancel("PAYMENT_RECEIPT", cancelled)
    ledger.draft("PAYMENT_RECEIPT", payment(world.agency, 2000))

    result = reports.read("collections", dates["start"], dates["end"])
    assert result.totals.model_dump(mode="json") == {
        "receiptCount": 4,
        "cashAmount": "220000",
        "bankTransferAmount": "80000",
        "onlineAmount": "50000",
        "totalAmount": "350000",
    }
    rows = {row.businessDate: row for row in result.items}
    assert [row.businessDate for row in result.items] == sorted(rows)
    for row in result.items:
        assert row.totalAmount == row.cashAmount + row.bankTransferAmount + row.onlineAmount
    latest = rows[dates["today"]]
    assert latest.bankTransferAmount == 80000 and latest.onlineAmount == 50000
    if dates["today"] != dates["start"]:
        assert set(rows) == {dates["start"], dates["today"]}
        assert rows[dates["start"]].cashAmount == 100000
        assert latest.receiptCount == 3

    cash = reports.read(
        "collections", dates["start"], dates["end"], filters={"receiptType": "CASH"}
    )
    assert cash.totals.totalAmount == cash.totals.cashAmount == 220000
    assert cash.totals.onlineAmount == 0
    previous_month = reports.read("collections", dates["previousStart"], dates["start"])
    assert [(row.businessDate, row.cashAmount) for row in previous_month.items] == [
        (previous, 300000)
    ]


# ---------------------------------------------------- paging and failures ----


def test_paging_cursor_walks_rows_and_rejects_foreign_scope(reports, ledger, world, dates, stocked):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 1)))
    ledger.post("STOCK_ISSUE", issue(world.second_agency, (world.noodles, 2)))
    first = reports.read("sales", dates["start"], dates["end"], limit=1, sort="-salesAmount")
    assert [row.agencyId for row in first.items] == [str(world.second_agency)]
    assert first.pagination.hasMore and first.totals.numberOfIssues == 2
    second = reports.read(
        "sales",
        dates["start"],
        dates["end"],
        limit=1,
        sort="-salesAmount",
        cursor=first.pagination.nextCursor,
    )
    assert [row.agencyId for row in second.items] == [str(world.agency)]
    assert not second.pagination.hasMore and second.pagination.nextCursor is None
    with pytest.raises(ApiError) as error:
        reports.read(
            "sales",
            dates["start"],
            dates["end"],
            sort="agencyId",
            cursor=first.pagination.nextCursor,
        )
    assert error.value.code == "INVALID_CURSOR"


def test_reports_do_not_write_and_export_matches_rows(reports, ledger, world, dates, stocked):
    ledger.post("STOCK_ISSUE", issue(world.agency, (world.noodles, 1)))
    before = ledger.current()
    dataset = reports.read("debt", dates["start"], dates["end"], export=True)
    assert ledger.current() == before
    assert [row["agencyId"] for row in dataset["rows"]] == [str(world.agency)]
    assert dataset["rows"][0]["closingDebt"] == "102000"
    assert dataset["totals"]["closingDebt"] == "102000"
