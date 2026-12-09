"""Local browser test with explicitly mocked storage/mentor APIs; no real user data.
Run: python services/frontend/canvas_ui_smoke.py (requires playwright and Chromium).
"""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
import threading
import os
from playwright.sync_api import sync_playwright, expect

server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=Path(__file__).parent))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
workspace={'name':'Тестовый проект','idea':'Тестовая идея','demo':False,'answers':['','',''],'hypotheses':[],'questions':[],'audience':'Студенты'}
canvas={'problem':'','target_audience':'','idea':'','solution':''}
requests=[]; fail=False

def api(route):
    global fail
    path=route.request.url.split(base)[1]
    method=route.request.method
    if path=='/api/storage/me': data={'id':1,'name':'QA'}
    elif path=='/api/storage/projects/': data=[{'id':1,'title':workspace['name']}]
    elif path.endswith('/workspace'): data=workspace
    elif path.endswith('/canvas'):
        if method=='POST':
            if fail:
                route.fulfill(status=503,json={'detail':'Тестовый сбой базы'});return
            canvas.update(route.request.post_data_json);data={'status':'saved'}
        else: data=canvas
    elif path.endswith('/collaboration/state'):
        data={'board':[{'element_id':'n','element':{'type':'note','text':'Наблюдение с доски'}},{'element_id':'x','deleted':True,'element':{'type':'note','text':'Удалённая заметка'}}], 'messages':[{'text':'Не передавать чат'}]}
    elif path.endswith('/chat'): data=[] if method=='GET' else {'status':'saved'}
    elif path=='/api/mentor':
        requests.append(route.request.post_data_json)
        data={'mode':'mock','provider':'mock','message':'[МОК] Проверьте основания гипотезы.','questions':[],'feedback':[],'limits':[]}
    elif path=='/health': data={'mentor':'mock'}
    else:
        route.fulfill(status=404,json={'detail':'Unexpected route '+path});return
    route.fulfill(json=data)

try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':1440,'height':900})
        errors=[];page.on('pageerror',lambda err:errors.append(str(err)))
        page.route('**/api/**',api);page.route('**/health',api)
        page.add_init_script("localStorage.setItem('point.auth.v1','test-only')")
        page.goto(base+'/canvas.html')
        expect(page.locator('#canvas-fields')).to_be_enabled()
        page.locator('#canvas-problem').fill('Проблема QA')
        page.locator('#canvas-idea').fill('Идея QA')
        expect(page.locator('#canvas-count')).to_have_text('2 из 4 блоков')
        fail=True;page.locator('#canvas-save').click()
        expect(page.locator('#save-status')).to_have_text('Тестовый сбой базы')
        expect(page.locator('#canvas-idea')).to_have_value('Идея QA')
        fail=False;page.locator('#canvas-save').click()
        expect(page.locator('#save-status')).to_have_text('Canvas сохранён в базе')
        page.reload();expect(page.locator('#canvas-fields')).to_be_enabled()
        expect(page.locator('#canvas-idea')).to_have_value('Идея QA')
        page.locator('#canvas-solution').fill('Черновик решения')
        page.locator('#mentor-input').fill('Проверьте Canvas')
        page.locator('#mentor-send').click();expect(page.locator('#mentor-reply')).to_be_visible()
        context=requests[-1]['projectContext'];assert requests[-1]['stage']=='planning'
        assert context['canvas']['solution']=='Черновик решения' and context['canvasIsDraft']
        assert context['board']['notes'][0]['text']=='Наблюдение с доски'
        assert 'Не передавать чат' not in str(context) and 'Удалённая заметка' not in str(context)
        assert canvas['solution']==''
        page.once('dialog',lambda d:d.dismiss());page.locator('.navigation a[href="research-plan.html"]').click()
        expect(page.locator('#canvas-solution')).to_have_value('Черновик решения')
        page.once('dialog',lambda d:d.accept());page.locator('.navigation a[href="research-plan.html"]').click()
        expect(page.locator('#research-form')).to_be_visible();page.locator('#audience').fill('Черновик аудитории')
        page.locator('#mentor-input').fill('Проверьте исследование');page.locator('#mentor-send').click()
        expect(page.locator('#mentor-send')).to_be_enabled()
        assert requests[-1]['stage']=='research' and requests[-1]['projectContext']['audience']=='Черновик аудитории'
        assert requests[-1]['projectContext']['canvas']['idea']=='Идея QA'
        page.once('dialog',lambda d:d.accept());page.locator('.navigation a[href="canvas.html"]').click()
        expect(page.locator('#canvas-fields')).to_be_enabled()
        for width in [1440,390,320]:
            page.set_viewport_size({'width':width,'height':900})
            for theme in ['light','dark']:
                page.evaluate("t=>document.documentElement.dataset.theme=t",theme)
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,theme)
        assert not errors,errors
        browser.close()
        print('PASS: mocked browser save/reload, failure keeps draft, research/board context, no automatic write, dirty navigation, 3 widths, light/dark.')
finally:
    server.shutdown()
