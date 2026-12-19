# SPDX-License-Identifier: AGPL-3.0-only
import importlib.util, json, struct, tempfile, unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('help_archive', Path(__file__).resolve().parents[2]/'tools/desktop/help_archive.py')
module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
class HelpArchive(unittest.TestCase):
    def test_help_moves_to_one_archive_and_other_files_stay(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);expected={}
            for editor in ['documenteditor','common']:
                for name,data in {'fr/index.htm':'Aide é'.encode(),'images/a.png':bytes(range(256)),'empty.css':b''}.items():
                    relative='web-apps/apps/%s/main/resources/help/%s'%(editor,name);expected[relative]=data
                    (root/relative).parent.mkdir(parents=True,exist_ok=True);(root/relative).write_bytes(data)
            keep=root/'web-apps/apps/documenteditor/main/resources/img/help.png';keep.parent.mkdir(parents=True);keep.write_bytes(b'x')
            packed=module.pack_help(root)
            self.assertEqual(packed['files'],{name:len(data) for name,data in expected.items()})
            self.assertEqual(sorted(p.name for p in root.rglob('*') if p.is_file()),['help.asar','help.png'])
            raw=(root/'help.asar').read_bytes()
            four,size=struct.unpack('<II',raw[:8]);payload,length=struct.unpack('<II',raw[8:16])
            self.assertEqual((four,payload+4),(4,size));tree=json.loads(raw[16:16+length])
            for name,data in expected.items():
                node=tree
                for part in name.split('/'):node=node['files'][part]
                start=8+size+int(node['offset']);self.assertEqual(raw[start:start+node['size']],data)
if __name__=='__main__':unittest.main()
