import io
import shutil
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

import fitz
from docx import Document as WordDocument

from app.config import Settings
from app.documents import DocumentExtractionError, extract_document, extract_document_cover


def create_legacy_doc() -> bytes:
    return (Path(__file__).parent / "fixtures" / "legacy-word.doc").read_bytes()


def create_rtf_doc() -> bytes:
    return br"{\rtf1\ansi Fictional home purchase price: $500,000.\par Fictional mortgage: $200,000.}"


def create_pdf(page_texts: list[str], password: str | None = None) -> bytes:
    document = fitz.open()
    for text in page_texts:
        page = document.new_page()
        if text:
            page.insert_text((72, 72), text)
    options = {}
    if password is not None:
        options = {
            "encryption": fitz.PDF_ENCRYPT_AES_256,
            "owner_pw": "owner-password",
            "user_pw": password,
        }
    return document.tobytes(**options)


def create_docx() -> bytes:
    document = WordDocument()
    document.add_paragraph("Settlement proposal")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Asset"
    table.cell(0, 1).text = "Value"
    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


def create_malformed_docx() -> bytes:
    output = io.BytesIO()
    with ZipFile(output, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("word/document.xml", "<document")
    return output.getvalue()


class DocumentCoverTests(unittest.TestCase):
    def test_only_the_first_physical_pdf_page_is_read(self) -> None:
        result = extract_document_cover(create_pdf(["Petition cover", "Unrelated later parties"]), "pdf")
        self.assertIn("Petition cover", result.text)
        self.assertNotIn("later parties", result.text)
        self.assertEqual(result.page_count, 2)
        self.assertEqual([page.page_number for page in result.pages], [1])

    def test_word_cover_uses_rendered_first_page_without_a_word_page_limit(self) -> None:
        for extension, content in (("docx", create_docx()), ("doc", create_rtf_doc())):
            with self.subTest(extension=extension), patch(
                "app.documents.convert_doc_to_docx", return_value=create_docx(),
            ), patch("app.documents.convert_docx_to_pdf", return_value=create_pdf(["Word cover", "Later content"])):
                result = extract_document_cover(content, extension, Settings(max_pdf_pages=1))
                self.assertIn("Word cover", result.text)
                self.assertNotIn("Later content", result.text)
                self.assertEqual(result.pages[0].page_number, 1)

    def test_blank_encrypted_and_over_limit_covers_are_not_silently_accepted(self) -> None:
        blank = extract_document_cover(create_pdf([""]), "pdf")
        self.assertTrue(blank.needs_attention)
        self.assertEqual(blank.error_code, "ocr_required")
        for content, settings, code in (
            (create_pdf(["Hidden"], password="protected"), Settings(), "password_protected"),
            (create_pdf(["One", "Two"]), Settings(max_pdf_pages=1), "page_limit_exceeded"),
        ):
            with self.subTest(code=code), self.assertRaises(DocumentExtractionError) as raised:
                extract_document_cover(content, "pdf", settings)
            self.assertEqual(raised.exception.error_code, code)


class DocumentExtractionTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("libreoffice") or shutil.which("soffice"), "LibreOffice is required.")
    def test_rtf_distributed_as_doc_extracts_text_without_physical_page_numbers(self) -> None:
        result = extract_document(create_rtf_doc(), "doc")
        self.assertIn("Fictional home purchase price: $500,000.", result.text)
        self.assertIn("Fictional mortgage: $200,000.", result.text)
        self.assertFalse(result.needs_attention)
        self.assertIsNone(result.pages[0].page_number)

    @unittest.skipUnless(shutil.which("libreoffice") or shutil.which("soffice"), "LibreOffice is required.")
    def test_binary_doc_extracts_text_without_claiming_physical_page_numbers(self) -> None:
        result = extract_document(create_legacy_doc(), "doc")
        self.assertIn("Fictional home purchase price: $500,000.", result.text)
        self.assertFalse(result.needs_attention)
        self.assertEqual(len(result.pages), 1)
        self.assertIsNone(result.pages[0].page_number)

    def test_doc_converter_failures_have_actionable_codes(self) -> None:
        with patch("app.documents.shutil.which", return_value=None):
            with self.assertRaises(DocumentExtractionError) as raised:
                extract_document(create_legacy_doc(), "doc")
            self.assertEqual(raised.exception.error_code, "converter_unavailable")
        for failure, code in (
            (subprocess.TimeoutExpired("libreoffice", 2), "conversion_timeout"),
            (subprocess.CalledProcessError(1, "libreoffice"), "conversion_failed"),
        ):
            with self.subTest(code=code), patch("app.documents.shutil.which", return_value="/office"), patch(
                "app.documents.subprocess.run", side_effect=failure
            ), self.assertRaises(DocumentExtractionError) as raised:
                extract_document(create_legacy_doc(), "doc", Settings(conversion_timeout_seconds=2))
            self.assertEqual(raised.exception.error_code, code)

    def test_doc_conversion_without_output_is_not_success(self) -> None:
        with patch("app.documents.shutil.which", return_value="/office"), patch(
            "app.documents.subprocess.run"
        ), self.assertRaises(DocumentExtractionError) as raised:
            extract_document(create_legacy_doc(), "doc")
        self.assertEqual(raised.exception.error_code, "unreadable_file")

    def test_pdf_text_preserves_one_based_page_boundaries(self) -> None:
        result = extract_document(create_pdf(["First page", "Second page"]), "pdf")

        self.assertEqual(result.text, "First page\nSecond page")
        self.assertEqual(result.page_count, 2)
        self.assertEqual(
            [(page.page_number, page.text) for page in result.pages],
            [(1, "First page"), (2, "Second page")],
        )
        self.assertFalse(result.needs_attention)

    def test_pdf_with_a_page_without_selectable_text_needs_ocr(self) -> None:
        result = extract_document(create_pdf(["First page", ""]), "pdf")

        self.assertEqual(result.pages[0].text, "First page")
        self.assertEqual(result.pages[1].page_number, 2)
        self.assertTrue(result.needs_attention)
        self.assertEqual(result.error_code, "ocr_required")

    def test_password_protected_pdf_is_actionable_without_decryption(self) -> None:
        result = extract_document(create_pdf(["Private page"], "secret"), "pdf")

        self.assertTrue(result.needs_attention)
        self.assertEqual(result.error_code, "password_protected")
        self.assertEqual(result.pages, ())

    def test_default_page_limit_accepts_200_and_rejects_201_pages(self) -> None:
        accepted = extract_document(create_pdf(["page"] * 200), "pdf")
        self.assertEqual(accepted.page_count, 200)
        self.assertFalse(accepted.needs_attention)

        with self.assertRaises(DocumentExtractionError) as raised:
            extract_document(create_pdf(["page"] * 201), "pdf")
        self.assertEqual(raised.exception.error_code, "page_limit_exceeded")

    def test_pdf_page_limit_is_enforced_during_extraction(self) -> None:
        with self.assertRaisesRegex(DocumentExtractionError, "page limit"):
            extract_document(
                create_pdf(["First page", "Second page"]),
                "pdf",
                Settings(max_pdf_pages=1),
            )

    def test_docx_extraction_does_not_claim_physical_page_numbers(self) -> None:
        result = extract_document(create_docx(), "docx")

        self.assertIn("Settlement proposal", result.text)
        self.assertIn("Asset | Value", result.text)
        self.assertIsNone(result.pages[0].page_number)
        self.assertEqual(result.page_count, 1)

    def test_malformed_docx_is_actionable(self) -> None:
        with self.assertRaises(DocumentExtractionError) as raised:
            extract_document(create_malformed_docx(), "docx")

        self.assertEqual(raised.exception.error_code, "unreadable_file")


if __name__ == "__main__":
    unittest.main()
