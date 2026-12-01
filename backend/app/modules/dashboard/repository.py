from decimal import Decimal

from sqlalchemy import text

DRAFT_KINDS = {
    "stockReceipts": "STOCK_RECEIPT",
    "stockIssues": "STOCK_ISSUE",
    "paymentReceipts": "PAYMENT_RECEIPT",
}


def agency_scope(filters, alias="a"):
    predicates, parameters = [], {}
    for field, column, sql_type in (
        ("agencyIds", "id", "bigint"),
        ("typeIds", "typeId", "integer"),
        ("wardIds", "wardId", "integer"),
    ):
        values = getattr(filters, field, None)
        if values:
            predicates.append(f'{alias}."{column}"=ANY(CAST(:{field} AS {sql_type}[]))')
            parameters[field] = [int(value) for value in values]
    return " AND ".join(predicates) or "TRUE", parameters


def document_scope(filters):
    predicate, parameters = agency_scope(filters)
    if not parameters:
        return "TRUE", parameters
    return (
        f'EXISTS (SELECT 1 FROM dms.agency a WHERE a.id=d."agencyId" AND {predicate})',
        parameters,
    )


class DashboardRepository:
    """Read-only aggregates over POSTED documents and current balance columns."""

    def __init__(self, session):
        self.session = session

    def one(self, sql, parameters=None):
        return dict(self.session.execute(text(sql), parameters or {}).mappings().one())

    def all(self, sql, parameters=None):
        return [dict(row) for row in self.session.execute(text(sql), parameters or {}).mappings()]

    def agencies(self, filters=None):
        predicate, parameters = agency_scope(filters)
        return self.one(
            f"""
            SELECT count(*) AS total, count(*) FILTER (WHERE status='ACTIVE') AS active
            FROM dms.agency a WHERE {predicate}
        """,
            parameters,
        )

    def sales(self, bounds, months, filters=None):
        predicate, parameters = document_scope(filters)
        parameters = bounds | parameters
        product_predicate, line_join = "TRUE", ""
        amount, count = 'd."totalAmount"', "count(*)"
        if filters is not None and filters.productIds:
            parameters["productIds"] = [int(value) for value in filters.productIds]
            product_predicate = 'l."productId"=ANY(CAST(:productIds AS bigint[]))'
            line_join = 'JOIN dms.document_line l ON l."documentId"=d.id'
            amount, count = 'l."lineAmount"', "count(DISTINCT d.id)"
        rows = self.all(
            f"""
            SELECT to_char(d."businessDate",'YYYY-MM') AS month,
              coalesce(sum({amount}),0) AS "salesAmount", {count} AS "issueCount"
            FROM dms.document d {line_join}
            WHERE d.kind='STOCK_ISSUE' AND d.status='POSTED'
              AND d."businessDate">=CAST(:trendStart AS date)
              AND d."businessDate"<CAST(:end AS date)
              AND {predicate} AND {product_predicate}
            GROUP BY to_char(d."businessDate",'YYYY-MM')
        """,
            parameters,
        )
        by_month = {row["month"]: row for row in rows}
        trend = [
            {
                "month": month,
                "salesAmount": by_month.get(month, {}).get("salesAmount", Decimal(0)),
                "issueCount": by_month.get(month, {}).get("issueCount", 0),
            }
            for month in months
        ]
        products = self.all(
            f"""
            WITH amounts AS (
              SELECT l."productId", count(DISTINCT d.id) AS "numberOfIssues",
                sum(l.quantity) AS "soldQuantity", sum(l."lineAmount") AS "salesAmount"
              FROM dms.document d JOIN dms.document_line l ON l."documentId"=d.id
              WHERE d.kind='STOCK_ISSUE' AND d.status='POSTED'
                AND d."businessDate">=CAST(:start AS date)
                AND d."businessDate"<CAST(:end AS date)
                AND {predicate} AND {product_predicate}
              GROUP BY l."productId"
            ) SELECT a."productId"::text AS "productId", p.code AS "productCode",
              p.name AS "productName", p."unitId", u.name AS "unitName",
              a."numberOfIssues", a."soldQuantity", a."salesAmount"
            FROM amounts a JOIN dms.product p ON p.id=a."productId"
              JOIN dms.unit u ON u.id=p."unitId"
            ORDER BY a."salesAmount" DESC, a."productId" ASC LIMIT 10
        """,
            parameters,
        )
        current = trend[-1]
        return {
            "salesAmount": current["salesAmount"],
            "issueCount": current["issueCount"],
            "monthlyTrend": trend,
            "topProducts": products,
        }

    def collections(self, bounds, filters=None):
        predicate, parameters = document_scope(filters)
        return self.one(
            f"""
            SELECT count(*) AS "receiptCount",
              coalesce(sum("totalAmount"),0) AS "totalAmount",
              coalesce(sum("totalAmount") FILTER (WHERE "receiptType"='CASH'),0) AS "cashAmount",
              coalesce(sum("totalAmount") FILTER (WHERE "receiptType"='BANK_TRANSFER'),0)
                AS "bankTransferAmount",
              coalesce(sum("totalAmount") FILTER (WHERE "receiptType"='ONLINE'),0)
                AS "onlineAmount"
            FROM dms.document d
            WHERE kind='PAYMENT_RECEIPT' AND status='POSTED'
              AND "businessDate">=CAST(:start AS date) AND "businessDate"<CAST(:end AS date)
              AND {predicate}
        """,
            bounds | parameters,
        )

    def debt(self, filters=None):
        predicate, parameters = agency_scope(filters)
        result = self.one(
            f"""
            SELECT coalesce(sum(debt) FILTER (WHERE debt>0),0) AS "totalDebt",
              coalesce(-sum(debt) FILTER (WHERE debt<0),0) AS "prepaidAmount",
              count(*) FILTER (WHERE debt>0) AS "agenciesInDebt"
            FROM dms.agency a WHERE {predicate}
        """,
            parameters,
        )
        # Nearest to (or over) the limit first; a zero limit with debt is always over it.
        result["topAgencies"] = self.all(
            f"""
            SELECT a.id::text AS "agencyId", a.code AS "agencyCode", a.name AS "agencyName",
              a.debt, t."maxDebt",
              CASE WHEN t."maxDebt">0 THEN round(a.debt*100/t."maxDebt",2) END AS "debtRatio"
            FROM dms.agency a JOIN dms.agency_type t ON t.id=a."typeId"
            WHERE a.debt>0 AND {predicate}
            ORDER BY (t."maxDebt"=0) DESC, a.debt/nullif(t."maxDebt",0) DESC, a.debt DESC, a.id
            LIMIT 10
        """,
            parameters,
        )
        return result

    def drafts(self, sections, filters=None):
        predicate, parameters = document_scope(filters)
        product_predicate = "TRUE"
        if filters is not None and filters.productIds:
            parameters["productIds"] = [int(value) for value in filters.productIds]
            product_predicate = """(d.kind='PAYMENT_RECEIPT' OR EXISTS (
                SELECT 1 FROM dms.document_line l WHERE l."documentId"=d.id
                AND l."productId"=ANY(CAST(:productIds AS bigint[]))))"""
        counts = dict(
            self.session.execute(
                text(f"""SELECT kind, count(*) FROM dms.document d WHERE status='DRAFT'
                    AND (d.kind='STOCK_RECEIPT' OR {predicate})
                    AND {product_predicate} GROUP BY kind"""),
                parameters,
            ).all()
        )
        return {key: counts.get(DRAFT_KINDS[key], 0) for key in sections}
