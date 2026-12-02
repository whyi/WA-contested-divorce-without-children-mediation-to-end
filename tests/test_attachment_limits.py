import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.dialects import postgresql
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.attachment_limits import (
    MAX_ATTACHMENT_BYTES,
    attachment_count,
    attachment_limit,
    enforce_attachment_quota,
)
from app.auth_routes import require_current_user
from app.config import Settings
from app.database import Base, get_db
from app.main import app
from app.services import Artifact, store_artifacts
from app.models import Case, CaseMembership, Document, DocumentCreditLedgerEntry, User


@compiles(JSONB, "sqlite")
def _jsonb_for_sqlite(_type, _compiler, **_kwargs) -> str:
    return "JSON"


PDF = b"%PDF-1.7\n"


class AttachmentLimitTests(unittest.TestCase):
    def setUp(self) -> None:
        self._defaults = []
        for table in Base.metadata.tables.values():
            for column in table.columns:
                default = column.server_default
                if default is not None and "::" in str(getattr(default, "arg", "")):
                    self._defaults.append((column, default))
                    column.server_default = None
        engine = create_engine(
            "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
        )
        Base.metadata.create_all(engine)
        self.db = Session(engine)
        self.user = User(email="owner@example.com", status="active")
        self.stranger = User(email="stranger@example.com", status="active")
        self.db.add_all([self.user, self.stranger])
        self.db.flush()
        self.case = Case(status="draft", metadata_json={})
        self.db.add(self.case)
        self.db.flush()
        self.db.add(CaseMembership(case_id=self.case.id, user_id=self.user.id, role="owner"))
        self.db.commit()

        self.stored: dict[str, bytes] = {}
        storage = Mock()
        self.storage = storage
        storage.put.side_effect = lambda key, content, media: self.stored.__setitem__(key, content)
        storage.delete_all_versions.side_effect = lambda key: self.stored.pop(key, None)
        settings = Settings(
            auth_enabled=True,
            auth_jwt_secret="materials-test-signing-secret-long-enough",
            case_data_enabled=True,
            case_materials_enabled=True,
            s3_kms_key_id="alias/test-case-materials",
            demo_mode_enabled=False,
        )
        for item in (
            patch("app.materials.get_settings", return_value=settings),
            patch("app.materials.storage", storage),
        ):
            item.start()
            self.addCleanup(item.stop)
        self.current_user = self.user
        app.dependency_overrides[require_current_user] = lambda: self.current_user

        def override_db():
            yield self.db

        app.dependency_overrides[get_db] = override_db
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.db.close()
        for column, default in self._defaults:
            column.server_default = default

    def fill(self, count: int) -> None:
        self.db.add_all(
            Document(
                case_id=self.case.id,
                object_key=f"{self.case.id}/{uuid4()}.pdf",
                extension="pdf",
                media_type="application/pdf",
                sha256="0" * 64,
                size_bytes=1,
            )
            for _ in range(count)
        )
        self.db.commit()

    def test_default_limit_is_ten_mebibytes(self) -> None:
        self.assertEqual(MAX_ATTACHMENT_BYTES, 10_485_760)
        self.assertEqual(Settings().max_upload_bytes, 10_485_760)

    def test_paid_quota_is_one_hundred(self) -> None:
        self.db.add(
            DocumentCreditLedgerEntry(
                user_id=self.user.id,
                case_id=self.case.id,
                idempotency_key="stripe-checkout:cs_test",
                source_type="package_purchase",
                source_reference="cs_test",
                delta=5,
                balance_after=5,
            )
        )
        self.db.add_all(
            Document(
                case_id=self.case.id,
                object_key=f"{self.case.id}/seed-{n}.pdf",
                extension="pdf",
                media_type="application/pdf",
                sha256="0" * 64,
                size_bytes=1,
            )
            for n in range(99)
        )
        self.db.commit()
        self.assertEqual(attachment_limit(self.db, self.case.id), 100)
        enforce_attachment_quota(self.db, self.case.id)
        self.fill(1)
        with self.assertRaises(HTTPException) as error:
            enforce_attachment_quota(self.db, self.case.id)
        self.assertEqual(error.exception.status_code, 409)
    def test_non_member_cannot_read_usage(self) -> None:
        self.current_user = self.stranger
        usage = self.client.get(f"/api/v1/materials/config?case_id={self.case.id}")
        self.assertEqual(usage.status_code, 404)
        self.assertEqual(attachment_count(self.db, self.case.id), 0)

    def test_quota_check_locks_case_row_before_counting(self) -> None:
        db = Mock()
        db.scalar.side_effect = [None, 0, None]
        enforce_attachment_quota(db, uuid4())
        statement = db.scalar.call_args_list[0].args[0]
        sql = str(statement.compile(dialect=postgresql.dialect()))
        self.assertIn("FOR UPDATE", sql)
        self.assertIn("cases", sql)

    def test_enforce_rejects_without_storing(self) -> None:
        self.fill(20)
        with self.assertRaises(HTTPException) as error:
            enforce_attachment_quota(self.db, self.case.id, 2)
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.db.scalar(select(func.count(Document.id))), 20)

    def test_case_document_routes_share_the_quota(self) -> None:
        storage = Mock()
        artifact = Artifact(PDF, "pdf", "application/pdf")
        for _ in range(19):
            store_artifacts(self.db, storage, self.case.id, [artifact])
        with self.assertRaises(HTTPException) as error:
            store_artifacts(self.db, storage, self.case.id, [artifact, artifact])
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(storage.put.call_count, 19)
        store_artifacts(self.db, storage, self.case.id, [artifact])
        self.assertEqual(attachment_count(self.db, self.case.id), 20)
