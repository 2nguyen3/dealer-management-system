import re
from copy import deepcopy
from datetime import UTC, datetime
from decimal import Decimal
from io import BytesIO
from unittest.mock import MagicMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pypdf import PdfReader

from app.common.responses import api_error_handler, auth_error_handler
from app.core.exceptions import ApiError, AuthError
from app.core.request_context import request_context
from app.modules.dashboard import exporting
from app.modules.dashboard import service as dashboard
from app.modules.dashboard.dependencies import get_dashboard_service
from app.modules.dashboard.router import router
from app.modules.dashboard.schemas import DashboardFilters
from app.modules.reports.queries import REPORT_SQL, TOTAL_FIELDS
from app.modules.reports.service import REPORTS
from tests.document_history.test_printing import assert_pdf_text_within_page
from tests.reports.test_schemas import example_row

AS_OF = datetime(2026, 10, 15, 3, 0, tzinfo=UTC)


def snapshot():
    return {
        "month": "2026-10",
        "asOf": AS_OF,
        "agencies": {"active": 2, "total": 3},
        "sales": {
            "salesAmount": "306000",
            "issueCount": 3,
            "monthlyTrend": [
                {"month": f"2026-{month:02d}", "salesAmount": "306000", "issueCount": 3}
                for month in range(1, 11)
            ],
            "topProducts": [example_row("product-sales")],
        },
        "debt": {
            "totalDebt": "108000",
            "prepaidAmount": "0",
            "agenciesInDebt": 1,
            "topAgencies": [
                {
                    "agencyId": "1",
                    "agencyCode": "DL-1",
                    "agencyName": "An",
                    "debt": "108000",
                    "maxDebt": "200000",
                    "debtRatio": Decimal(54),
                }
            ],
        },
        "collections": {
            "receiptCount": 2,
            "cashAmount": "100000",
            "bankTransferAmount": "50000",
            "onlineAmount": "0",
            "totalAmount": "150000",
        },
        "drafts": {"stockReceipts": 2, "stockIssues": 1, "paymentReceipts": 1},
    }


@pytest.fixture
def harness(monkeypatch):
    """Real ReportService + ReportQueries over a counted, detached SQL result seam."""
    engine, session, connection = MagicMock(), MagicMock(), MagicMock()
    engine.connect.return_value.__enter__.return_value = connection
    connection.execution_options.return_value = connection
    session.scalar.return_value = AS_OF
    session_context = MagicMock()
    session_context.__enter__.return_value = session
    monkeypatch.setattr(dashboard, "Session", Mock(return_value=session_context))
    auth = Mock()
    auth.get_current_user.return_value.allowedFunctions = [
        *dashboard.ADMISSION,
        "reports.read",
    ]
    monkeypatch.setattr(dashboard, "AuthService", Mock(return_value=auth))
    monkeypatch.setattr(dashboard, "decode_access_token", Mock())
    repository = Mock()
    data = snapshot()
    for key in dashboard.SECTION_READERS:
        getattr(repository, key).return_value = data[key]
    monkeypatch.setattr(dashboard, "DashboardRepository", Mock(return_value=repository))
    rows = {kind: [example_row(kind)] for kind in REPORTS}

    def execute(statement, parameters):
        kind = next(kind for kind, sql in REPORT_SQL.items() if str(statement) == sql)
        source = rows[kind]
        totals = {
            f"__total_{key}": sum((Decimal(str(row[key])) for row in source), Decimal(0))
            for key in TOTAL_FIELDS.get(kind, ())
        }
        meta = {"__generatedAt": datetime(2026, 10, 15, 3, 1, tzinfo=UTC), **totals}
        if kind == "sales":
            meta["__companySalesAmount"] = Decimal(999999)
        if kind == "product-sales":
            meta["__allProductsSalesAmount"] = Decimal(888888)
        records = [row | meta for row in source]
        if not records:
            identity = (
                "businessDate"
                if kind == "collections"
                else ("productId" if kind in ("inventory", "product-sales") else "agencyId")
            )
            records = [{identity: None, **meta}]
        result = Mock()
        result.mappings.return_value = records
        return result

    session.execute.side_effect = execute
    service = dashboard.DashboardService(engine, Mock(), Mock(), limiter=Mock())
    return service, auth, repository, session, engine, connection, session_context, rows


@pytest.fixture
def client(harness):
    app = FastAPI()
    app.middleware("http")(request_context)
    app.include_router(router)
    app.add_exception_handler(ApiError, api_error_handler)
    app.add_exception_handler(AuthError, auth_error_handler)
    app.dependency_overrides[get_dashboard_service] = lambda: harness[0]
    with TestClient(app, headers={"Authorization": "Bearer token"}) as client:
        yield client


