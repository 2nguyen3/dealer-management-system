"""Offline read-contract checks; no application database or export renderer is used."""

from unittest.mock import MagicMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.dialects import postgresql

from app.core.exceptions import ApiError
from app.modules.reports import schemas
from app.modules.reports.dependencies import get_report_service
from app.modules.reports.queries import REPORT_SQL, TOTAL_FIELDS
from app.modules.reports.repository import ReportQueries
from app.modules.reports.router import router
from app.modules.reports.service import REPORTS
from scripts.gen_openapi import METHODS, build
from tests.reports.test_schemas import END, START, example_row
from tests.reports.test_service import GENERATED, sales_rows, service_with_rows
from tests.support.contract import SOURCE

SELECTIONS = {
    "sales": {
        "agencyIds": ["10", "2", "10"],
        "typeIds": [2, 1, 2],
        "wardIds": [2, 1, 2],
        "productIds": ["10", "2", "10"],
    },
    "debt": {"agencyIds": ["10", "2"], "typeIds": [2, 1], "wardIds": [2, 1]},
    "inventory": {"productIds": ["10", "2"]},
    "product-sales": {
        "productIds": ["10", "2"],
        "agencyIds": ["10", "2"],
        "typeIds": [2, 1],
        "wardIds": [2, 1],
    },
    "collections": {
        "agencyIds": ["10", "2"],
        "receiptTypes": ["ONLINE", "CASH"],
        "typeIds": [2, 1],
        "wardIds": [2, 1],
    },
}
NEW_DIMENSIONS = [
    ("sales", "wardIds"),
    ("sales", "productIds"),
    ("product-sales", "typeIds"),
    ("product-sales", "wardIds"),
    ("collections", "typeIds"),
    ("collections", "wardIds"),
]


@pytest.mark.parametrize("kind", REPORTS)
def test_arrays_are_canonical_and_empty_is_unfiltered(kind):
    model = REPORTS[kind].filters
    selections = model.model_validate(SELECTIONS[kind])
    for name, values in SELECTIONS[kind].items():
        expected = sorted(set(values), key=int if name != "receiptTypes" else str)
        assert getattr(selections, name) == expected
        assert model.model_validate({name: []}).model_dump() == model().model_dump()


@pytest.mark.parametrize(
    ("model", "name", "bad"),
    [
        (schemas.SalesFilters, "agencyIds", "9223372036854775808"),
        (schemas.SalesFilters, "agencyIds", "0"),
        (schemas.SalesFilters, "agencyIds", "01"),
        (schemas.SalesFilters, "agencyIds", "1 OR 1=1"),
        (schemas.SalesFilters, "agencyIds", 1),
        (schemas.SalesFilters, "typeIds", "2147483648"),
        (schemas.SalesFilters, "typeIds", True),
        (schemas.DebtFilters, "wardIds", "-1"),
        (schemas.InventoryFilters, "productIds", "1.0"),
        (schemas.CollectionsFilters, "receiptTypes", "REFUND"),
    ],
)
def test_plural_elements_use_existing_scalar_validation(model, name, bad):
    with pytest.raises(ValidationError):
        model.model_validate({name: [bad]})


@pytest.mark.parametrize(
    ("model", "name", "value"),
    [
        (schemas.SalesFilters, "agencyIds", "1"),
        (schemas.SalesFilters, "typeIds", 1),
        (schemas.DebtFilters, "wardIds", 1),
        (schemas.InventoryFilters, "productIds", "1"),
        (schemas.CollectionsFilters, "receiptTypes", "CASH"),
    ],
)
def test_cap_is_fifty_entries_before_deduplication(model, name, value):
    assert getattr(model.model_validate({name: [value] * 50}), name) == [value]
    with pytest.raises(ValidationError):
        model.model_validate({name: [value] * 51})


@pytest.mark.parametrize(
    ("kind", "dimension"),
    [("debt", "productIds"), ("collections", "productIds"), ("inventory", "agencyIds")],
)
def test_nonallocatable_dimensions_are_not_added(kind, dimension):
    with pytest.raises(ValidationError):
        REPORTS[kind].filters.model_validate({dimension: ["1"]})


