from datetime import UTC, datetime
from unittest.mock import MagicMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.exceptions import ApiError
from app.modules.dashboard import service as dashboard
from app.modules.dashboard.dependencies import get_dashboard_service
from app.modules.dashboard.router import router
from app.modules.dashboard.schemas import DashboardFilters


@pytest.fixture
def client():
    service = Mock()
    service.get.return_value = {"month": "2026-11", "asOf": datetime(2026, 11, 1, tzinfo=UTC)}
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_dashboard_service] = lambda: service
    with TestClient(app, headers={"Authorization": "Bearer token"}) as client:
        yield client, service


def test_unfiltered_http_keeps_original_service_signature_and_response(client):
    client, service = client
    response = client.get("/dashboard", params={"month": "2026-11"})
    assert response.status_code == 200
    assert set(response.json()) == {"month", "asOf"}
    assert response.headers["cache-control"] == "private, no-store"
    service.get.assert_called_once_with("token", "2026-11")


def test_http_repeated_dimensions_are_canonicalized_once(client):
    client, service = client
    response = client.get(
        "/dashboard",
        params=[("month", "2026-11")]
        + [(field, value) for field in DashboardFilters.model_fields for value in ("10", "2", "2")],
    )
    assert response.status_code == 200, response.text
    service.get.assert_called_once_with(
        "token",
        "2026-11",
        filters=DashboardFilters(
            agencyIds=["2", "10"], typeIds=[2, 10], wardIds=[2, 10], productIds=["2", "10"]
        ),
    )


@pytest.mark.parametrize("field", DashboardFilters.model_fields)
def test_http_bounds_raw_entries_before_deduplication(client, field):
    client, service = client
    params = [("month", "2026-11")] + [(field, "1")] * 50
    assert client.get("/dashboard", params=params).status_code == 200
    service.get.reset_mock()
    assert client.get("/dashboard", params=params + [(field, "1")]).status_code == 422
    service.get.assert_not_called()


@pytest.mark.parametrize("field", DashboardFilters.model_fields)
@pytest.mark.parametrize("value", ["", "0", "01", "-1", "1.0", "1,2", "[]", "word"])
def test_http_rejects_invalid_ids_without_service_calls(client, field, value):
    client, service = client
    assert client.get("/dashboard", params={"month": "2026-11", field: value}).status_code == 422
    service.get.assert_not_called()


@pytest.mark.parametrize(
    ("field", "maximum"),
    [
        ("agencyIds", 9223372036854775807),
        ("productIds", 9223372036854775807),
        ("typeIds", 2147483647),
        ("wardIds", 2147483647),
    ],
)
def test_id_types_keep_existing_maximums(client, field, maximum):
    client, _ = client
    assert (
        client.get("/dashboard", params={"month": "2026-11", field: str(maximum)}).status_code
        == 200
    )
    assert (
        client.get("/dashboard", params={"month": "2026-11", field: str(maximum + 1)}).status_code
        == 422
    )


def test_model_empty_sets_and_strict_id_types():
    assert DashboardFilters(agencyIds=[], typeIds=[], wardIds=[], productIds=[]).model_dump() == {
        field: None for field in DashboardFilters.model_fields
    }
    for values in (
        {"agencyIds": [1]},
        {"productIds": [True]},
        {"typeIds": [True]},
        {"wardIds": [1.0]},
    ):
        with pytest.raises(ValidationError):
            DashboardFilters.model_validate(values)


def test_service_rejects_invalid_filters_before_connection():
    engine = Mock()
    service = dashboard.DashboardService(engine, Mock(), Mock())
    with pytest.raises(ApiError) as error:
        service.get("token", "2026-11", {"agencyIds": ["1"] * 51})
    assert error.value.status == 422
    engine.connect.assert_not_called()


@pytest.mark.parametrize("filters", [None, DashboardFilters(), DashboardFilters(agencyIds=["1"])])
def test_service_keeps_snapshot_options_projection_and_legacy_repository_calls(
    monkeypatch, filters
):
    engine = MagicMock()
    connection = engine.connect.return_value.__enter__.return_value
    connection.execution_options.return_value = connection
    session = MagicMock()
    session.scalar.return_value = datetime(2026, 11, 1, tzinfo=UTC)
    session_factory = Mock(return_value=MagicMock(__enter__=Mock(return_value=session)))
    auth = Mock()
    auth.get_current_user.return_value.allowedFunctions = ["agency.read"]
    repository = Mock()
    repository.agencies.return_value = {"total": 1, "active": 1}
    monkeypatch.setattr(dashboard, "Session", session_factory)
    monkeypatch.setattr(dashboard, "AuthService", Mock(return_value=auth))
    monkeypatch.setattr(dashboard, "DashboardRepository", Mock(return_value=repository))
    monkeypatch.setattr(dashboard, "decode_access_token", Mock())
    service = dashboard.DashboardService(engine, Mock(), Mock())
    result = service.get("token", "2026-11", filters)
    connection.execution_options.assert_called_once_with(
        isolation_level="REPEATABLE READ", postgresql_readonly=True
    )
    assert set(result.model_dump()) == {"month", "asOf", "agencies"}
    expected = {"filters": filters} if filters is not None and filters.agencyIds else {}
    repository.agencies.assert_called_once_with(**expected)
    repository.sales.assert_not_called()
    repository.collections.assert_not_called()
    repository.debt.assert_not_called()
    repository.drafts.assert_not_called()
    auth.authenticate.assert_called_once_with("token")