@pytest.mark.parametrize(
    ("grants", "sections", "kinds"),
    [
        (["sales.read", "reports.read"], {"sales"}, {"sales", "product-sales", "inventory"}),
        (["cash.receipt.post", "reports.read"], {"collections", "drafts"}, {"inventory"}),
        (["agency.read", "reports.read"], {"agencies"}, {"inventory"}),
        (
            ["sales.read", "reports.read", "agency.read"],
            {"sales", "agencies"},
            {"sales", "product-sales", "inventory"},
        ),
        (
            ["debt.read", "reports.read"],
            {"debt", "collections"},
            {"debt", "collections", "inventory"},
        ),
        (
            ["cash.receipt.post", "reports.read", "stock.receipt.prepare"],
            {"collections", "drafts"},
            {"inventory"},
        ),
    ],
)
def test_export_projects_section_and_full_dataset_grants(harness, grants, sections, kinds):
    service, auth, _, session, *_ = harness
    auth.get_current_user.return_value.allowedFunctions = grants
    result = service.get_export("token", "2026-10")
    assert set(result["snapshot"]) == {"month", "asOf", *sections}
    assert set(result["reports"]) == kinds
    assert session.execute.call_count == len(kinds)
    auth.authenticate.assert_called_once_with("token")
    auth.get_current_user.assert_called_once()


@pytest.mark.parametrize("grants", [[], ["reports.read"], ["sales.read"], ["cash.receipt.post"]])
def test_pdf_needs_admission_and_report_read_before_dataset_reads(harness, grants):
    service, auth, repository, session, *_ = harness
    auth.get_current_user.return_value.allowedFunctions = grants
    with pytest.raises(AuthError) as error:
        service.get_export("token", "2026-10")
    assert error.value.status == 403
    session.execute.assert_not_called()
    assert repository.mock_calls == []


def test_full_export_reuses_wire_validation_filter_models_and_one_timestamp(harness):
    service, auth, repo, session, engine, connection, session_context, _ = harness
    filters = DashboardFilters(
        agencyIds=["10", "2", "2"], typeIds=[2, 1], wardIds=[4, 3], productIds=["8", "7"]
    )
    result = service.get_export("token", "2026-10", filters)
    assert result["filters"] == filters.model_dump(mode="json", exclude_none=True)
    assert len(result["reports"]) == session.execute.call_count == 5
    calls = {
        next(kind for kind, sql in REPORT_SQL.items() if str(call.args[0]) == sql): call.args[1]
        for call in session.execute.call_args_list
    }
    for kind, parameters in calls.items():
        assert parameters["fromDate"].isoformat() == "2026-10-01"
        assert parameters["toDate"].isoformat() == "2026-11-01"
        assert parameters["productIds"] == (
            [7, 8] if kind in ("sales", "product-sales", "inventory") else None
        )
        assert parameters["agencyIds"] == (None if kind == "inventory" else [2, 10])
        assert parameters["typeIds"] == (None if kind == "inventory" else [1, 2])
        assert parameters["wardIds"] == (None if kind == "inventory" else [3, 4])
        report = result["reports"][kind]
        assert report["period"]["generatedAt"] == result["snapshot"]["asOf"]
        assert report["columns"] == [(key, label) for key, label in report["columns"]]
        assert set(report) == {"kind", "title", "period", "filters", "columns", "rows", "totals"}
    assert result["reports"]["sales"]["totals"]["companySalesAmount"] == "999999"
    assert result["reports"]["product-sales"]["totals"]["allProductsSalesAmount"] == "888888"
    assert result["reports"]["inventory"]["totals"] is None
    engine.connect.assert_called_once()
    connection.execution_options.assert_called_once_with(
        isolation_level="REPEATABLE READ", postgresql_readonly=True
    )
    connection.begin.assert_called_once()
    session_context.__exit__.assert_called_once()
    engine.connect.return_value.__exit__.assert_called_once()
    auth.authenticate.assert_called_once()
    repo.sales.assert_called_once()


@pytest.mark.parametrize(("count", "selected"), [(1, 1), (125, 50)])
def test_one_report_statement_per_kind_independent_of_rows_and_ids(harness, count, selected):
    service, _, _, session, *_, rows = harness
    for kind in ("sales", "debt", "inventory", "product-sales"):
        rows[kind] = [example_row(kind, str(i)) for i in range(1, count + 1)]
    filters = DashboardFilters(agencyIds=list(map(str, range(1, selected + 1))))
    result = service.get_export("token", "2026-10", filters)
    assert session.execute.call_count == 5
    for kind in ("sales", "debt", "inventory", "product-sales"):
        assert len(result["reports"][kind]["rows"]) == count
        assert result["reports"][kind]["rows"][-1][
            "productId" if kind in ("inventory", "product-sales") else "agencyId"
        ] == str(count)


