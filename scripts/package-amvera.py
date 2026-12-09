"""INTEGRATION: amvera-deploy — explicit source-only deployment archive, no local data."""
from pathlib import Path
import zipfile, re, hashlib, json, tarfile, io
root=Path(__file__).resolve().parents[1]
out=root/'output/amvera';out.mkdir(parents=True,exist_ok=True)
files=[root/name for name in ['Dockerfile','.dockerignore','.gitignore','amvera.yml','.env.example','scripts/start-demo.mjs','docs/AMVERA.md']]
for directory in ['services/frontend','services/backend']:
    for p in (root/directory).rglob('*'):
        if not p.is_file() or '__pycache__' in p.parts or any(part.startswith('.') for part in p.relative_to(root).parts) or 'test' in p.name or 'smoke' in p.name:
            continue
        if p.suffix in {'.py','.mjs','.js','.html','.css','.svg','.png','.woff2','.txt','.md','.webmanifest'}:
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
    assert 'services/frontend/manifest.webmanifest' in z.namelist()
    assert 'services/frontend/assets/icons/arcanum-512.png' in z.namelist()
digest=hashlib.sha256(archive.read_bytes()).hexdigest()
(out/'amvera-manifest.json').write_text(json.dumps({'sha256':digest,'files':manifest},ensure_ascii=False,indent=2),encoding='utf-8')
(out/'ARCANUM-Amvera-source.sha256.txt').write_text(digest+'  '+archive.name+'\n',encoding='utf-8')
print(json.dumps({'archive':str(archive),'bytes':archive.stat().st_size,'files':len(manifest),'sha256':digest}))

# Amvera's file picker accepts flat files; a source stage preserves nested paths.
ui=out/'ui-upload';ui.mkdir(parents=True,exist_ok=True)
with tarfile.open(ui/'arcanum-source.tar.gz','w:gz') as tar:
    for rel in sorted(manifest):
        if not (rel.startswith('services/') or rel=='scripts/start-demo.mjs'):
            continue
        body=(root/rel).read_bytes()
        entry=tarfile.TarInfo(rel);entry.size=len(body);entry.mode=0o644
        tar.addfile(entry,io.BytesIO(body))
docker=(root/'Dockerfile').read_text(encoding='utf-8')
for source in ['services/backend/requirements.txt','services/backend/','services/frontend/','scripts/start-demo.mjs']:
    docker=docker.replace('COPY '+source+' ','COPY --from=source /'+source+' ')
(ui/'Dockerfile').write_text('FROM scratch AS source\nADD arcanum-source.tar.gz /\n'+docker,encoding='utf-8')
(ui/'amvera.yml').write_bytes((root/'amvera.yml').read_bytes())
(ui/'.dockerignore').write_text('**\n!Dockerfile\n!amvera.yml\n!arcanum-source.tar.gz\n',encoding='utf-8')
with tarfile.open(ui/'arcanum-source.tar.gz') as tar:
    assert all(not e.name.startswith('/') and '..' not in Path(e.name).parts for e in tar.getmembers())
print(json.dumps({'uiUpload':str(ui),'files':['Dockerfile','amvera.yml','.dockerignore','arcanum-source.tar.gz']}))
