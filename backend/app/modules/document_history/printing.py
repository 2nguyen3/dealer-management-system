"""Printable HTML/PDF of one simplified document (ReportLab with a bundled Vietnamese font).

The renderer only consumes an already authorized ``Document`` projection (JSON mode)
and never fetches user-supplied URLs.
"""

from base64 import b64encode
from decimal import Decimal, InvalidOperation
from html import escape
from io import BytesIO
from itertools import zip_longest
from pathlib import Path
from threading import Lock
from urllib.parse import quote

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import (
    Image,
    LongTable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.core.exceptions import ApiError

FONT = "AgentraNotoSans"
FONT_PATH = Path(__file__).parent / "fonts" / "NotoSans-Regular.ttf"
FONT_LOCK = Lock()
# Already bundled for report exports in both Docker and Vercel; never resolve a user URL.
ASSETS = Path(__file__).parents[1] / "reports" / "assets"
LOGO_PATH = ASSETS / "agentra-logo.png"
ICON_PATH = ASSETS / "agentra-icon.png"
BRAND_LINE = "Agentra · Hệ thống quản lý phân phối"
INK = colors.HexColor("#233742")
MUTED = colors.HexColor("#5b7080")
ACCENT = colors.HexColor("#195c6b")
STRIPE = colors.HexColor("#eaf3f5")
RULE = colors.HexColor("#cddfe3")
PAGE_MARGIN = 36
TOP_MARGIN = 52
GOODS_SIGNATURES = ("Người lập phiếu", "Người giao hàng", "Người nhận hàng")
TITLES = {
    "STOCK_RECEIPT": "Phiếu nhập hàng",
    "STOCK_ISSUE": "Phiếu xuất hàng",
    "PAYMENT_RECEIPT": "Phiếu thu tiền",
}
STATUSES = {
    "DRAFT": "BẢN NHÁP / DRAFT",
    "POSTED": "ĐÃ GHI SỔ / POSTED",
    "CANCELLED": "ĐÃ HỦY / CANCELLED",
}
RECEIPT_TYPES = {
    "CASH": "Tiền mặt",
    "BANK_TRANSFER": "Chuyển khoản",
    "ONLINE": "Thanh toán trực tuyến (VNPAY)",
}
HEADINGS = ["STT", "Mặt hàng", "ĐVT", "Số lượng", "Đơn giá", "Thành tiền"]
SIGNATURES = ("Người nộp tiền", "Người thu tiền")
SIGNATURE_HINT = "(Ký, ghi rõ họ tên)"
DIGITS = "không một hai ba bốn năm sáu bảy tám chín".split()


def negotiate(accept):
    """Pick text/html (default) or application/pdf from an Accept header, else 406."""
    if not accept:
        return "text/html"
    ranges = []
    for part in accept.split(","):
        tokens = [token.strip().lower() for token in part.split(";")]
        quality = 1.0
        for parameter in tokens[1:]:
            if parameter.startswith("q="):
                try:
                    quality = float(parameter[2:])
                except ValueError:
                    raise ApiError(406, "NOT_ACCEPTABLE", "Unsupported print format") from None
        if not 0 <= quality <= 1:
            raise ApiError(406, "NOT_ACCEPTABLE", "Unsupported print format")
        ranges.append((tokens[0], quality))
    candidates = []
    for media in ("text/html", "application/pdf"):
        family = media.split("/")[0] + "/*"
        matches = [
            (2 if value == media else 1 if value == family else 0, q)
            for value, q in ranges
            if value in (media, family, "*/*")
        ]
        if matches:
            specificity = max(match[0] for match in matches)
            quality = max(q for spec, q in matches if spec == specificity)
            if quality > 0:
                candidates.append((quality, media == "text/html", media))
    if not candidates:
        raise ApiError(406, "NOT_ACCEPTABLE", "Unsupported print format")
    return max(candidates)[2]


def number(value) -> str:
    """Vietnamese grouping: 1250000 -> 1.250.000, 2.5 -> 2,5."""
    try:
        amount = Decimal(str(value))
    except InvalidOperation:
        return str(value)
    sign = "-" if amount < 0 else ""
    whole, _, fraction = f"{abs(amount):f}".partition(".")
    fraction = fraction.rstrip("0")
    grouped = f"{int(whole):,}".replace(",", ".")
    return sign + grouped + ("," + fraction if fraction else "")


def _triple(value: int, full: bool) -> list[str]:
    """Words of a 0–999 group; ``full`` keeps "không trăm"/"lẻ" after a higher group."""
    hundreds, tens, units = value // 100, value // 10 % 10, value % 10
    words = []
    if full or hundreds:
        words += [DIGITS[hundreds], "trăm"]
    if tens == 0:
        if units and (full or hundreds):
            words.append("lẻ")
    elif tens == 1:
        words.append("mười")
    else:
        words += [DIGITS[tens], "mươi"]
    if units:
        if units == 1 and tens > 1:
            words.append("mốt")
        elif units == 5 and tens > 0:
            words.append("lăm")
        elif units == 4 and tens > 1:
            words.append("tư")
        else:
            words.append(DIGITS[units])
    return words


def _below_billion(value: int, full: bool) -> list[str]:
    words = []
    for unit, size in (("triệu", 10**6), ("nghìn", 10**3), ("", 1)):
        part = value // size % 1000
        if part:
            words += _triple(part, full)
            if unit:
                words.append(unit)
            full = True
    return words


def _spell(value: int) -> list[str]:
    if value == 0:
        return [DIGITS[0]]
    billions, rest = divmod(value, 10**9)
    if not billions:
        return _below_billion(rest, False)
    return _spell(billions) + ["tỷ"] + (_below_billion(rest, True) if rest else [])


def amount_in_words(value) -> str:
    """Vietnamese reading of a whole VND amount: 1250000 -> "Một triệu hai trăm năm mươi
    nghìn đồng". Non-integer or negative input is rejected rather than misread."""
    try:
        amount = Decimal(str(value))
    except InvalidOperation:
        raise ValueError("Amount must be a number") from None
    if amount < 0 or amount != amount.to_integral_value():
        raise ValueError("Amount must be a whole, non-negative VND value")
    text = " ".join(_spell(int(amount))) + " đồng"
    return text[0].upper() + text[1:]


def document_rows(document):
    """Title, labelled metadata and line rows of a ``Document`` JSON projection."""
    title = f"{TITLES[document['kind']]} {document['code']}"
    metadata = [
        ("Trạng thái", STATUSES[document["status"]]),
        ("Ngày chứng từ", document["businessDate"]),
    ]
    if document.get("agencyName"):
        agency = document["agencyName"]
        if document.get("agencyCode"):
            agency = f"{agency} ({document['agencyCode']})"
        metadata.append(("Đại lý", agency))
    if document.get("receiptType"):
        metadata.append(("Hình thức thu", RECEIPT_TYPES[document["receiptType"]]))
    metadata.append(("Tổng tiền (VNĐ)", number(document["totalAmount"])))
    if document["kind"] == "PAYMENT_RECEIPT":
        metadata.append(("Số tiền bằng chữ", amount_in_words(document["totalAmount"])))
    if document.get("note"):
        metadata.append(("Ghi chú", document["note"]))
    if document.get("createdByName"):
        metadata.append(("Người lập", document["createdByName"]))
    if document.get("postedByName"):
        metadata.append(("Người ghi sổ", document["postedByName"]))
    if document.get("replaces"):
        metadata.append(("Thay thế cho", document["replaces"]["code"]))
    if document.get("replacedBy"):
        metadata.append(("Đã được thay bằng", document["replacedBy"]["code"]))
    if document["status"] == "CANCELLED":
        if document.get("cancelledByName"):
            metadata.append(("Người hủy", document["cancelledByName"]))
        metadata.append(("Lý do hủy", document.get("cancelReason") or ""))
    rows = [
        [
            line["lineNo"],
            line["productName"],
            line["unitName"],
            number(line["quantity"]),
            number(line["unitPrice"]),
            number(line["lineAmount"]),
        ]
        for line in document.get("lines") or []
    ]
    return title, metadata, rows


def render_html(document) -> bytes:
    title, metadata, rows = document_rows(document)
    details = html_metadata(metadata)
    table = ""
    if document["kind"] != "PAYMENT_RECEIPT":
        header = "".join(f"<th>{escape(value)}</th>" for value in HEADINGS)
        cells = "".join(
            "<tr>" + "".join(f"<td>{escape(str(value))}</td>" for value in row) + "</tr>"
            for row in rows
        )
        table = (
            '<table class="lines"><colgroup><col style="width:6%"><col style="width:32%">'
            '<col style="width:9%"><col style="width:13%"><col style="width:19%">'
            f'<col style="width:21%"></colgroup><thead><tr>{header}</tr></thead>'
            f"<tbody>{cells}</tbody></table>"
        )
    roles = SIGNATURES if document["kind"] == "PAYMENT_RECEIPT" else GOODS_SIGNATURES
    signatures = (
        '<section class="signatures">'
        + "".join(
            f"<div><strong>{escape(role)}</strong><p>{escape(SIGNATURE_HINT)}</p>"
            '<div class="signature-line"></div></div>'
            for role in roles
        )
        + "</section>"
    )
    return html_page(title, details + table + signatures)


def html_metadata(metadata) -> str:
    return (
        '<dl class="metadata">'
        + "".join(
            f'<div class="{"amount" if "(VNĐ)" in key else ""}">'
            f"<dt>{escape(key)}</dt><dd>{escape(str(value))}</dd></div>"
            for key, value in metadata
        )
        + "</dl>"
    )


def html_page(title, body) -> bytes:
    """Self-contained print HTML with only package-owned image/font bytes."""
    logo = b64encode(LOGO_PATH.read_bytes()).decode("ascii")
    font = b64encode(FONT_PATH.read_bytes()).decode("ascii")
    return (
        f'<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>{escape(title)}</title>'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f"<style>@font-face{{font-family:Agentra;src:url(data:font/ttf;base64,{font})}}"
        "*{box-sizing:border-box}body{font-family:Agentra,sans-serif;color:#24332b;"
        "font-size:13px;line-height:1.6;max-width:820px;margin:32px auto;padding:32px;"
        "overflow-wrap:anywhere;background:#fff}.brand{display:flex;align-items:center;"
        "gap:24px;padding:16px;background:#f3f6f3;border-bottom:1px solid #244b34}"
        ".brand img{width:100px;height:auto}.brand p{font-size:12px;color:#647168;margin:0}"
        "h1{font-size:25px;line-height:1.3;font-weight:500;margin:8px 0;color:#244b34}"
        ".metadata{margin:24px 0}.metadata>div{display:grid;grid-template-columns:155px 1fr;"
        "padding:7px 10px;border-bottom:1px solid #d5ded6;gap:12px}dt{color:#647168}"
        "dd{margin:0;white-space:pre-wrap}.amount{background:#f3f6f3}.amount dd{font-size:19px;"
        "color:#244b34}table{border-collapse:collapse;width:100%;table-layout:fixed}"
        "td,th{padding:9px 7px;vertical-align:top;border-bottom:1px solid #d5ded6}"
        "th{background:#f3f6f3;color:#244b34;text-align:left;font-weight:500}"
        ".lines td:nth-child(n+4),.lines th:nth-child(n+4){text-align:right}"
        ".lines td:first-child,.lines th:first-child{text-align:center}"
        "tbody tr:nth-child(even){background:#f9faf9}.signatures{display:flex;gap:24px;"
        "margin:32px 0 12px;text-align:center;break-inside:avoid}.signatures>div{flex:1}"
        ".signatures p{font-size:11px;color:#647168;margin:4px 0}.signature-line{height:80px;"
        "border-bottom:1px solid #d5ded6}.qr{text-align:center;margin:20px 0;break-inside:avoid}"
        ".qr svg{background:white}.qr figcaption{font-size:12px;color:#647168}"
        ".link{text-align:center}.note{border-top:1px solid #d5ded6;padding-top:12px;"
        "font-size:12px;color:#647168}footer{border-top:1px solid #d5ded6;margin-top:28px;"
        "padding-top:10px;font-size:10px;color:#647168}"
        "@page{size:A4;margin:14mm 12mm}@media print{body{max-width:none;margin:0;padding:0}"
        "thead{display:table-header-group}tr{break-inside:avoid}.brand{print-color-adjust:exact}"
        ".link{display:none}}@media screen and (max-width:560px){body{padding:16px;margin:0}"
        ".brand{gap:12px;padding:12px}.brand img{width:70px}h1{font-size:20px}"
        ".metadata>div{grid-template-columns:110px 1fr}.signatures{gap:12px}}"
        '</style></head><body><header class="brand">'
        f'<img src="data:image/png;base64,{logo}" alt="Agentra">'
        f"<div><h1>{escape(title)}</h1></div></header>"
        f"<main>{body}</main><footer>Agentra · {escape(title)}</footer></body></html>"
    ).encode()


def register_font() -> None:
    with FONT_LOCK:
        if FONT not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont(FONT, str(FONT_PATH)))


