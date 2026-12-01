from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.security import HTTPAuthorizationCredentials

from app.common.catalogue_http import responses
from app.common.transport import BusinessRoute
from app.core.exceptions import AuthError
from app.modules.auth.dependencies import bearer
from app.modules.dashboard.dependencies import get_dashboard_service
from app.modules.dashboard.exporting import negotiate_dashboard_media, render_dashboard_pdf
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


def dashboard_responses():
    result = responses(200, 400, 401, 403, 406, 422, 429, 500)
    result[200]["content"] = {"application/pdf": {"schema": {"type": "string", "format": "binary"}}}
    result[200]["headers"]["Content-Disposition"] = {
        "description": "Dashboard PDF attachment filename.",
        "schema": {"type": "string"},
    }
    return result


@router.get(
    "/dashboard",
    operation_id="getDashboard",
    response_model=DashboardResponse,
    response_model_exclude_none=True,
    responses=dashboard_responses(),
    openapi_extra={
        "x-permissions": {"anyOf": list(ADMISSION)},
        "parameters": [
            {
                "name": "Accept",
                "in": "header",
                "schema": {"type": "string", "default": "application/json"},
                "description": (
                    "application/json (default) or application/pdf; other media return 406."
                ),
            }
        ],
    },
    description=(
        "Agency/type/ward selections scope agencies, current debt, sales, collections and "
        "agency-applicable drafts. Product selections scope sales line amounts, distinct issues, "
        "monthly trend, top products and PN/PX drafts only; they do not scope agency counts, "
        "debt, collections or PT drafts because these cannot be allocated to products. "
        "PN drafts have no agency and ignore agency/type/ward selections. "
        "Accept: application/pdf additionally requires the existing reports.read grant. "
        "The PDF preserves "
        "section grants; full report appendices require reports.read and the report kind's "
        "permission. JSON admission and section projection are unchanged."
    ),
)
def get_dashboard(
    month: Month,
    request: Request,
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
    media = negotiate_dashboard_media(request.headers.get("accept"))
    if media == "application/pdf":
        dataset = service.get_export(credentials.credentials, month, **scope)
        return Response(
            render_dashboard_pdf(dataset),
            media_type=media,
            headers={
                "Content-Disposition": f'attachment; filename="dashboard-{month}.pdf"',
                "Cache-Control": "private, no-store",
                "Vary": "Accept",
                "X-Content-Type-Options": "nosniff",
            },
        )
    response.headers["Vary"] = "Accept"
    return service.get(credentials.credentials, month, **scope)
