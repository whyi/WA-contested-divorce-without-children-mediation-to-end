import unittest
import io

from olefile import OleFileIO

from app.documents import DocumentExtractionError, extract_document
from app.validation import UploadValidationError, legacy_word_requires_password, validate_upload
from test_documents import create_docx, create_legacy_doc, create_rtf_doc


class UploadValidationErrorTests(unittest.TestCase):
    def test_doc_accepts_rtf_without_attempting_ole_password_detection(self) -> None:
        content = create_rtf_doc()
        validate_upload("court-form.DOC", content, "doc", len(content))
        self.assertFalse(legacy_word_requires_password(content))

    def test_doc_requires_a_word_ole_stream_not_a_renamed_pdf_docx_or_other_ole_file(self) -> None:
        valid = create_legacy_doc()
        validate_upload("case.DOC", valid, "doc", len(valid))
        invalid_ole = valid.replace("WordDocument".encode("utf-16le"), "NotAWordFile".encode("utf-16le"))
        for content in (b"%PDF-1.7", create_docx(), b"broken", br"{\rtfoo}", invalid_ole):
            with self.subTest(size=len(content)), self.assertRaises(UploadValidationError):
                validate_upload("case.doc", content, "doc", 2 * 1024 * 1024)

    def test_password_flag_is_reported_without_invoking_office(self) -> None:
        modified = io.BytesIO(create_legacy_doc())
        with OleFileIO(modified, write_mode=True) as document:
            stream = bytearray(document.openstream("WordDocument").read())
            flags = int.from_bytes(stream[10:12], "little") | 0x0100
            stream[10:12] = flags.to_bytes(2, "little")
            document.write_stream("WordDocument", bytes(stream))
        protected = modified.getvalue()
        self.assertTrue(legacy_word_requires_password(protected))
        with self.assertRaises(DocumentExtractionError) as raised:
            extract_document(protected, "doc")
        self.assertEqual(raised.exception.error_code, "password_protected")

    def test_invalid_uploads_have_stable_safe_error_codes(self) -> None:
        cases = (
            ("empty.pdf", b"", "pdf", 1024, "empty_file"),
            ("large.pdf", b"%PDF-1.7", "pdf", 1, "file_too_large"),
            ("wrong.docx", b"%PDF-1.7", "pdf", 1024, "unsupported_file"),
            ("broken.docx", b"not a zip file", "docx", 1024, "unreadable_file"),
        )

        for filename, content, expected_type, max_bytes, error_code in cases:
            with self.subTest(error_code=error_code):
                with self.assertRaises(UploadValidationError) as raised:
                    validate_upload(filename, content, expected_type, max_bytes)

                self.assertEqual(raised.exception.error_code, error_code)


if __name__ == "__main__":
    unittest.main()
