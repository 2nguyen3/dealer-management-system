import re
from copy import deepcopy
from datetime import timedelta
from io import BytesIO
from zipfile import ZipFile

import pytest
from pypdf import PdfReader
from reportlab.graphics.charts.barcharts import HorizontalBarChart, VerticalBarChart
from reportlab.graphics.shapes import Drawing
from reportlab.lib.pagesizes import A4, landscape
from reportlab.platypus import Flowable, LongTable, SimpleDocTemplate

from app.core.exceptions import ApiError
from app.modules.document_history.printing import FONT_PATH
from app.modules.reports import exporting as exports
from app.modules.reports.service import REPORTS
from tests.document_history.test_printing import assert_pdf_text_within_page
from tests.reports.test_schemas import END, START, example_row
from tests.reports.test_service import service_with_rows

HEADINGS = {
    "sales": ("Báo cáo doanh số tháng", "Tỷ lệ (%)", "306000"),
    "debt": ("Báo cáo công nợ tháng", "Nợ đầu kỳ", "-48000"),
    "inventory": ("Báo cáo tồn kho", "Tồn cuối kỳ", "99.5"),
    "product-sales": ("Báo cáo doanh số theo mặt hàng", "SL bán", "30600"),
    "collections": ("Báo cáo thu tiền", "Chuyển khoản", "150000"),
}


def dataset(kind, count=3):
    rows = [example_row(kind, str(index)) for index in range(1, count + 1)]
    if kind == "collections":
        for index, row in enumerate(rows):
            row["businessDate"] = (START + timedelta(days=index)).isoformat()
    end = START + timedelta(days=count) if kind == "collections" and count > 31 else END
    return service_with_rows(kind, rows).read(kind, START, end, export=True)


def xlsx_strings(content):
    with ZipFile(BytesIO(content)) as archive:
        names = archive.namelist()
        strings = archive.read("xl/sharedStrings.xml").decode("utf-8")
        workbook = archive.read("xl/workbook.xml").decode("utf-8")
    return names, strings, re.findall(r'<sheet name="([^"]+)"', workbook)


def pdf_text(content):
    return "".join(page.extract_text() for page in PdfReader(BytesIO(content)).pages)


@pytest.mark.parametrize(
    ("accept", "expected"),
    [
        (None, exports.JSON_MEDIA),
        ("", exports.JSON_MEDIA),
        ("*/*", exports.JSON_MEDIA),
        ("application/pdf", exports.PDF_MEDIA),
        (exports.XLSX_MEDIA, exports.XLSX_MEDIA),
        ("application/json;q=0.5, application/pdf", exports.PDF_MEDIA),
        ("application/*;q=0.9, application/pdf;q=0", exports.JSON_MEDIA),
        ("application/pdf;q=1.000", exports.PDF_MEDIA),
    ],
)
def test_negotiate_report_media(accept, expected):
    assert exports.negotiate_report_media(accept) == expected


@pytest.mark.parametrize(
    "accept",
    ["text/html", "application/pdf;q=0", "application/pdf;q=2", "application/pdf;q=0.5;q=0.6"],
)
def test_negotiation_rejects_unacceptable_or_malformed(accept):
    with pytest.raises(ApiError) as error:
        exports.negotiate_report_media(accept)
    assert (error.value.status, error.value.code) == (406, "NOT_ACCEPTABLE")


@pytest.mark.parametrize("kind", REPORTS)
def test_xlsx_contains_title_headings_and_exact_values(kind):
    content, media, headers = exports.render_report(dataset(kind), exports.XLSX_MEDIA)
    assert media == exports.XLSX_MEDIA
    assert headers["Content-Disposition"].startswith(f'attachment; filename="report-{kind}.xlsx"')
    assert headers["Cache-Control"] == "no-store" and headers["Vary"] == "Accept"
    names, strings, sheets = xlsx_strings(content)
    assert any(name.startswith("xl/charts/") for name in names)
    title, heading, value = HEADINGS[kind]
    assert title in strings and heading in strings and value in strings
    expected = ["Metadata 1", "Rows 1", "Tổng quan"]
    if REPORTS[kind].totals is not None:
        expected.insert(2, "Totals 1")
    assert sheets == expected


