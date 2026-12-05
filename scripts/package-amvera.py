"""INTEGRATION: amvera-deploy — explicit source-only deployment archive, no local data."""
from pathlib import Path
import zipfile, re, hashlib, json
root=Path(__file__).resolve().parents[1]
out=root/'output/amvera';out.mkdir(parents=True,exist_ok=True)
files=[root/name for name in ['Dockerfile','.dockerignore','.gitignore','amvera.yml','.env.example','scripts/start-demo.mjs','docs/AMVERA.md']]
for directory in ['services/frontend','services/backend']:
    for p in (root/directory).rglob('*'):
        if not p.is_file() or '__pycache__' in p.parts or p.name.startswith('.') or 'test' in p.name or 'smoke' in p.name:
            continue
        if p.suffix in {'.py','.mjs','.js','.html','.css','.svg','.png','.woff2','.txt','.md'}:
            files.append(p)
archive=out/'ARCANUM-Amvera-source.zip'
manifest={}
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    for p in sorted(set(files)):
        rel=p.relative_to(root).as_posix()
        assert p.is_file(),rel
        assert p.name not in {'.env','auth-secret'} and p.suffix not in {'.db','.sqlite'}
        body=p.read_bytes()
        if p.suffix in {'.py','.mjs','.js','.html','.css','.txt','.md'}:
            assert not re.search(rb'sk-[A-Za-z0-9_\-]{20,}',body),'Possible secret in '+rel
        manifest[rel]=hashlib.sha256(body).hexdigest();z.writestr(rel,body)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    assert 'services/frontend/board-drawing.mjs' in z.namelist()
    assert 'services/backend/collaboration.py' in z.namelist()
    assert 'services/backend/requirements.txt' in z.namelist()
digest=hashlib.sha256(archive.read_bytes()).hexdigest()
(out/'amvera-manifest.json').write_text(json.dumps({'sha256':digest,'files':manifest},ensure_ascii=False,indent=2),encoding='utf-8')
(out/'ARCANUM-Amvera-source.sha256.txt').write_text(digest+'  '+archive.name+'\n',encoding='utf-8')
print(json.dumps({'archive':str(archive),'bytes':archive.stat().st_size,'files':len(manifest),'sha256':digest}))
