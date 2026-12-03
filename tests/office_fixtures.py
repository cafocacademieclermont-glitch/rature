from pathlib import Path
import sys
import zipfile
from docx import Document
from PIL import Image
from openpyxl.drawing.image import Image as ExcelImage
import fitz
from openpyxl import Workbook, load_workbook

root = Path("tests/generated")
root.mkdir(parents=True, exist_ok=True)
if sys.argv[1] == "generate":
    image = root / 'photo-fictive.png'
    Image.new('RGB', (80, 60), (230, 30, 60)).save(image)
    d = Document()
    p = d.add_paragraph()
    p.add_run("Jean ").bold = True
    p.add_run("Dupont")
    d.add_paragraph("jean@example.test")
    d.add_heading("Rapport annuel", level=1)
    d.add_paragraph("linkedin.com/in/profil-fictif")
    d.sections[0].header.paragraphs[0].text = "Jean Dupont"
    d.core_properties.author = "Jean Dupont"
    d.add_picture(str(image))
    d.save(root / "input.docx")
    w = Workbook()
    w.active["A1"] = "Jean Dupont"
    w.active["B1"] = "jean@example.test"
    w.active["C1"] = "=1+2"
    w.active["D1"] = 42.5
    w.active["E1"] = True
    w.active["F1"] = '="Jean Dupont"'
    w.active["G1"] = "00123"
    w.active["H1"] = "https://instagram.com/profil-fictif"
    w.active["I1"] = "Profil externe"
    w.active["I1"].hyperlink = "https://facebook.com/profil-fictif"
    hidden = w.create_sheet("Jean Dupont")
    hidden.sheet_state = "hidden"
    hidden["A1"] = "Jean Dupont"
    w.properties.creator = "Jean Dupont"
    w.active.add_image(ExcelImage(str(image)), 'J2')
    w.save(root / "input.xlsx")
    pdf = fitz.open()
    for i in range(2):
        page = pdf.new_page()
        page.insert_text((50, 50), 'Jean Dupont - Texte public a conserver')
        page.insert_text((50, 70), 'https://linkedin.com/in/profil-fictif')
        page.insert_link({'kind': fitz.LINK_URI, 'from': fitz.Rect(50, 40, 100, 55), 'uri': 'https://instagram.com/profil-fictif'})
        page.insert_image(fitz.Rect(50, 90, 130, 150), filename=str(image))
        page.insert_image(fitz.Rect(200, 200, 205, 205), filename=str(image))
    pdf.save(root / 'input.pdf')
    pdf.close()
else:
    out = root / "output"
    d = Document(out / "Document_001.docx")
    assert "[MASQUÉ]" in "\n".join(p.text for p in d.paragraphs)
    w = load_workbook(out / "Document_002.xlsx")
    assert len(w.worksheets) == 2
    assert w.worksheets[0]["A1"].value == "[MASQUÉ]"
    assert w.worksheets[1]["A1"].value == "[MASQUÉ]"
    assert w.worksheets[0]["B1"].value == "[MASQUÉ]"
    assert w.worksheets[0]["C1"].value == "=1+2"
    assert w.worksheets[0]["D1"].value == 42.5
    assert w.worksheets[0]["E1"].value is True
    assert w.worksheets[0]["F1"].data_type != "f"
    assert w.worksheets[0]["G1"].value == "00123"
    assert d.paragraphs[0].runs[0].bold is True
    assert any(p.text == "Rapport annuel" and p.runs[0].font.size.pt == 16 for p in d.paragraphs)
    with fitz.open(out / 'Document_003.pdf') as pdf:
        assert len(pdf) == 2
        for page in pdf:
            assert not page.get_images(full=True), 'Image PDF residuelle dans les ressources'
            assert not page.get_image_info(), 'Image PDF encore affichee'
            assert not page.get_links(), 'Lien PDF residuel'
            assert 'linkedin.com' not in page.get_text()
            assert 'profil-fictif' not in page.get_text()
            assert 'Jean Dupont' not in page.get_text()
            assert 'Texte public a conserver' in page.get_text()
    assert len(d.inline_shapes) == 0
    assert all(not sheet._images for sheet in w.worksheets)
    for path in out.glob('*'):
        if path.suffix not in ('.docx', '.xlsx'):
            continue
        with zipfile.ZipFile(path) as z:
            assert z.testzip() is None
            for name in z.namelist():
                assert '/media/' not in name and '/drawings/' not in name, name
                data = z.read(name)
                assert b"profil-fictif" not in data, name
                assert b"Jean Dupont" not in data, name
                assert b"jean@example.test" not in data, name
    print("DOCX et XLSX relus avec des bibliothèques indépendantes ; secrets de test absents des archives.")
