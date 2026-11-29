from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from fastapi.security import HTTPAuthorizationCredentials

from app.common.catalogue_http import responses
from app.common.transport import BusinessRoute
from app.core.exceptions import AuthError
from app.modules.auth.dependencies import bearer
from app.modules.dashboard.dependencies import get_dashboard_service
from app.modules.dashboard.schemas import (
    DashboardCatalogIds,
    DashboardFilters,
    DashboardIds,
    DashboardResponse,
    Month,
)
from app.modules.dashboard.service import ADMISSION, DashboardService

router = APIRouter(tags=["Dashboard"], route_class=BusinessRoute)
SELECTION_DESCRIPTION = (
    "Repeat for OR values, maximum 50 entries before deduplication. Dimensions are ANDed. "
    "Omission is unfiltered; order and duplicates do not affect scope. "
)
IdSelection = Annotated[DashboardIds | None, Query(description=SELECTION_DESCRIPTION)]
CatalogSelection = Annotated[DashboardCatalogIds | None, Query(description=SELECTION_DESCRIPTION)]


@router.get(
    "/dashboard",
    operation_id="getDashboard",
    response_model=DashboardResponse,
    response_model_exclude_none=True,
    responses=responses(200, 400, 401, 403, 422, 429, 500),
    openapi_extra={"x-permissions": {"anyOf": list(ADMISSION)}},
    description=(
        "Agency/type/ward selections scope agencies, current debt, sales, collections and "
        "agency-applicable drafts. Product selections scope sales line amounts, distinct issues, "
        "monthly trend, top products and PN/PX drafts only; they do not scope agency counts, "
        "debt, collections or PT drafts because these cannot be allocated to products. "
        "PN drafts have no agency and ignore agency/type/ward selections."
    ),
)
def get_dashboard(
    month: Month,
    response: Response,
    service: Annotated[DashboardService, Depends(get_dashboard_service)],
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    agencyIds: IdSelection = None,
    typeIds: CatalogSelection = None,
    wardIds: CatalogSelection = None,
    productIds: IdSelection = None,
):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AuthError(401, "INVALID_OR_EXPIRED_TOKEN", "Bearer authentication required")
    response.headers["Cache-Control"] = "private, no-store"
    filters = DashboardFilters(
        agencyIds=agencyIds, typeIds=typeIds, wardIds=wardIds, productIds=productIds
    )
    scope = {"filters": filters} if any(filters.model_dump().values()) else {}
    return service.get(credentials.credentials, month, **scope)