@pytest.mark.parametrize(("kind", "dimension"), NEW_DIMENSIONS)
def test_new_dimensions_validate_cap_and_bind_canonical_cursor_scope(kind, dimension):
    model = REPORTS[kind].filters
    values = ["2", "1", "2"]
    canonical = ["1", "2"] if dimension == "productIds" else [1, 2]
    assert getattr(model.model_validate({dimension: values}), dimension) == canonical
    assert getattr(model.model_validate({dimension: ["1"] * 50}), dimension) == canonical[:1]
    for invalid in (
        ["1"] * 51,
        ["0"],
        ["1 OR 1=1"],
        ["2147483648"] if dimension != "productIds" else ["9223372036854775808"],
    ):
        with pytest.raises(ValidationError):
            model.model_validate({dimension: invalid})
    service = service_with_rows(kind, [example_row(kind, str(i)) for i in (1, 2, 3)])
    first = service.read(kind, START, END, filters={dimension: values}, limit=1)
    cursor = first.pagination.nextCursor
    reordered = service.read(kind, START, END, filters={dimension: ["1", "2"]}, cursor=cursor)
    assert len(reordered.items) == 2
    for filters in ({dimension: ["1"]}, {dimension: values, dimension[:-1]: "1"}, {}):
        with pytest.raises(ApiError) as error:
            service.read(kind, START, END, filters=filters, cursor=cursor)
        assert error.value.code == "INVALID_CURSOR"


def test_cursors_bind_full_canonical_arrays_and_preserve_legacy_empty_scope():
    service = service_with_rows("sales", sales_rows(10, 20, 30))
    filters = {"agencyIds": ["3", "1", "2", "1"], "typeIds": [2, 1]}
    first = service.read("sales", START, END, filters=filters, limit=1)
    cursor = first.pagination.nextCursor
    reordered = {"agencyIds": ["2", "3", "1"], "typeIds": [1, 2, 2]}
    second = service.read("sales", START, END, filters=reordered, cursor=cursor, limit=1)
    assert second.items[0].agencyId == "2"
    for changed in (
        filters | {"agencyIds": ["1", "2"]},
        filters | {"typeIds": [1]},
        filters | {"agencyId": "1"},
    ):
        with pytest.raises(ApiError) as error:
            service.read("sales", START, END, filters=changed, cursor=cursor)
        assert error.value.code == "INVALID_CURSOR"
    unfiltered = service.read("sales", START, END, limit=1)
    assert (
        service.read(
            "sales",
            START,
            END,
            filters={"agencyIds": [], "typeIds": []},
            cursor=unfiltered.pagination.nextCursor,
        )
        .items[0]
        .agencyId
        == "2"
    )


@pytest.mark.parametrize("kind", REPORTS)
def test_json_and_full_export_share_one_canonical_filter_query(kind):
    service = service_with_rows(kind, [example_row(kind, str(i)) for i in (1, 2, 3)])
    service.read(kind, START, END, filters=SELECTIONS[kind], limit=1)
    json_call = service.queries.read.call_args
    artifact = service.read(kind, START, END, filters=SELECTIONS[kind], export=True, limit=1)
    assert service.queries.read.call_count == 2
    assert service.queries.read.call_args == json_call
    assert len(artifact["rows"]) == 3
    assert artifact["filters"] == REPORTS[kind].filters.model_validate(SELECTIONS[kind]).model_dump(
        exclude_none=True
    )


@pytest.mark.parametrize("kind", TOTAL_FIELDS)
def test_totals_are_taken_from_database_not_recomputed_from_rows(kind):
    service = service_with_rows(kind, [example_row(kind)])
    totals = service.queries.read.return_value["totals"]
    for name in totals:
        totals[name] = 987654321 if name in {"numberOfIssues", "receiptCount"} else "987654321"
    response = service.read(kind, START, END)
    for name in TOTAL_FIELDS[kind]:
        assert int(getattr(response.totals, name)) == 987654321


@pytest.mark.parametrize("kind", REPORTS)
@pytest.mark.parametrize("count", [1, 50])
def test_repository_uses_one_bound_set_query_independent_of_selection_count(kind, count):
    session = MagicMock()
    record = {"__generatedAt": GENERATED, **example_row(kind)}
    record.update({f"__total_{name}": 0 for name in TOTAL_FIELDS.get(kind, ())})
    record.update(__companySalesAmount=0, __allProductsSalesAmount=0)
    result = session.execute.return_value
    result.mappings.return_value = [record]
    filters = {
        dimension: ["CASH"] * count
        if dimension == "receiptTypes"
        else [str(i) for i in range(1, count + 1)]
        for dimension in SELECTIONS[kind]
    }
    ReportQueries(session).read(kind, START, END, filters)
    session.execute.assert_called_once()
    statement, parameters = session.execute.call_args.args
    compiled = str(statement.compile(dialect=postgresql.dialect()))
    for dimension in filters:
        if dimension == "receiptTypes":
            assert parameters[dimension] == ["CASH"] * count
            sql_type = "text"
        else:
            assert parameters[dimension] == list(range(1, count + 1))
            sql_type = "integer" if dimension in {"typeIds", "wardIds"} else "bigint"
        assert f"=ANY(CAST(%({dimension})s AS {sql_type}[]))" in compiled
    assert str(statement) == REPORT_SQL[kind]
    result.close.assert_called_once()


