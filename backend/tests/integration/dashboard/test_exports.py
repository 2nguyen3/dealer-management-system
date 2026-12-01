"""Complete dashboard PDF reads on an explicitly disposable PostgreSQL database."""

from io import BytesIO
from unittest.mock import patch

import pytest
from pypdf import PdfReader
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from app.modules.dashboard import exporting
from app.modules.reports.service import REPORTS
from tests.integration.dashboard.test_dashboard import activity, month_of  # noqa: F401
from tests.integration.reports.conftest import issue, receipt

pytestmark = pytest.mark.integration


@pytest.mark.usefixtures("activity")
def test_pdf_uses_same_report_scope_exact_totals_and_one_released_snapshot(
    login,
    dates,
    world,
    engine,
    monkeypatch,
):
    client = login("manager")
    month = month_of(dates["today"])
    selection = {
        "agencyIds": str(world.second_agency),
        "typeIds": "1",
        "wardIds": "2",
        "productIds": str(world.noodles),
    }
    expected_snapshot = client.get("/api/v1/dashboard", params={"month": month, **selection}).json()
    expected = {}
    for kind, spec in REPORTS.items():
        parameters = {
            key: value for key, value in selection.items() if key in spec.filters.model_fields
        }
        response = client.get(
            f"/api/v1/reports/{kind}",
            params={
                "fromDate": dates["start"].isoformat(),
                "toDate": dates["end"].isoformat(),
                "limit": 100,
                **parameters,
            },
        )
        assert response.status_code == 200, response.text
        expected[kind] = response.json()
    statements, captured = [], []

    def capture(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    def render(data):
        assert engine.pool.checkedout() == 0
        count = len(statements)
        result = exporting.render_dashboard_pdf(data)
        assert len(statements) == count  # neither dashboard nor appendix rendering may query
        captured.append(data)
        return result

    event.listen(engine, "before_cursor_execute", capture)
    monkeypatch.setattr("app.modules.dashboard.router.render_dashboard_pdf", render)
    try:
        response = client.get(
            "/api/v1/dashboard",
            params={"month": month, **selection},
            headers={"Accept": "application/pdf"},
        )
    finally:
        event.remove(engine, "before_cursor_execute", capture)
    assert response.status_code == 200, response.text
    assert response.content.startswith(b"%PDF")
    data = captured[0]
    assert data["snapshot"] | {"asOf": expected_snapshot["asOf"]} == expected_snapshot
    for kind, report in data["reports"].items():
        assert report["rows"] == expected[kind]["items"]
        assert report["totals"] == expected[kind].get("totals")
        assert report["period"]["generatedAt"] == data["snapshot"]["asOf"]
    assert data["reports"]["sales"]["totals"]["salesAmount"] == "102000"
    assert data["reports"]["collections"]["totals"]["totalAmount"] == "20000"
    assert "productIds" not in data["reports"]["debt"]["filters"]
    assert data["reports"]["inventory"]["filters"] == {"productIds": [str(world.noodles)]}
    assert len([sql for sql in statements if "__generatedAt" in sql]) == 5
    pdf = PdfReader(BytesIO(response.content))
    assert len(pdf.pages) > 1


def test_full_rows_above_page_cap_and_constant_queries_for_one_or_fifty_ids(
    login,
    dates,
    engine,
    world,
    ledger,
    monkeypatch,
):
    # Bulk master setup is isolated; financial activity uses DocumentService only.
    with Session(engine) as session, session.begin():
        session.execute(text('UPDATE dms.business_rule SET "maxAgenciesPerWard"=1000 WHERE id'))
        agency_ids = (
            session.execute(
                text(
                    'INSERT INTO dms.agency (name, "typeId", "wardId", '
                    'phone, address, "acceptedDate") '
                    "SELECT 'Agency full appendix ' || n, 1, 1, '0900000000', "
                    "'Address ' || n, :day "
                    "FROM generate_series(1, 125) n RETURNING id"
                ),
                {"day": dates["today"]},
            )
            .scalars()
            .all()
        )
    ledger.post("STOCK_RECEIPT", receipt((world.noodles, 200, 1), business_date=dates["today"]))
    for identifier in agency_ids:
        ledger.post(
            "STOCK_ISSUE", issue(identifier, (world.noodles, 1), business_date=dates["today"])
        )
    client = login("manager")
    statements, datasets = [], []

    def capture(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    def render(data):
        datasets.append(data)
        return exporting.render_dashboard_pdf(data)

    monkeypatch.setattr("app.modules.dashboard.router.render_dashboard_pdf", render)
    event.listen(engine, "before_cursor_execute", capture)
    try:
        response = client.get(
            "/api/v1/dashboard",
            params={"month": month_of(dates["today"])},
            headers={"Accept": "application/pdf"},
        )
        assert response.status_code == 200, response.text
        data = datasets[-1]
        assert len(data["reports"]["sales"]["rows"]) >= 125
        assert len(data["reports"]["debt"]["rows"]) >= 125
        last = data["reports"]["sales"]["rows"][-1]
        pdf = PdfReader(BytesIO(response.content))
        text_content = "\n".join(page.extract_text() for page in pdf.pages)
        assert last["agencyCode"] in text_content
        assert len(pdf.pages) > 5
        counts = []
        for selected in (1, 50):
            statements.clear()
            result = client.get(
                "/api/v1/dashboard",
                headers={"Accept": "application/pdf"},
                params=[("month", month_of(dates["today"]))]
                + [("agencyIds", str(i)) for i in range(1, selected + 1)],
            )
            assert result.status_code == 200, result.text
            counts.append(len(statements))
        assert counts[0] == counts[1]
    finally:
        event.remove(engine, "before_cursor_execute", capture)


@pytest.mark.usefixtures("activity")
def test_revoked_report_read_denies_pdf_but_preserves_projected_json(
    login,
    dates,
    engine,
    monkeypatch,
):
    client = login("manager")
    params = {"month": month_of(dates["today"])}
    captured = []
    original = exporting.render_dashboard_pdf

    def render(data):
        captured.append(data)
        return original(data)

    monkeypatch.setattr("app.modules.dashboard.router.render_dashboard_pdf", render)
    with Session(engine) as session, session.begin():
        session.execute(
            text(
                'DELETE FROM dms.group_permission WHERE "groupId"=1 '
                "AND \"functionId\"=(SELECT id FROM dms.app_function WHERE code='reports.read')"
            )
        )
    assert client.get("/api/v1/dashboard", params=params).status_code == 200
    with patch("app.modules.dashboard.service.DashboardRepository") as repo:
        denied = client.get(
            "/api/v1/dashboard", params=params, headers={"Accept": "application/pdf"}
        )
        assert denied.status_code == 403
        repo.assert_not_called()
    assert captured == []