def test_http_pdf_headers_and_render_only_after_all_database_contexts_close(
    client,
    harness,
    monkeypatch,
):
    service, _, _, session, engine, _, session_context, _ = harness

    def render(data):
        session_context.__exit__.assert_called_once()
        engine.connect.return_value.__exit__.assert_called_once()
        assert len(data["reports"]) == 5
        return b"%PDF-1.4 detached"

    monkeypatch.setattr("app.modules.dashboard.router.render_dashboard_pdf", render)
    response = client.get(
        "/dashboard?month=2026-10&agencyIds=2&agencyIds=1", headers={"Accept": "application/pdf"}
    )
    assert response.status_code == 200
    assert response.content.startswith(b"%PDF")
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == 'attachment; filename="dashboard-2026-10.pdf"'
    assert response.headers["vary"] == "Accept"
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert session.execute.call_count == 5
    service.limiter.assert_called_once()


@pytest.mark.parametrize(
    "accept",
    [
        "text/html",
        "image/png",
        "application/pdf;q=0",
        "application/pdf;q=2",
        "application/pdf;q=0.4;q=0.5",
        "application/json;q=0,application/pdf;q=0,*/*",
        exporting.XLSX_MEDIA,
    ],
)
def test_http_406_without_database_reads(client, harness, accept):
    response = client.get("/dashboard?month=2026-10", headers={"Accept": accept})
    assert response.status_code == 406
    harness[4].connect.assert_not_called()


@pytest.mark.parametrize(
    ("accept", "media"),
    [
        (None, "application/json"),
        ("*/*", "application/json"),
        ("application/*;q=1,application/pdf;q=0", "application/json"),
        ("application/json;q=0.5,application/pdf", "application/pdf"),
        (f"{exporting.XLSX_MEDIA};q=1,application/json;q=0.5", "application/json"),
    ],
)
def test_media_quality_and_default_json(accept, media):
    assert exporting.negotiate_dashboard_media(accept) == media


def text_of(content):
    reader = PdfReader(BytesIO(content))
    return reader, "\n".join(page.extract_text() for page in reader.pages)


def test_pdf_has_full_125_rows_exact_long_values_vector_charts_and_no_mutation(harness):
    service, _, _, _, *_, rows = harness
    for kind in ("sales", "debt", "inventory", "product-sales"):
        rows[kind] = [example_row(kind, str(i)) for i in range(1, 126)]
    name = "Ten dai ly cuoi cung " + "ten day du dai " * 22 + "END-LAST-125"
    rows["sales"][-1].update(agencyName=name, salesAmount="9007199254740993")
    rows["inventory"][-1].update(productName="FINAL-PRODUCT-125", closingStock="123456789.125")
    data = service.get_export("token", "2026-10", DashboardFilters(productIds=["2"]))
    original = deepcopy(data)
    reader, text = text_of(exporting.render_dashboard_pdf(data))
    assert len(reader.pages) > 6
    assert "DL-125" in text and "MH-125" in text
    assert "9007199254740993" in text and "123456789.125" in text
    unwrapped = re.sub(r"\s+", "", text)
    assert "END-LAST-125" in unwrapped and "FINAL-PRODUCT-125" in unwrapped
    assert "Không áp dụng bộ lọc: Mặt hàng" in text
    for report in data["reports"].values():
        assert text.count(f"Phụ lục: {report['title']}") == 1
    for title in (
        "Xu hướng doanh số 12 tháng",
        "Doanh số theo đại lý",
        "Mặt hàng bán chạy",
        "Sức khỏe tồn kho",
        "Đại lý nợ nhiều nhất",
        "Cơ cấu thu tiền",
        "Thu tiền theo hình thức",
        "Ma trận đại lý",
    ):
        assert title in text
    for page in reader.pages:
        assert_pdf_text_within_page(page)
        for image in page.images:
            assert image.image.size in ((320, 234), (64, 64))  # brand assets, never charts
    assert data == original


def test_minimal_export_projects_only_authorized_snapshot_and_report_data(harness):
    service, auth, _, session, *_ = harness
    auth.get_current_user.return_value.allowedFunctions = ["agency.read", "reports.read"]
    data = service.get_export("token", "2026-10")
    assert set(data["reports"]) == {"inventory"}
    assert set(data["snapshot"]) == {"month", "asOf", "agencies"}
    assert session.execute.call_count == 1
    _, text = text_of(exporting.render_dashboard_pdf(data))
    assert "Ma trận đại lý" not in text and "Dư nợ hiện tại" not in text
    assert "Xu hướng doanh số 12 tháng" not in text
    assert text.count("Phụ lục:") == 1
    assert "Sức khỏe tồn kho" in text


def test_empty_report_appendices_render_once_without_fabricated_totals(harness):
    service, _, _, _, *_, rows = harness
    for kind in rows:
        rows[kind] = []
    data = service.get_export("token", "2026-10")
    _, text = text_of(exporting.render_dashboard_pdf(data))
    assert "Không có dữ liệu" in text
    for report in data["reports"].values():
        assert text.count(f"Phụ lục: {report['title']}") == 1
    assert data["reports"]["inventory"]["totals"] is None
