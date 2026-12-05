"""INTEGRATION: portable-demo — build a secret-free Windows x64 distribution."""
from pathlib import Path
import shutil, zipfile, urllib.request, json, hashlib, re

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output/arcanum-defense'
BUILD = OUT / 'build'
DEST = BUILD / 'ARCANUM'
FINAL = OUT / 'deliverables'
FINAL.mkdir(parents=True, exist_ok=True)
if DEST.exists():
    raise SystemExit('Staging already exists; choose a fresh staging directory before rebuilding.')
DEST.mkdir(parents=True)

def copy_tree(src, dst, include):
    for file in src.rglob('*'):
        if file.is_file() and include(file):
            target = dst / file.relative_to(src)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(file, target)

copy_tree(ROOT/'services/frontend', DEST/'app/services/frontend',
          lambda p: p.suffix in {'.html','.css','.js','.mjs','.svg','.png','.woff2','.txt'} and not any(x in p.name for x in ['smoke','test']))
copy_tree(ROOT/'services/backend', DEST/'app/services/backend',
          lambda p: p.suffix in {'.py','.mjs'} and '__pycache__' not in p.parts and not p.name.startswith('test') and '.test.' not in p.name)
shutil.copy2(ROOT/'scripts/portable-launcher.mjs', DEST/'launch.mjs')
(DEST/'runtime/node').mkdir(parents=True)
shutil.copy2(Path('C:/Program Files/nodejs/node.exe'), DEST/'runtime/node/node.exe')
urllib.request.urlretrieve('https://raw.githubusercontent.com/nodejs/node/v24.21.0/LICENSE', DEST/'runtime/node/LICENSE')
embed = BUILD/'python-embed.zip'
if not embed.exists():
    urllib.request.urlretrieve('https://www.python.org/ftp/python/3.13.5/python-3.13.5-embed-amd64.zip', embed)
with zipfile.ZipFile(embed) as archive:
    archive.extractall(DEST/'runtime/python')
(DEST/'runtime/python/python313._pth').write_text('python313.zip\n.\nLib\\site-packages\n..\\..\\app\\services\\backend\nimport site\n', encoding='utf-8')
packages = ROOT/'.venv/Lib/site-packages'
def dependency(p):
    rel = p.relative_to(packages)
    return not any(x == '__pycache__' or x.startswith('~') for x in rel.parts) and not rel.parts[0].startswith(('pip','opentelemetry')) and p.suffix not in {'.pyc','.pyo'}
copy_tree(packages, DEST/'runtime/python/Lib/site-packages', dependency)
(DEST/'START-ARCANUM.cmd').write_text('@echo off\r\nchcp 65001 >nul\r\ntitle ARCANUM — локальное демо\r\ncd /d "%~dp0"\r\n"%~dp0runtime\\node\\node.exe" "%~dp0launch.mjs"\r\nif errorlevel 1 pause\r\n',encoding='utf-8')
(DEST/'.env.example').write_text('LLM_API_BASE_URL=https://api.deepseek.com\nLLM_MODEL=deepseek-flash\nLLM_API_KEY=\n',encoding='utf-8')
readme='''ARCANUM — локальное демо для Windows 10/11 x64

1. Полностью распакуйте ZIP (правой кнопкой → Извлечь всё).
2. Откройте папку ARCANUM и дважды нажмите START-ARCANUM.cmd.
3. Вставьте ключ DeepSeek в консоль: ввод скрыт. Enter без ключа запускает формы и базу без живого ИИ.
4. Браузер откроется сам. В нём зарегистрируйте новый локальный аккаунт.

Node и Python уже внутри. Ничего устанавливать не нужно.
Оставьте окно консоли открытым. Остановка: Ctrl+C. Повторный запуск сохраняет ваши данные.
Если браузер не открылся, скопируйте локальный адрес из консоли.
При занятом порте программа выберет свободный; используйте показанный адрес.

Для DeepSeek нужны интернет, действующий ключ и доступная этому ключу модель.
Модель по умолчанию deepseek-flash ранее проверена в проекте. Если у вашего ключа её нет,
измените LLM_MODEL в локальном .env на доступный ID. Ключ хранится только на вашем компьютере.
Без ключа наставник честно сообщает, что не настроен: готовые ответы не подставляются.

В архиве нет ключей, аккаунтов или старой базы. Новая база создаётся в app/data/pdlc.db.
После ввода ключа не пересылайте распакованную папку: там появится .env.
Для передачи другому человеку используйте исходный чистый ZIP.

Рабочий сценарий: проект → идея / ИКР → план исследования → наставник → сохранение / повторное открытие.
Canvas, задачи и спринты не показаны как готовые экраны.
Сценарий показа находится в материалах/ARCANUM-Demo.txt.
'''
(DEST/'СНАЧАЛА-ПРОЧТИ.txt').write_text(readme,encoding='utf-8-sig')
# Include the already reviewed presentation and scripts when available.
materials = DEST/'материалы'
for name in ['ARCANUM-Predzashchita.pptx','ARCANUM-Rech.txt','ARCANUM-Demo.txt']:
    if (FINAL/name).is_file():
        materials.mkdir(exist_ok=True)
        shutil.copy2(FINAL/name, materials/name)
manifest={str(p.relative_to(DEST)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest() for p in DEST.rglob('*') if p.is_file()}
(BUILD/'portable-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
archive_path = FINAL/'ARCANUM-Windows-x64.zip'
with zipfile.ZipFile(archive_path,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
    for file in DEST.rglob('*'):
        if not file.is_file():
            continue
        rel = file.relative_to(DEST)
        assert rel.parts[:2] != ('app','data') and file.name not in {'.env','auth-secret'} and file.suffix not in {'.db','.sqlite'}
        if file.suffix in {'.txt','.mjs','.js','.py','.html','.css','.md'}:
            assert not re.search(rb'sk-[a-zA-Z0-9_\-]{20,}',file.read_bytes()), 'Possible secret in '+str(rel)
        archive.write(file,Path('ARCANUM')/rel)
with zipfile.ZipFile(archive_path) as archive:
    assert archive.testzip() is None
digest = hashlib.sha256(archive_path.read_bytes()).hexdigest()
(FINAL/'ARCANUM-Windows-x64.sha256.txt').write_text(digest+'  '+archive_path.name+'\n',encoding='utf-8')
print(json.dumps({'zip':str(archive_path),'files':len(manifest),'bytes':archive_path.stat().st_size,'sha256':digest}))
