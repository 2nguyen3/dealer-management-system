from sqlalchemy import text

from app.modules.reports.queries import IDENTITIES, REPORT_SQL, TOTAL_FIELDS

FILTERS = ("agencyId", "productId", "typeId", "wardId", "receiptType")
PLURAL_FILTERS = ("agencyIds", "productIds", "typeIds", "wardIds", "receiptTypes")
INTEGER_FILTERS = {"agencyId", "productId", "typeId", "wardId"}


class ReportQueries:
    """Trusted read seam: callers own authorization and the enclosing transaction."""

    def __init__(self, session):
        self.session = session

    def read(self, kind, from_date, to_date, filters=None):
        """Detached rows plus the statement instant (and company sales for BM5.1)."""
        parameters = dict.fromkeys((*FILTERS, *PLURAL_FILTERS))
        parameters.update(filters or {})
        parameters = {
            key: int(value) if key in INTEGER_FILTERS and value is not None else value
            for key, value in parameters.items()
        }
        for key in PLURAL_FILTERS:
            values = parameters[key]
            parameters[key] = (
                [int(value) for value in values]
                if values and key != "receiptTypes"
                else values or None
            )
        parameters.update(fromDate=from_date, toDate=to_date)
        result = self.session.execute(text(REPORT_SQL[kind]), parameters)
        try:
            records = [dict(row) for row in result.mappings()]
        finally:
            result.close()
        identifier = IDENTITIES[kind]
        rows = []
        for record in records:
            row = {key: value for key, value in record.items() if not key.startswith("__")}
            if row[identifier] is None:
                continue
            if identifier != "businessDate":
                row[identifier] = str(row[identifier])
            rows.append(row)
        detached = {"generatedAt": records[0]["__generatedAt"], "rows": rows}
        if kind in TOTAL_FIELDS:
            detached["totals"] = {
                name: int(records[0][f"__total_{name}"])
                if name in {"numberOfIssues", "receiptCount"}
                else records[0][f"__total_{name}"]
                for name in TOTAL_FIELDS[kind]
            }
        if kind == "sales":
            detached["companySalesAmount"] = records[0]["__companySalesAmount"]
        if kind == "product-sales":
            detached["allProductsSalesAmount"] = records[0]["__allProductsSalesAmount"]
        return detached