@pytest.mark.parametrize("kind", REPORTS)
def test_pdf_contains_title_headings_and_exact_values(kind):
    content, media, headers = exports.render_report(dataset(kind), exports.PDF_MEDIA)
    assert media == exports.PDF_MEDIA and content.startswith(b"%PDF")
    assert 'filename="report-' + kind + '.pdf"' in headers["Content-Disposition"]
    text = pdf_text(content)
    title, heading, value = HEADINGS[kind]
    assert title in text and heading in text and value in text
    assert "Kỳ báo cáo: 01/10/2026 – 31/10/2026" in text
    assert "Toàn bộ kết quả · Chứng từ đã ghi sổ" in text
    assert "Ghi chú" not in text and "không làm tròn" not in text


@pytest.mark.parametrize("kind", REPORTS)
@pytest.mark.parametrize("media", [exports.XLSX_MEDIA, exports.PDF_MEDIA])
def test_empty_reports_render(kind, media):
    content, chosen, _ = exports.render_report(dataset(kind, 0), media)
    assert chosen == media and content
    if media == exports.PDF_MEDIA:
        assert exports.EMPTY_NOTE in pdf_text(content)


def test_collections_charts_use_dates_and_three_receipt_types():
    data = dataset("collections")
    top, total = exports._chart_rows(data, ("cashAmount", "bankTransferAmount", "onlineAmount"))
    assert total == 3 and top[0][0] == "01/10/2026"
    assert [str(value) for value in top[0][1]] == ["100000", "50000", "0"]
    kpis = dict(exports._kpis(data))
    assert kpis["Tổng tiền thu (VND)"] == 450000 and len(kpis) == 4
    assert "6 phiếu thu · Toàn bộ kết quả" in pdf_text(exports.render_pdf(data))


def test_sales_kpis_and_filter_line():
    data = service_with_rows("sales", [example_row("sales")], company=408000).read(
        "sales", START, END, filters={"agencyId": "1"}, export=True
    )
    assert data["filters"] == {"agencyId": "1"}
    assert exports._filter_line(data["filters"]) == "Bộ lọc: Đại lý (ID) = 1"
    kpis = dict(exports._kpis(data))
    assert kpis["Doanh số toàn công ty (VND)"] == 408000
    assert exports._filter_line({"receiptType": "CASH"}) == "Bộ lọc: Hình thức thu = CASH"


def test_render_report_rejects_json_and_unknown_kind():
    with pytest.raises(ValueError, match="caller"):
        exports.render_report(dataset("sales"), exports.JSON_MEDIA)
    with pytest.raises(ValueError, match="kind"):
        exports.render_report(dataset("sales") | {"kind": "cash-and-credit"}, exports.PDF_MEDIA)


def test_exact_text_and_float_rejection():
    assert exports._text(None) == "" and exports._grouped(exports._number("-1234567.5")) == (
        "-1.234.567,5"
    )
    with pytest.raises(ValueError):
        exports._text(1.5)


def test_font_registration_is_idempotent():
    exports.register_font()
    exports.register_font()
    assert FONT_PATH.is_file()


@pytest.mark.parametrize("kind", REPORTS)
def test_pdf_brand_page_totals_and_exact_dataset_are_preserved(kind):
    data = dataset(kind)
    original = deepcopy(data)
    reader = PdfReader(BytesIO(exports.render_pdf(data)))
    text = " ".join(page.extract_text() for page in reader.pages)
    assert "Agentra" in text
    assert "Hệ thống quản lý phân phối" not in text
    for row in data["rows"]:
        assert all(str(row[key]) in text for key, _ in data["columns"])
    assert all(str(value) in text for value in (data["totals"] or {}).values())
    assert any(image.image.size == (320, 234) for image in reader.pages[0].images)
    for index, page in enumerate(reader.pages, 1):
        assert f"Agentra · Trang {index}/{len(reader.pages)}" in page.extract_text()
        assert_pdf_text_within_page(page)
    assert data == original


def test_long_report_repeats_brand_and_column_headings_without_overflow():
    reader = PdfReader(BytesIO(exports.render_pdf(dataset("sales", 120))))
    assert len(reader.pages) > 2
    for index, page in enumerate(reader.pages, 1):
        text = page.extract_text()
        if index > 1:
            assert "Agentra · Báo cáo doanh số tháng" in text
        assert f"Trang {index}/{len(reader.pages)}" in text
        assert_pdf_text_within_page(page)
    assert "DL-120" in " ".join(page.extract_text() for page in reader.pages)