def report_client(service):
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_report_service] = lambda: service
    for route in router.routes:
        principal = next(
            dep.call for dep in route.dependant.dependencies if dep.name == "principal"
        )
        app.dependency_overrides[principal] = lambda: None
    return TestClient(app)


@pytest.mark.parametrize("kind", REPORTS)
@pytest.mark.parametrize(
    "media",
    [
        "application/json",
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
)
def test_repeated_http_parameters_reach_same_service_for_each_media(kind, media):
    service = service_with_rows(kind, [example_row(kind)])
    params = [("fromDate", START.isoformat()), ("toDate", END.isoformat())]
    for name, values in SELECTIONS[kind].items():
        params.extend((name, str(value)) for value in values)
    with (
        report_client(service) as client,
        patch(
            "app.modules.reports.router.render_report", return_value=(b"artifact", media, {})
        ) as render,
    ):
        response = client.get(f"/reports/{kind}", params=params, headers={"Accept": media})
    assert response.status_code == 200
    service.queries.read.assert_called_once()
    actual = service.queries.read.call_args.args[3]
    assert all(
        actual[key] == getattr(REPORTS[kind].filters(**SELECTIONS[kind]), key)
        for key in SELECTIONS[kind]
    )
    if media != "application/json":
        assert render.call_args.args[0]["filters"] == {
            k: v for k, v in actual.items() if v is not None
        }
        service.session.rollback.assert_called_once()


@pytest.mark.parametrize("value", ["0", "9223372036854775808", "1,2", "[1,2]", ""])
def test_http_invalid_ids_never_execute_report_query(value):
    service = service_with_rows("sales", [])
    with report_client(service) as client:
        response = client.get(
            "/reports/sales",
            params={
                "fromDate": START.isoformat(),
                "toDate": END.isoformat(),
                "agencyIds": value,
            },
        )
    assert response.status_code == 422
    service.queries.read.assert_not_called()


@pytest.mark.parametrize(("kind", "dimension"), NEW_DIMENSIONS)
def test_http_new_dimensions_validate_before_query_and_preserve_scalar_intersection(
    kind, dimension
):
    service = service_with_rows(kind, [example_row(kind)])
    base = [("fromDate", START.isoformat()), ("toDate", END.isoformat())]
    with report_client(service) as client:
        for invalid in ([(dimension, "0")], [(dimension, "1")] * 51):
            assert client.get(f"/reports/{kind}", params=base + invalid).status_code == 422
        service.queries.read.assert_not_called()
        response = client.get(
            f"/reports/{kind}",
            params=base + [(dimension, "2"), (dimension, "1"), (dimension[:-1], "2")],
        )
    assert response.status_code == 200
    actual = service.queries.read.call_args.args[3]
    expected = ["1", "2"] if dimension == "productIds" else [1, 2]
    assert actual[dimension] == expected
    assert actual[dimension[:-1]] == expected[1]


def test_http_array_cap_and_openapi_query_arrays():
    service = service_with_rows("sales", [])
    with report_client(service) as client:
        response = client.get(
            "/reports/sales",
            params=[
                ("fromDate", START.isoformat()),
                ("toDate", END.isoformat()),
                *[("agencyIds", str(i)) for i in range(1, 52)],
            ],
        )
        contract = client.get("/openapi.json").json()
    assert response.status_code == 422
    service.queries.read.assert_not_called()
    for kind, selections in SELECTIONS.items():
        params = {p["name"]: p for p in contract["paths"][f"/reports/{kind}"]["get"]["parameters"]}
        assert {name for name in params if name.endswith("Ids") or name == "receiptTypes"} == set(
            selections
        )
        for name in selections:
            assert params[name]["in"] == "query"
            array = next(s for s in params[name]["schema"]["anyOf"] if s["type"] == "array")
            assert array["maxItems"] == 50
            assert "intersects" in params[name]["description"]


def test_generated_contract_matches_offline_runtime_and_keeps_93_operations():
    generated = build(SOURCE)
    assert generated == SOURCE
    assert sum(method in METHODS for path in generated["paths"].values() for method in path) == 93
    for kind, selections in SELECTIONS.items():
        operation = generated["paths"][f"/reports/{kind}"]["get"]
        assert "requestBody" not in operation
        parameters = {parameter["name"] for parameter in operation["parameters"]}
        assert set(selections) <= parameters
        assert {
            name[:-1] if name != "receiptTypes" else "receiptType" for name in selections
        } <= parameters
