import gzip
import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile
from geonames_install import compile_snapshot, save_snapshot, check_target

def files():
    row=["123","Exampleville","Exampleville","","40","-75","P","PPL","US","","PA","1","","","1000","","","America/New_York","2026-01-01"]
    data=io.BytesIO()
    with zipfile.ZipFile(data,"w") as archive:
        archive.writestr("cities500.txt","\t".join(row)+"\n")
        archive.writestr("../not-extracted.txt","ignored")
    return {"cities500.zip":data.getvalue(),"admin1CodesASCII.txt":b"US.PA\tPennsylvania\tPennsylvania\t456\n",
            "admin2Codes.txt":b"US.PA.1\tExample County\tExample County\t789\n",
            "countryInfo.txt":b"# comment\nUS\tUSA\t840\tUS\tUnited States\n"}

class InstallerTest(unittest.TestCase):
    def test_compile_and_atomic_file(self):
        doc=compile_snapshot(files(),production=False)
        self.assertEqual(doc["records"][0],[123,"Exampleville","Exampleville","US","United States","USA","PA","Pennsylvania","Pennsylvania","Example County","Example County",40.,-75.,1000])
        self.assertEqual(doc["license"],"CC-BY-4.0")
        self.assertEqual(len(doc["sourceSha256"]),4)
        with tempfile.TemporaryDirectory() as root:
            target=Path(root)/".data/geography/cities500-v1.json.gz"
            save_snapshot(doc,target)
            with gzip.open(target,"rb") as stream:
                self.assertEqual(json.load(stream),doc)
            self.assertFalse((Path(root)/"not-extracted.txt").exists())
    def test_refuse_incomplete_or_symlink(self):
        with self.assertRaises(ValueError):
            compile_snapshot(files())
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)
            (p/"elsewhere").mkdir()
            (p/".data").symlink_to(p/"elsewhere",target_is_directory=True)
            with self.assertRaises(ValueError):
                check_target(p/".data/geography/cities500-v1.json.gz")

if __name__=="__main__":
    unittest.main()