def test_plural_filter_labels_display_all_ids_without_queries_or_changed_data():
    data = dataset("debt")
    data["filters"] = {
        "agencyIds": [str(9000000000000000000 + i) for i in range(50)],
        "typeIds": [1, 4],
        "wardIds": [26740, 26800],
    }
    original = deepcopy(data)
    reader = PdfReader(BytesIO(exports.render_pdf(data)))
    text = " ".join(page.extract_text() for page in reader.pages)
    assert "Đại lý (ID) = " in text and "Loại đại lý (ID) = 1, 4" in text
    assert "Phường/xã (ID) = 26740, 26800" in text
    assert all(value in text for value in data["filters"]["agencyIds"])
    assert data == original
    for page in reader.pages:
        assert_pdf_text_within_page(page)


@pytest.mark.parametrize(
    "kind,keys",
    [
        (
            "sales",
            ["Doanh số (VND)", "Doanh số toàn công ty (VND)", "Tỷ trọng (%)", "Số phiếu xuất"],
        ),
        ("debt", ["Nợ đầu kỳ (VND)", "Phát sinh nợ (VND)", "Đã thu (VND)", "Nợ cuối kỳ (VND)"]),
        ("inventory", ["Mặt hàng", "Có nhập/xuất", "Có xuất bán", "Hết tồn cuối kỳ"]),
        (
            "product-sales",
            [
                "Doanh số (VND)",
                "Tổng doanh số (VND)",
                "Tỷ trọng (%)",
                "Mặt hàng có giao dịch",
                "Lượt xuất",
            ],
        ),
        (
            "collections",
            ["Tổng tiền thu (VND)", "Tiền mặt (VND)", "Chuyển khoản (VND)", "Trực tuyến (VND)"],
        ),
    ],
)
def test_kpi_meanings_and_counts_match_report_visuals(kind, keys):
    assert [label for label, _ in exports._kpis(dataset(kind))] == keys
    assert [label for label, _ in exports._kpis(dataset(kind, 0))] == keys


def test_whole_filter_inventory_counts_never_sum_mixed_product_units():
    data = dataset("inventory")
    data["rows"][0].update(receiptQuantity="0", issueQuantity="0", closingStock="0", unitName="Kg")
    data["rows"][1].update(
        receiptQuantity="0", issueQuantity="0.25", closingStock="-0.5", unitName="Thùng"
    )
    data["rows"][2].update(
        receiptQuantity="2", issueQuantity="0", closingStock="2", unitName="Chai"
    )
    assert list(dict(exports._kpis(data)).values()) == [3, 2, 1, 2]
    text = pdf_text(exports.render_pdf(data))
    assert "Toàn bộ kết quả" in text and "Đơn vị từng mặt hàng" in text
    assert "Doanh số toàn công ty" not in text


def test_product_sales_share_uses_all_product_denominator_and_row_issue_sum():
    data = dataset("product-sales")
    data["totals"]["salesAmount"] = "30600"
    data["totals"]["allProductsSalesAmount"] = "122400"
    data["totals"]["numberOfIssues"] = 1
    kpis = dict(exports._kpis(data))
    assert kpis["Tỷ trọng (%)"] == 25
    assert kpis["Mặt hàng có giao dịch"] == 3 and kpis["Lượt xuất"] == 6
    data["totals"]["allProductsSalesAmount"] = "0"
    assert dict(exports._kpis(data))["Tỷ trọng (%)"] is None
    assert exports.render_pdf(data) and exports.render_xlsx(data)


@pytest.mark.parametrize("kind", REPORTS)
def test_detail_helper_is_complete_self_contained_and_banner_free(kind):
    data = dataset(kind, 120)
    original = deepcopy(data)
    output = BytesIO()
    width = landscape(A4)[0] - 72
    story = exports.report_detail_story(data, width)
    assert story and all(isinstance(item, Flowable) for item in story)
    assert any(isinstance(item, LongTable) for item in story)
    assert not any(isinstance(item, Drawing) for item in story)
    SimpleDocTemplate(output, pagesize=landscape(A4), leftMargin=36, rightMargin=36).build(story)
    reader = PdfReader(BytesIO(output.getvalue()))
    text = " ".join(page.extract_text() for page in reader.pages)
    assert len(reader.pages) > 2
    assert all(str(data["rows"][-1][key]) in text for key, _ in data["columns"])
    for row in data["rows"]:
        assert all(str(row[key]) in text for key, _ in data["columns"])
    assert all(str(value) in text for value in (data["totals"] or {}).values())
    assert "Agentra" not in text and "Chỉ số chính" not in text and "Biểu đồ" not in text
    assert data["title"] not in text and "Ghi chú" not in text
    assert data == original


