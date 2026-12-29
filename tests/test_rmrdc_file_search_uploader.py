import csv
import importlib.util
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "upload_rmrdc_file_search.py"
SPEC = importlib.util.spec_from_file_location("rmrdc_file_search_uploader", SCRIPT)
UPLOADER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(UPLOADER)


class FileSearchUploaderTests(unittest.TestCase):
    def write_manifest(self, root, rows):
        manifest = root / "manifest.csv"
        with manifest.open("w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(
                file,
                fieldnames=["relative_path", "visibility", "sector", "doc_type", "year"],
            )
            writer.writeheader()
            writer.writerows(rows)
        return manifest

    def test_only_explicit_public_rows_are_indexed(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "cassava.pdf").write_bytes(b"%PDF-1.7")
            (root / "internal.pdf").write_bytes(b"%PDF-1.7")
            manifest = self.write_manifest(root, [
                {
                    "relative_path": "cassava.pdf",
                    "visibility": "public",
                    "sector": "Agriculture",
                    "doc_type": "Profile",
                    "year": "2024",
                },
                {
                    "relative_path": "internal.pdf",
                    "visibility": "staff",
                    "sector": "Finance",
                    "doc_type": "Financial model",
                    "year": "2024",
                },
            ])

            records = list(UPLOADER.read_public_manifest(manifest, root))

            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["path"].name, "cassava.pdf")
            self.assertEqual(records[0]["year"], 2024)

    def test_rejects_restricted_named_public_path(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            restricted = root / "equipment_quote.pdf"
            restricted.write_bytes(b"%PDF-1.7")
            manifest = self.write_manifest(root, [{
                "relative_path": restricted.name,
                "visibility": "public",
                "sector": "Manufacturing",
                "doc_type": "Report",
                "year": "2024",
            }])

            with self.assertRaisesRegex(ValueError, "restricted-looking path"):
                list(UPLOADER.read_public_manifest(manifest, root))

    def test_rejects_manifest_paths_outside_publication_folder(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            manifest = self.write_manifest(root, [{
                "relative_path": "../outside.pdf",
                "visibility": "public",
                "sector": "Agriculture",
                "doc_type": "Profile",
                "year": "2024",
            }])

            with self.assertRaisesRegex(ValueError, "outside the PDF folder"):
                list(UPLOADER.read_public_manifest(manifest, root))

    def test_upload_attaches_requested_metadata(self):
        with tempfile.TemporaryDirectory() as temporary:
            pdf = Path(temporary) / "cassava.pdf"
            pdf.write_bytes(b"%PDF-1.7")
            operation = SimpleNamespace(
                done=True,
                error=None,
                response=SimpleNamespace(document_name="fileSearchStores/rmrdc/documents/cassava"),
            )

            class FileSearchStores:
                def upload_to_file_search_store(self, **kwargs):
                    self.kwargs = kwargs
                    return operation

            class Operations:
                def get(self, value):
                    return value

            stores = FileSearchStores()
            client = SimpleNamespace(file_search_stores=stores, operations=Operations())
            result = UPLOADER.upload_pdf(client, "fileSearchStores/rmrdc", {
                "path": pdf,
                "sector": "Agriculture",
                "doc_type": "Profile",
                "year": 2024,
            })

            self.assertEqual(result, "fileSearchStores/rmrdc/documents/cassava")
            self.assertEqual(stores.kwargs["file_search_store_name"], "fileSearchStores/rmrdc")
            self.assertEqual(
                stores.kwargs["config"]["custom_metadata"],
                [
                    {"key": "sector", "string_value": "Agriculture"},
                    {"key": "doc_type", "string_value": "Profile"},
                    {"key": "year", "numeric_value": 2024},
                    {"key": "visibility", "string_value": "public"},
                    {"key": "outputType", "string_value": "Profile"},
                ],
            )


if __name__ == "__main__":
    unittest.main()