def running_header(canvas, document, title) -> None:
    """Quiet running identity above the content frame, on every continuation page."""
    top = document.pagesize[1]
    canvas.saveState()
    canvas.drawImage(str(ICON_PATH), document.leftMargin, top - 35, 13, 13, mask="auto")
    canvas.setFont(FONT, 8.5)
    canvas.setFillColor(ACCENT)
    text = f"Agentra · {title}"
    available = document.width - 18
    while pdfmetrics.stringWidth(text, FONT, 8.5) > available:
        text = text[:-2] + "…"
    canvas.drawString(document.leftMargin + 18, top - 31, text)
    canvas.setStrokeColor(RULE)
    canvas.setLineWidth(0.5)
    canvas.line(
        document.leftMargin, top - 39, document.pagesize[0] - document.rightMargin, top - 39
    )
    canvas.setStrokeColor(ACCENT)
    canvas.setLineWidth(2)
    canvas.line(document.leftMargin, top - 39, document.leftMargin + 52, top - 39)
    canvas.restoreState()


def page_footer(canvas, left, total) -> None:
    width = canvas._pagesize[0]
    canvas.saveState()
    canvas.setFillColor(STRIPE)
    canvas.rect(PAGE_MARGIN, 14, width - 2 * PAGE_MARGIN, 16, fill=1, stroke=0)
    canvas.setStrokeColor(ACCENT)
    canvas.setLineWidth(0.5)
    canvas.line(PAGE_MARGIN, 30, width - PAGE_MARGIN, 30)
    canvas.setFont(FONT, 8)
    canvas.setFillColor(MUTED)
    available = width - 2 * PAGE_MARGIN - 120
    while pdfmetrics.stringWidth(left, FONT, 8) > available:
        left = left[:-2] + "…"
    canvas.drawString(PAGE_MARGIN + 5, 20, left)
    canvas.drawRightString(
        width - PAGE_MARGIN - 5, 20, f"Agentra · Trang {canvas.getPageNumber()}/{total}"
    )
    canvas.restoreState()


