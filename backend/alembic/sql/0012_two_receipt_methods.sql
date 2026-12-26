-- Receipts keep the two methods the application offers: CASH and ONLINE (VNPAY).
-- Manual BANK_TRANSFER receipts become CASH; they have no VNPAY evidence, so they can
-- never be ONLINE. Amounts, dates, status, debt and actors do not change, and the audit
-- trigger stays on so audit_log keeps every previous value.
-- Posted/cancelled documents are immutable, so only their guard is paused, inside this
-- transaction, for this statement.
ALTER TABLE dms.document DISABLE TRIGGER a_guard;

UPDATE dms.document SET
  "receiptType" = 'CASH',
  note = CASE
    WHEN note ILIKE '%chuyển khoản%' THEN 'Thu tiền mặt'
    ELSE note
  END,
  "cancelReason" = CASE
    WHEN "cancelReason" ILIKE '%chuyển khoản%' THEN 'Tiền chưa về quỹ công ty, hủy chờ đối soát'
    ELSE "cancelReason"
  END
WHERE "receiptType" = 'BANK_TRANSFER';

ALTER TABLE dms.document ENABLE TRIGGER a_guard;

ALTER TABLE dms.document DROP CONSTRAINT "document_receiptType_check";
ALTER TABLE dms.document ADD CONSTRAINT "document_receiptType_check"
  CHECK ("receiptType" IN ('CASH', 'ONLINE'));
