from pathlib import Path
import sys
import zipfile
from docx import Document
from openpyxl import Workbook, load_workbook

root = Path("tests/generated")
root.mkdir(parents=True, exist_ok=True)
if sys.argv[1] == "generate":
    d = Document()
    p = d.add_paragraph()
    p.add_run("Jean ")
    p.add_run("Dupont")
    d.add_paragraph("jean@example.test")
    d.sections[0].header.paragraphs[0].text = "Jean Dupont"
    d.core_properties.author = "Jean Dupont"
    d.save(root / "input.docx")
    w = Workbook()
    w.active["A1"] = "Jean Dupont"
    w.active["B1"] = "jean@example.test"
    w.active["C1"] = "=1+2"
    hidden = w.create_sheet("Jean Dupont")
    hidden.sheet_state = "hidden"
    hidden["A1"] = "Jean Dupont"
    w.properties.creator = "Jean Dupont"
    w.save(root / "input.xlsx")
else:
    out = root / "output"
    d = Document(out / "Document_001.docx")
    assert "[MASQUÉ]" in "\n".join(p.text for p in d.paragraphs)
    w = load_workbook(out / "Document_002.xlsx")
    assert len(w.worksheets) == 2
    assert w.worksheets[0]["A1"].value == "[MASQUÉ]"
    assert w.worksheets[1]["A1"].value == "[MASQUÉ]"
    assert w.worksheets[0]["B1"].value == "[MASQUÉ]"
    assert w.worksheets[0]["C1"].data_type != "f"
    for path in out.iterdir():
        with zipfile.ZipFile(path) as z:
            assert z.testzip() is None
            for name in z.namelist():
                data = z.read(name)
                assert b"Jean Dupont" not in data, name
                assert b"jean@example.test" not in data, name
    print("DOCX et XLSX relus avec des bibliothèques indépendantes ; secrets de test absents des archives.")