def numbered_canvas(left):
    """Defer page emission so both portrait documents and reports have page totals."""

    class NumberedCanvas(Canvas):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self._pages = []

        def showPage(self):  # noqa: N802 - ReportLab API name
            self._pages.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            total = len(self._pages)
            for state in self._pages:
                self.__dict__.update(state)
                page_footer(self, left, total)
                Canvas.showPage(self)
            Canvas.save(self)

    return NumberedCanvas


def pdf_banner(title, style, width):
    heading = ParagraphStyle(
        "DocumentHeading", parent=style, fontSize=19, leading=25, textColor=ACCENT
    )
    banner = Table(
        [
            [
                Image(str(LOGO_PATH), width=82, height=82 * 234 / 320),
                [
                    Paragraph(escape(title), heading),
                ],
            ]
        ],
        colWidths=[106, width - 106],
        hAlign="LEFT",
    )
    banner.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), STRIPE),
                ("LINEBEFORE", (0, 0), (0, 0), 5, ACCENT),
                ("LINEBELOW", (0, 0), (-1, -1), 2, colors.HexColor("#d4873b")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, -1), 12),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
            ]
        )
    )
    return banner


def pdf_metadata(metadata, style, width):
    label = ParagraphStyle("DocumentLabel", parent=style, fontSize=8, textColor=MUTED)
    amount = ParagraphStyle(
        "DocumentAmount", parent=style, fontSize=14, leading=20, textColor=ACCENT
    )
    data = [
        [
            Paragraph(escape(key), label),
            Paragraph(
                escape(str(value)).replace("\n", "<br/>"), amount if "(VNĐ)" in key else style
            ),
        ]
        for key, value in metadata
    ]
    table = LongTable(data, colWidths=[124, width - 124], hAlign="LEFT", splitInRow=1)
    commands = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, -1), 0.3, RULE),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    commands.extend(
        ("BACKGROUND", (0, i), (-1, i), STRIPE)
        for i, (key, _) in enumerate(metadata)
        if "(VNĐ)" in key
    )
    for index, (key, value) in enumerate(metadata):
        if key == "Trạng thái":
            cancelled = (
                "CANCELLED" in str(value)
                or "KHÔNG THÀNH" in str(value)
                or "HẾT HẠN" in str(value)
                or "QUÁ HẠN" in str(value)
            )
            commands.append(
                (
                    "BACKGROUND",
                    (0, index),
                    (-1, index),
                    colors.HexColor("#f8eaea" if cancelled else "#e8f1ec"),
                )
            )
    table.setStyle(TableStyle(commands))
    return table