def test_detail_helper_repeats_identity_across_long_fields_and_column_partitions():
    data = dataset("inventory", 1)
    data["rows"][0]["productName"] = "LongFieldExact " * 500 + "LAST-NAME-SENTINEL"
    data["rows"][0]["unitName"] = "LongUnitExact\n" * 100 + "LAST-UNIT-SENTINEL"
    original = deepcopy(data)
    output = BytesIO()
    # Portrait-width appendix forces repeated identity across column partitions.
    story = exports.report_detail_story(data, 360)
    tables = [item for item in story if isinstance(item, LongTable)]
    assert len(tables) > 1
    assert all(table._cellvalues[0][1].getPlainText() == "Mã MH (ID)" for table in tables)
    SimpleDocTemplate(output, pagesize=A4, leftMargin=36, rightMargin=36).build(story)
    reader = PdfReader(BytesIO(output.getvalue()))
    text = "".join(page.extract_text() for page in reader.pages)
    compact = "".join(text.split())
    assert "LAST-NAME-SENTINEL" in compact and "LAST-UNIT-SENTINEL" in compact
    assert compact.count("LongFieldExact") == 500 and compact.count("LongUnitExact") == 100
    assert all("1" in page.extract_text() for page in reader.pages)
    assert data == original
    for page in reader.pages:
        assert_pdf_text_within_page(page)


def test_pdf_omits_technical_keys_but_xlsx_keeps_lossless_metadata():
    data = dataset("product-sales")
    text = pdf_text(exports.render_pdf(data))
    assert "allProductsSalesAmount" not in text and "numberOfIssues" not in text
    _, strings, _ = xlsx_strings(exports.render_xlsx(data))
    assert "allProductsSalesAmount" in strings
    assert "numberOfIssues" in xlsx_strings(exports.render_xlsx(dataset("sales")))[1]
    assert "POSTED documents by businessDate; drafts and cancelled excluded" in strings
    assert "XLSX: concatenate field Parts by Record; PDF: identity repeats" in strings


def test_chart_kinds_and_signed_flow_meanings_match_ui():
    exports.register_font()
    bars = exports._bar_drawing([("Agency", [exports.Decimal(10)])], ("salesAmount",), 240)
    assert isinstance(bars.contents[0], HorizontalBarChart)
    grouped = exports._grouped_drawing(
        [("MH-1", [exports.Decimal(3), exports.Decimal(1)])],
        ("receiptQuantity", "issueQuantity"),
        240,
    )
    assert isinstance(grouped.contents[0], VerticalBarChart)
    debt = dataset("debt")
    flow = exports._debt_flow_drawing(debt, 240)
    labels = [getattr(shape, "text", "") for shape in flow.contents]
    assert "Nợ đầu kỳ" in labels and "Đã thu" in labels
    assert "-144 N" in labels
    negative = dataset("debt", 1)
    negative["rows"][0]["closingDebt"] = "-48000"
    assert exports._chart_rows(negative, ("closingDebt",))[0][0][1] == [exports.Decimal(-48000)]


@pytest.mark.parametrize("kind", REPORTS)
def test_zero_measures_remain_finite_native_vector_charts(kind):
    data = dataset(kind)
    measures = {key for _, keys in exports.VISUALS[kind]["charts"] for key in keys}
    for row in data["rows"]:
        for key in measures | exports.MONEY_FIELDS:
            if key in row:
                row[key] = "0"
    if data["totals"]:
        data["totals"] = dict.fromkeys(data["totals"], "0")
    reader = PdfReader(BytesIO(exports.render_pdf(data)))
    assert "Toàn bộ kết quả" in " ".join(page.extract_text() for page in reader.pages)
    images = reader.pages[0].images
    assert len(images) == 1  # Existing brand logo only; charts are native PDF vectors.
    for page in reader.pages:
        assert_pdf_text_within_page(page)
