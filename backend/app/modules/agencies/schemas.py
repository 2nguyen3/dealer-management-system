from typing import Annotated, Literal

from pydantic import Field, WithJsonSchema, field_validator

from app.common.catalogue import PatchModel
from app.common.schemas import (
    ApiModel,
    BusinessDate,
    CatalogId,
    Id,
    Instant,
    Money,
    NonEmptyText,
    Pagination,
    SignedMoney,
)
from app.modules.auth.schemas import EmailRequest, NonEmpty

Email = Annotated[NonEmpty, Field(pattern=r"^\S+@\S+$", json_schema_extra={"format": "email"})]
NullableText = Annotated[str | None, WithJsonSchema({"type": ["string", "null"]})]
NullableInstant = Annotated[
    Instant | None, WithJsonSchema({"type": ["string", "null"], "format": "date-time"})
]


class OptionalEmail(EmailRequest):
    """The agency email is optional: null or a blank string means no email."""

    email: Email | None = None

    @field_validator("email", mode="before")
    @classmethod
    def blank_email(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value


class AgencyCreate(OptionalEmail):
    name: NonEmptyText
    typeId: CatalogId
    wardId: CatalogId
    phone: NonEmptyText | None = None
    address: NullableText = None
    email: Email | None = None
    acceptedDate: BusinessDate


class AgencyUpdate(PatchModel, OptionalEmail):
    name: NonEmptyText = None
    typeId: CatalogId = None
    wardId: CatalogId = None
    phone: NonEmptyText | None = None
    address: NullableText = None
    email: Email | None = None
    acceptedDate: BusinessDate = None


class Reason(ApiModel):
    reason: NonEmptyText


class AgencyResponse(ApiModel):
    id: Id
    code: str = Field(pattern=r"^DL-[1-9][0-9]*$", json_schema_extra={"readOnly": True})
    name: str
    typeId: CatalogId
    typeName: str
    wardId: CatalogId
    wardName: str
    phone: NullableText
    address: NullableText
    email: Email | None
    acceptedDate: BusinessDate
    status: Literal["ACTIVE", "TERMINATED"]
    terminatedAt: NullableInstant
    terminationReason: NullableText
    createdBy: Id | None
    updatedBy: Id | None
    debt: SignedMoney = Field(
        json_schema_extra={"readOnly": True},
        description="Current agency debt; collections cannot make it negative.",
    )
    maxDebt: Money
    remainingCreditLimit: SignedMoney
    canDelete: bool = Field(json_schema_extra={"readOnly": True})
    createdAt: Instant = Field(json_schema_extra={"readOnly": True})
    updatedAt: Instant = Field(json_schema_extra={"readOnly": True})


class AgencyListResponse(ApiModel):
    items: list[AgencyResponse]
    pagination: Pagination


class DebtMovement(ApiModel):
    occurredAt: Instant
    documentId: Id
    documentCode: str
    kind: Literal["STOCK_ISSUE", "PAYMENT_RECEIPT"]
    event: Literal["POSTED", "REVERSED"]
    replacesCode: str | None
    change: SignedMoney
    balanceAfter: SignedMoney


class AgencyDebtHistory(ApiModel):
    currentDebt: SignedMoney
    items: list[DebtMovement]
    pagination: Pagination
