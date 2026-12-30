from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.shared.enums import DocumentType


class FileUpload(BaseModel):
    filename: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=240, pattern=r"^[^/\\\x00-\x1f\x7f]+$"
        ),
    ]
    data: Annotated[
        str, StringConstraints(min_length=1, max_length=4 * ((5 * 1024 * 1024 + 2) // 3))
    ]


class DocumentCreate(BaseModel):
    operation_key: (
        Annotated[str, StringConstraints(min_length=1, max_length=200, pattern=r"\S")] | None
    ) = None
    creation_key: (
        Annotated[str, StringConstraints(min_length=1, max_length=200, pattern=r"\S")] | None
    ) = None
    type: DocumentType
    requested: Literal["required", "optional"] | None = None
    provided: bool = False
    content: str | None = None
    meta: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _one_retry_key(self) -> DocumentCreate:
        if self.operation_key is not None and self.creation_key is not None:
            raise ValueError("supply operation_key or creation_key, not both")
        return self


class DocumentOperation(BaseModel):
    operation_key: str
    document_id: int
    job_id: str
    status: Literal["present", "deleted"]
    created_at: str


class DocumentUpdate(BaseModel):
    """Fields to change on an existing document."""

    type: DocumentType | None = None
    requested: Literal["required", "optional"] | None = None
    provided: bool | None = None
    content: str | None = None
    meta: dict[str, Any] | None = None
