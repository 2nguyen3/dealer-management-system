"""Vector dashboard overview and complete, permission-projected PDF appendices."""

from datetime import datetime
from decimal import Decimal
from html import escape
from io import BytesIO
from zoneinfo import ZoneInfo

from reportlab.graphics.shapes import Circle, Drawing, Line, Rect, String, Wedge
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.platypus import (
    CondPageBreak,
    Image,
    LongTable,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.modules.document_history.printing import (
    ACCENT,
    FONT,
    INK,
    MUTED,
    RULE,
    STRIPE,
    numbered_canvas,
    register_font,
    running_header,
)
from app.modules.reports.exporting import (
    LOGO_ASPECT,
    LOGO_PATH,
    XLSX_MEDIA,
    _grouped,
    _period_line,
    negotiate_report_media,
    report_detail_story,
)

TITLE = "Bảng điều khiển"
FILTER_NAMES = {
    "agencyIds": "Đại lý",
    "typeIds": "Loại đại lý",
    "wardIds": "Phường/xã",
    "productIds": "Mặt hàng",
}
AGENCY_SCOPE = ("agencyIds", "typeIds", "wardIds")
ALL_SCOPE = (*AGENCY_SCOPE, "productIds")
CARD_FILL = colors.HexColor("#f0f6fa")
POSITIVE = colors.HexColor("#12844a")
NEGATIVE = colors.HexColor("#d32245")


def negotiate_dashboard_media(accept):
    if accept:
        accept = ",".join(
            [part for part in accept.split(",") if part.split(";")[0].strip().lower() != XLSX_MEDIA]
            + [f"{XLSX_MEDIA};q=0"]
        )
    return negotiate_report_media(accept)


def _fit(value, width, size=8):
    text = " ".join(str(value).split())
    while len(text) > 1 and stringWidth(text, FONT, size) > width:
        text = text[:-2] + "…"
    return text


def _short(value):
    value = Decimal(str(value))
    for scale, suffix in ((Decimal("1e9"), " tỷ"), (Decimal("1e6"), " tr"), (Decimal("1e3"), " N")):
        if abs(value) >= scale:
            return f"{value / scale:.1f}".rstrip("0").rstrip(".").replace(".", ",") + suffix
    return f"{value:.2f}".rstrip("0").rstrip(".").replace(".", ",")


def _bars(rows, name, value, width, *, unit=None):
    height, step = 17 * len(rows) + 12, 17
    drawing = Drawing(width, height)
    values = [Decimal(str(row[value])) for row in rows]
    low, high = min([Decimal(0), *values]), max([Decimal(0), *values])
    span = high - low or Decimal(1)
    left, plot = width * 0.37, width * 0.38
    zero = left + float(-low / span) * plot
    drawing.add(Line(zero, 5, zero, height, strokeColor=RULE))
    for index, (row, amount) in enumerate(zip(rows, values, strict=True)):
        y = height - 15 - index * step
        drawing.add(String(0, y + 2, _fit(row[name], left - 8, 7), fontName=FONT, fontSize=7))
        endpoint = left + float((amount - low) / span) * plot
        drawing.add(
            Rect(
                min(zero, endpoint),
                y,
                abs(endpoint - zero),
                10,
                fillColor=NEGATIVE if amount < 0 else ACCENT,
                strokeColor=None,
            )
        )
        label = _short(amount) + (f" {row[unit]}" if unit else " ₫")
        drawing.add(
            String(
                left + plot + 7,
                y + 2,
                _fit(label, width - left - plot - 7, 7),
                fontName=FONT,
                fontSize=7,
                fillColor=INK,
            )
        )
    return drawing


def _trend(points, width):
    drawing = Drawing(width, 155)
    left, bottom, plot, height = 55, 23, width - 75, 112
    maximum = max([Decimal(0), *(Decimal(point["salesAmount"]) for point in points)]) or Decimal(1)
    for step in range(5):
        y = bottom + height * step / 4
        drawing.add(Line(left, y, left + plot, y, strokeColor=RULE, strokeWidth=0.4))
        drawing.add(
            String(
                left - 8,
                y - 2,
                _short(maximum * step / 4),
                fontName=FONT,
                fontSize=7,
                textAnchor="end",
                fillColor=MUTED,
            )
        )
    previous = None
    for index, point in enumerate(points):
        x = left + plot * index / max(len(points) - 1, 1)
        y = bottom + float(Decimal(point["salesAmount"]) / maximum) * height
        if previous:
            drawing.add(Line(*previous, x, y, strokeColor=ACCENT, strokeWidth=2))
        drawing.add(Circle(x, y, 2.5, fillColor=ACCENT, strokeColor=None))
        drawing.add(
            String(
                x,
                7,
                point["month"],
                fontName=FONT,
                fontSize=7,
                textAnchor="middle",
                fillColor=MUTED,
            )
        )
        previous = (x, y)
    drawing.add(String(0, 143, "₫", fontName=FONT, fontSize=8, fillColor=MUTED))
    return drawing


def _collection_mix(source, width):
    drawing = Drawing(width, 145)
    total, angle = Decimal(source["totalAmount"]), 90
    radius = min(57, width * 0.18)
    center = radius + 5
    for index, (key, label, color) in enumerate(
        (
            ("cashAmount", "Tiền mặt", ACCENT),
            ("bankTransferAmount", "Chuyển khoản", colors.HexColor("#4776a8")),
            ("onlineAmount", "Trực tuyến", colors.HexColor("#d28a35")),
        )
    ):
        value = Decimal(source[key])
        end = angle + (float(value / total) * 360 if total else 0)
        if value:
            drawing.add(Wedge(center, 72, radius, angle, end, fillColor=color, strokeColor=None))
        angle = end
        x, y = center + radius + 16, 115 - index * 36
        drawing.add(Rect(x, y, 8, 8, fillColor=color, strokeColor=None))
        drawing.add(String(x + 15, y + 1, label, fontName=FONT, fontSize=8, fillColor=MUTED))
        drawing.add(
            String(x + 15, y - 12, _short(value) + " ₫", fontName=FONT, fontSize=9, fillColor=INK)
        )
    drawing.add(Circle(center, 72, radius * 0.63, fillColor=colors.white, strokeColor=None))
    drawing.add(
        String(
            center,
            69,
            _fit(_short(total) + " ₫", radius * 1.2, 8),
            fontName=FONT,
            fontSize=8,
            textAnchor="middle",
            fillColor=INK,
        )
    )
    return drawing


def render_dashboard_pdf(dataset):
    register_font()
    snapshot, reports, filters = dataset["snapshot"], dataset["reports"], dataset["filters"]
    width = landscape(A4)[0] - 72
    body = ParagraphStyle("Dashboard", fontName=FONT, fontSize=8, leading=11, textColor=INK)
    muted = ParagraphStyle("DashboardMuted", parent=body, fontSize=7, leading=10, textColor=MUTED)
    heading = ParagraphStyle("DashboardTitle", parent=body, fontSize=22, leading=27, textColor=INK)
    section = ParagraphStyle(
        "DashboardSection", parent=body, fontSize=12, leading=17, textColor=ACCENT, spaceAfter=6
    )

    def p(value, style=body):
        return Paragraph(escape(str(value)).replace("\n", "<br/>"), style)

    def scope(supported=ALL_SCOPE):
        applied = [
            f"{FILTER_NAMES[key]}: {len(filters[key])}" for key in supported if key in filters
        ]
        ignored = [FILTER_NAMES[key] for key in filters if key not in supported]
        text = " · ".join(applied) if applied else "Toàn công ty"
        if ignored:
            text += " · Không áp dụng bộ lọc: " + ", ".join(ignored)
        return p(text, muted)

    def card(title, content, *, note=None, available=width):
        rows = [[p(title, ParagraphStyle("CardTitle", parent=body, fontSize=10, leading=14))]]
        if note is not None:
            rows.append([note])
        rows.append([content])
        result = Table(rows, colWidths=[available], hAlign="LEFT", cornerRadii=[9] * 4)
        result.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.white),
                    ("BOX", (0, 0), (-1, -1), 0.5, RULE),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 10),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                    ("TOPPADDING", (0, 0), (-1, 0), 8),
                    ("BOTTOMPADDING", (0, -1), (-1, -1), 8),
                ]
            )
        )
        return result

    def pair(left, right):
        result = Table(
            [[left, "", right]], colWidths=[(width - 12) / 2, 12, (width - 12) / 2], hAlign="LEFT"
        )
        result.setStyle(
            TableStyle(
                [
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 0),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                ]
            )
        )
        return result

    stamp = datetime.fromisoformat(snapshot["asOf"].replace("Z", "+00:00"))
    stamp = stamp.astimezone(ZoneInfo("Asia/Ho_Chi_Minh")).strftime("%d/%m/%Y %H:%M")
    month = snapshot["month"]
    banner = Table(
        [
            [
                Image(str(LOGO_PATH), width=40 / LOGO_ASPECT, height=40),
                [
                    p(TITLE, heading),
                    p(f"{month[5:]}/{month[:4]} · {stamp}", muted),
                ],
            ]
        ],
        colWidths=[76, width - 76],
    )
    banner.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LINEBELOW", (0, 0), (-1, -1), 1.4, ACCENT),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story = [banner, Spacer(1, 9), scope(), Spacer(1, 9)]
    sales, collections, debt = (snapshot.get(key) for key in ("sales", "collections", "debt"))
    agencies, drafts = snapshot.get("agencies"), snapshot.get("drafts")
    kpis = []
    excluded_product = "Không áp dụng: Mặt hàng" if filters.get("productIds") else ""

    def delta(key):
        points = sales["monthlyTrend"]
        if len(points) < 2 or not Decimal(str(points[-2][key])):
            return ""
        before, after = (Decimal(str(point[key])) for point in points[-2:])
        ratio = (after - before) / abs(before) * 100
        return (
            ("+" if ratio >= 0 else "")
            + f"{ratio:.1f}".rstrip("0").rstrip(".").replace(".", ",")
            + "%"
        )

    if sales is not None:
        kpis += [
            ("Doanh số", _grouped(Decimal(sales["salesAmount"])) + " ₫", delta("salesAmount")),
            ("Phiếu xuất đã ghi sổ", _grouped(Decimal(sales["issueCount"])), delta("issueCount")),
        ]
    if collections is not None:
        kpis.append(
            (
                "Tiền đã thu",
                _grouped(Decimal(collections["totalAmount"])) + " ₫",
                f"{collections['receiptCount']} phiếu thu"
                + (f" · {excluded_product}" if excluded_product else ""),
            )
        )
    if debt is not None:
        kpis.append(
            (
                "Tổng công nợ",
                _grouped(Decimal(debt["totalDebt"])) + " ₫",
                f"Hiện tại · {debt['agenciesInDebt']} đại lý đang nợ · Trả trước "
                + _grouped(Decimal(debt["prepaidAmount"]))
                + " ₫"
                + (f" · {excluded_product}" if excluded_product else ""),
            )
        )
    if agencies is not None:
        kpis.append(
            (
                "Đại lý hoạt động",
                f"{agencies['active']} / {agencies['total']}",
                "Hiện tại" + (f" · {excluded_product}" if excluded_product else ""),
            )
        )
    if drafts is not None:
        names = {"stockReceipts": "PN", "stockIssues": "PX", "paymentReceipts": "PT"}
        kpis.append(
            (
                "Phiếu nháp chưa ghi sổ",
                _grouped(Decimal(sum(drafts.values()))),
                " · ".join(f"{names[key]} {value}" for key, value in drafts.items()),
            )
        )
    if kpis:
        columns = 3 if len(kpis) in (3, 5, 6) else min(2, len(kpis))
        for start in range(0, len(kpis), columns):
            batch = kpis[start : start + columns]
            cell_width = (width - 10 * (len(batch) - 1)) / len(batch)
            cells, widths = [], []
            for index, (label, value, note) in enumerate(batch):
                if index:
                    cells.append("")
                    widths.append(10)
                size = 19
                while size > 8 and stringWidth(value, FONT, size) > cell_width - 24:
                    size -= 0.5
                value_style = ParagraphStyle(
                    "KpiValue", parent=body, fontSize=size, leading=size + 4
                )
                note_style = ParagraphStyle(
                    "KpiNote",
                    parent=muted,
                    textColor=NEGATIVE
                    if note.startswith("-")
                    else POSITIVE
                    if note.startswith("+")
                    else MUTED,
                )
                tile = Table(
                    [[p(label, muted)], [p(value, value_style)], [p(note, note_style)]],
                    colWidths=[cell_width],
                    cornerRadii=[9] * 4,
                )
                tile.setStyle(
                    TableStyle(
                        [
                            ("BACKGROUND", (0, 0), (-1, -1), CARD_FILL),
                            ("VALIGN", (0, 0), (-1, -1), "TOP"),
                            ("LEFTPADDING", (0, 0), (-1, -1), 12),
                            ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                            ("TOPPADDING", (0, 0), (-1, 0), 9),
                            ("BOTTOMPADDING", (0, -1), (-1, -1), 9),
                        ]
                    )
                )
                cells.append(tile)
                widths.append(cell_width)
            grid = Table([cells], colWidths=widths, hAlign="LEFT")
            grid.setStyle(
                TableStyle(
                    [
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 0),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                        ("TOPPADDING", (0, 0), (-1, -1), 0),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                    ]
                )
            )
            story += [grid, Spacer(1, 10)]
        exceptions = []
        if drafts and "stockReceipts" in drafts and any(filters.get(key) for key in AGENCY_SCOPE):
            exceptions.append("PN: không áp dụng đại lý/loại/phường")
        if drafts and "paymentReceipts" in drafts and filters.get("productIds"):
            exceptions.append("PT: không áp dụng mặt hàng")
        if exceptions:
            story += [p(" · ".join(exceptions), muted), Spacer(1, 4)]
    if sales is not None:
        story += [
            card(
                "Xu hướng doanh số 12 tháng",
                _trend(sales["monthlyTrend"], width - 20),
                note=scope(),
            ),
            Spacer(1, 12),
        ]

    half = (width - 12) / 2
    charts = []

    def ranking(title, rows, name, value, supported, *, unit=None, reverse=True, limit=10):
        selected = sorted(rows, key=lambda row: Decimal(str(row[value])), reverse=reverse)[:limit]
        charts.append(
            lambda available: card(
                title,
                _bars(selected, name, value, available - 20, unit=unit)
                if selected
                else p("Không có dữ liệu", muted),
                available=available,
                note=[scope(supported), p(f"Top {limit} · {len(selected)}/{len(rows)}", muted)],
            )
        )

    if "sales" in reports:
        ranking(
            "Doanh số theo đại lý", reports["sales"]["rows"], "agencyName", "salesAmount", ALL_SCOPE
        )
    products = reports.get("product-sales")
    if products is not None or sales is not None:
        ranking(
            "Mặt hàng bán chạy",
            products["rows"] if products is not None else sales["topProducts"],
            "productName",
            "salesAmount",
            ALL_SCOPE,
        )
    if "inventory" in reports:
        ranking(
            "Sức khỏe tồn kho",
            reports["inventory"]["rows"],
            "productName",
            "closingStock",
            ("productIds",),
            unit="unitName",
            reverse=False,
            limit=8,
        )
    debt_report = reports.get("debt")
    if debt_report is not None or debt is not None:
        key = "closingDebt" if debt_report is not None else "debt"
        rows = debt_report["rows"] if debt_report is not None else debt["topAgencies"]
        ranking(
            "Đại lý nợ nhiều nhất",
            [row for row in rows if Decimal(row[key]) > 0],
            "agencyName",
            key,
            AGENCY_SCOPE,
        )
    if collections is not None:
        charts.append(
            lambda available: card(
                "Cơ cấu thu tiền",
                _collection_mix(collections, available - 20),
                note=scope(AGENCY_SCOPE),
                available=available,
            )
        )
    collection_report = reports.get("collections")
    source = collection_report["totals"] if collection_report is not None else collections
    if source is not None:
        rows = [
            {"name": label, "amount": source[key]}
            for key, label in (
                ("cashAmount", "Tiền mặt"),
                ("bankTransferAmount", "Chuyển khoản"),
                ("onlineAmount", "Trực tuyến"),
            )
        ]
        charts.append(
            lambda available: card(
                "Thu tiền theo hình thức",
                _bars(rows, "name", "amount", available - 20),
                note=scope(AGENCY_SCOPE),
                available=available,
            )
        )
    for start in range(0, len(charts), 2):
        row = charts[start : start + 2]
        visual = row[0](width) if len(row) == 1 else pair(row[0](half), row[1](half))
        height = visual.wrap(width, 10000)[1]
        story += [CondPageBreak(height + 12), visual, Spacer(1, 12)]

    if sales is not None:
        story += [PageBreak(), p("Dữ liệu xu hướng doanh số 12 tháng", section), scope()]
        trend_data = {
            "kind": "collections",
            "totals": None,
            "columns": [
                ("businessDate", "Tháng"),
                ("salesAmount", "Doanh số (₫)"),
                ("issueCount", "Số phiếu xuất"),
            ],
            "rows": [dict(point, businessDate=point["month"]) for point in sales["monthlyTrend"]],
        }
        story.extend(report_detail_story(trend_data, width))
    matrix, columns = {}, []
    for kind, fields in (
        ("sales", (("salesAmount", "Doanh số (₫)"), ("numberOfIssues", "Số phiếu xuất"))),
        (
            "debt",
            (
                ("debtIncrease", "Phát sinh nợ (₫)"),
                ("paidAmount", "Đã thu (₫)"),
                ("closingDebt", "Nợ cuối kỳ (₫)"),
            ),
        ),
    ):
        if kind in reports:
            columns.extend(fields)
            for row in reports[kind]["rows"]:
                matrix.setdefault(row["agencyId"], {}).update(row)
    if columns:
        records = sorted(
            matrix.values(),
            key=lambda row: Decimal(str(row.get("salesAmount", row.get("closingDebt", 0)))),
            reverse=True,
        )
        matrix_data = {
            "kind": "sales",
            "totals": None,
            "columns": [
                ("agencyId", "ID"),
                ("agencyCode", "Mã đại lý"),
                ("agencyName", "Đại lý"),
                *columns,
            ],
            "rows": [
                {
                    key: row.get(key, "")
                    for key, _ in [
                        ("agencyId", "ID"),
                        ("agencyCode", "Mã"),
                        ("agencyName", "Đại lý"),
                        *columns,
                    ]
                }
                for row in records
            ],
        }
        story += [CondPageBreak(170), p("Ma trận đại lý", section), scope()]
        if filters.get("productIds"):
            story.append(p("Công nợ: không áp dụng mặt hàng.", muted))
        story.extend(report_detail_story(matrix_data, width))
    if filters:
        story += [CondPageBreak(100), p("Bộ lọc", section)]
        filter_table = LongTable(
            [
                [p(FILTER_NAMES[key]), p(", ".join(map(str, value)))]
                for key, value in filters.items()
            ],
            colWidths=[width * 0.25, width * 0.75],
            splitInRow=1,
        )
        filter_table.setStyle(
            TableStyle(
                [
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("ROWBACKGROUNDS", (0, 0), (-1, -1), [STRIPE, colors.white]),
                ]
            )
        )
        story.append(filter_table)
    for report in reports.values():
        supported = (
            ("productIds",)
            if report["kind"] == "inventory"
            else AGENCY_SCOPE
            if report["kind"] in ("debt", "collections")
            else ALL_SCOPE
        )
        story += [
            CondPageBreak(170),
            p(f"Phụ lục: {report['title']}", section),
            p(_period_line(report["period"]), muted),
            scope(supported),
        ]
        story.extend(report_detail_story(report, width))
    with BytesIO() as output:
        SimpleDocTemplate(
            output,
            pagesize=landscape(A4),
            leftMargin=36,
            rightMargin=36,
            topMargin=46,
            bottomMargin=40,
            title=TITLE,
            author="Agentra",
        ).build(
            story,
            onLaterPages=lambda canvas, doc: running_header(canvas, doc, TITLE),
            canvasmaker=numbered_canvas(f"{TITLE} · {snapshot['month']}"),
        )
        return output.getvalue()
