import re
import unittest
from pathlib import Path

PAGE = (Path(__file__).parents[1] / "src" / "app" / "static" / "index.html").read_text(
    encoding="utf-8"
)


def _function_body(name: str) -> str:
    match = re.search(rf"(?:async )?function {name}\(", PAGE)
    assert match is not None, name
    start = PAGE.index(") {", match.end()) + 2
    depth = 0
    for index in range(start, len(PAGE)):
        if PAGE[index] == "{":
            depth += 1
        elif PAGE[index] == "}":
            depth -= 1
            if depth == 0:
                return PAGE[start : index + 1]
    raise AssertionError(f"{name} is not closed")


class DocumentsFirstScreenTests(unittest.TestCase):
    def test_information_gathering_has_no_file_input(self) -> None:
        self.assertNotRegex(PAGE, r'<input\b[^>]*type=["\']file["\']')
        self.assertNotIn('id="demo-file-input"', PAGE)
        self.assertNotIn('id="demo-files-next"', PAGE)
        self.assertNotIn('id="demo-documents-back"', PAGE)

    def test_the_previous_page_is_deleted_not_hidden(self) -> None:
        for element_id in ("materials-workflow", "materials-file-input", "materials-import",
                           "materials-back", "analysis-controls", "proposal-review",
                           "existing-offer-toggle", "existing-offer-continue"):
            self.assertNotIn(f'id="{element_id}"', PAGE)
        self.assertNotIn("Start with your case materials", PAGE)
        self.assertNotIn("function continueFromDocuments", PAGE)
        self.assertNotIn("function openAssetAnalysis", PAGE)

    def test_wizard_opens_with_manual_information_gathering(self) -> None:
        preparation = _function_body("showPreparation")
        self.assertIn("wizardDemoPage.hidden = false", preparation)
        self.assertIn("preparationView.append(wizardDemoPage)", preparation)
        self.assertNotIn("function applyExistingOfferGate", PAGE)


class DocumentsCaseDialogTests(unittest.TestCase):
    def test_documents_path_creates_the_case_without_the_offer_question(self) -> None:
        create = _function_body("enterGuidedWizard")
        self.assertIn('workflow_mode: "wizard"', create)
        self.assertNotIn("existing_offer", create)
        self.assertNotIn('data-start-mode="upload"', PAGE)
        self.assertNotIn("function createCaseFromDashboard", PAGE)

    def test_wizard_path_has_no_creation_interstitial(self) -> None:
        self.assertNotIn('id="case-create-offer-intake"', PAGE)
        self.assertNotIn('id="case-offer-question"', PAGE)
        self.assertNotIn("Before starting the guided path", PAGE)
        self.assertNotIn("Create case and start the wizard", PAGE)


if __name__ == "__main__":
    unittest.main()