def render_pdf(document) -> bytes:
    register_font()
    output = BytesIO()
    title, metadata, rows = document_rows(document)
    style = ParagraphStyle(
        "Agentra", fontName=FONT, fontSize=9, leading=14, textColor=INK, splitLongWords=True
    )
    width = A4[0] - 2 * PAGE_MARGIN
    story = [pdf_banner(title, style, width), Spacer(1, 16), pdf_metadata(metadata, style, width)]
    if document["kind"] != "PAYMENT_RECEIPT":
        story.append(Spacer(1, 14))
        right = ParagraphStyle("DocumentNumber", parent=style, alignment=2)
        centred = ParagraphStyle("DocumentIndex", parent=style, alignment=1)
        head = ParagraphStyle("DocumentTableHead", parent=style, fontSize=8, textColor=colors.white)
        data = [
            [
                Paragraph(
                    value, ParagraphStyle(f"Head{i}", parent=head, alignment=2 if i > 2 else 0)
                )
                for i, value in enumerate(HEADINGS)
            ]
        ]
        for row in rows:
            chunks = []
            for value in row[1:]:
                text, parts = str(value), []
                while text:
                    end = min(120, len(text))
                    newline = text.find("\n", 0, end)
                    if newline >= 0:
                        end = newline + 1
                    elif end < len(text):
                        boundary = text.rfind(" ", 0, end)
                        if boundary > 0:
                            end = boundary + 1
                    parts.append(text[:end])
                    text = text[end:]
                chunks.append(parts or [""])
            for part, values in enumerate(zip_longest(*chunks, fillvalue=""), 1):
                continuation = row[0] if part == 1 else f"{row[0]}.{part}"
                data.append(
                    [
                        Paragraph(
                            escape(str(value)).replace("\n", "<br/>"),
                            right if i > 2 else centred if i == 0 else style,
                        )
                        for i, value in enumerate([continuation, *values])
                    ]
                )
        table = LongTable(
            data,
            colWidths=[30, 160, 40, 65, 95, width - 390],
            repeatRows=1,
            hAlign="LEFT",
            splitInRow=0,
        )
        table.setStyle(
            TableStyle(
                [
                    ("LINEBELOW", (0, 0), (-1, 0), 0.7, ACCENT),
                    ("LINEBELOW", (0, 1), (-1, -1), 0.3, RULE),
                    ("BACKGROUND", (0, 0), (-1, 0), ACCENT),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, STRIPE]),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 7),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ]
            )
        )
        story.append(table)
        total = Table(
            [
                [
                    Paragraph("Tổng tiền (VNĐ)", style),
                    Paragraph(number(document["totalAmount"]), right),
                ]
            ],
            colWidths=[width * 0.6, width * 0.4],
            hAlign="LEFT",
        )
        total.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), STRIPE),
                    ("LINEABOVE", (0, 0), (-1, 0), 1.2, ACCENT),
                    ("TOPPADDING", (0, 0), (-1, -1), 8),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ]
            )
        )
        story.append(total)
    roles = SIGNATURES if document["kind"] == "PAYMENT_RECEIPT" else GOODS_SIGNATURES
    centred = ParagraphStyle("Signature", parent=style, alignment=1)
    hint = ParagraphStyle("SignatureHint", parent=centred, fontSize=8, textColor=MUTED)
    signatures = Table(
        [
            [
                [Paragraph(escape(role), centred), Paragraph(escape(SIGNATURE_HINT), hint)]
                for role in roles
            ]
        ],
        colWidths=[width / len(roles)] * len(roles),
        rowHeights=[100],
        hAlign="LEFT",
    )
    signatures.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 14),
                ("LINEBELOW", (0, 0), (-1, -1), 0.3, RULE),
            ]
        )
    )
    story.extend([Spacer(1, 16), signatures])
    SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=PAGE_MARGIN,
        leftMargin=PAGE_MARGIN,
        topMargin=TOP_MARGIN,
        bottomMargin=PAGE_MARGIN + 8,
        title=title,
        author="Agentra",
    ).build(
        story,
        onLaterPages=lambda canvas, doc: running_header(canvas, doc, title),
        canvasmaker=numbered_canvas(title),
    )
    return output.getvalue()


def print_document(document, accept):
    """Return (content, media type, headers) for a ``Document`` JSON projection."""
    media = negotiate(accept)
    pdf = media == "application/pdf"
    content = render_pdf(document) if pdf else render_html(document)
    fallback = f"{document['code']}.{'pdf' if pdf else 'html'}"
    filename = "chứng-từ-" + fallback
    headers = {
        "Content-Disposition": (
            f"inline; filename=\"{fallback}\"; filename*=UTF-8''{quote(filename)}"
        ),
        "Vary": "Accept",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    }
    return content, media, headers
