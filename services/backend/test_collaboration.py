"""INTEGRATION: team-workspace — isolated database, no current user data."""
import os, tempfile, unittest, json, sqlite3
from pathlib import Path
temp=tempfile.TemporaryDirectory()
os.environ['DATABASE_URL']='sqlite:///'+(Path(temp.name)/'collaboration.db').as_posix()
os.environ['AUTH_SECRET']='disposable-collaboration-test-secret'
from fastapi.testclient import TestClient
from main import app
from database import engine
from collaboration import migrate
from sqlalchemy import create_engine, inspect

class CollaborationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client=TestClient(app);cls.headers={};cls.ids={}
        for name in ['lead','designer','qa','outsider']:
            u=cls.client.post('/register',json={'name':name,'username':name if name!='qa' else 'qa_user','password':'DemoTest!123'});assert u.status_code==200,u.text
            cls.ids[name]=u.json()['id']
            token=cls.client.post('/token',data={'username':name if name!='qa' else 'qa_user','password':'DemoTest!123'}).json()['access_token'];cls.headers[name]={'Authorization':'Bearer '+token}
    @classmethod
    def tearDownClass(cls):
        cls.client.close();engine.dispose();temp.cleanup()
    def project(self):
        p=self.client.post('/projects/',headers=self.headers['lead'],json={'title':'ARCANUM team'}).json()['id']
        for name,role in [('designer','design'),('qa','qa')]:
            r=self.client.post(f'/projects/{p}/members',headers=self.headers['lead'],json={'username':name if name!='qa' else 'qa_user','role':role});self.assertEqual(r.status_code,200,r.text)
        return p
    def state(self,p,name='lead',query=''):
        return self.client.get(f'/projects/{p}/collaboration/state'+query,headers=self.headers[name])
    def test_settings_roles_and_access(self):
        p=self.project();url=f'/projects/{p}/settings'
        self.assertEqual(self.client.put(url,headers=self.headers['lead'],json={'github_url':'https://github.com/team/arcanum'}).status_code,200)
        self.assertEqual(self.client.put(url,headers=self.headers['designer'],json={'github_url':''}).status_code,403)
        self.assertEqual(self.client.put(url,headers=self.headers['lead'],json={'github_url':'https://evil.test/repo'}).status_code,422)
        self.assertEqual(self.state(p,'outsider').status_code,403)
        self.assertEqual(self.state(p).json()['github_url'],'https://github.com/team/arcanum')
        self.assertEqual(self.client.post(f'/projects/{p}/members',headers=self.headers['designer'],json={'username':'outsider','role':'teamlead'}).status_code,403)
        self.assertEqual(self.client.post(f'/projects/{p}/members',headers=self.headers['lead'],json={'username':'designer','role':'backend'}).status_code,200)
        self.assertEqual(next(m for m in self.state(p,'designer').json()['members'] if m['user_id']==self.ids['designer'])['role'],'backend')

    def test_remove_member_revokes_access_and_preserves_work(self):
        p=self.project();url=f'/projects/{p}/members/'
        task=self.client.post(f'/projects/{p}/tasks',headers=self.headers['lead'],json={'title':'Keep work','assignee_id':self.ids['designer']}).json()
        self.assertEqual(self.client.delete(url+str(self.ids['qa']),headers=self.headers['designer']).status_code,403)
        self.assertEqual(self.client.delete(url+str(self.ids['lead']),headers=self.headers['lead']).status_code,403)
        self.assertEqual(self.client.delete(url+str(self.ids['outsider']),headers=self.headers['lead']).status_code,404)
        self.assertEqual(self.client.delete(url+str(self.ids['designer']),headers=self.headers['lead']).status_code,200)
        self.assertEqual(self.state(p,'designer').status_code,403)
        state=self.state(p).json()
        self.assertNotIn(self.ids['designer'],[m['user_id'] for m in state['members']])
        self.assertIn(task['id'],[t['id'] for t in state['tasks']])
        self.assertEqual(self.client.post(f'/projects/{p}/members',headers=self.headers['lead'],json={'user_id':self.ids['designer']}).status_code,200)
        self.assertEqual(self.state(p,'designer').status_code,200)
    def test_tasks_assignment_deadline_privacy_and_status(self):
        p=self.project();base=f'/projects/{p}/tasks';payload={'title':'Проверить вопросы','assignee_id':self.ids['designer'],'due_at':'2026-12-10T12:00:00+05:00'}
        r=self.client.post(base,headers=self.headers['lead'],json=payload);self.assertEqual(r.status_code,200,r.text);task=r.json()
        self.assertEqual(task['assigned_role'],'design');self.assertEqual(task['due_at'],'2026-12-10T07:00:00+00:00')
        self.assertEqual(self.state(p,'designer').json()['tasks'][0]['assignee_id'],self.ids['designer'])
        self.assertEqual(self.client.post(base,headers=self.headers['qa'],json=payload).status_code,403)
        self.assertEqual(self.client.patch(base+'/'+str(task['id']),headers=self.headers['qa'],json={'status':'done'}).status_code,403)
        self.assertEqual(self.client.patch(base+'/'+str(task['id']),headers=self.headers['designer'],json={'status':'done'}).status_code,403)
        private=self.client.post(base,headers=self.headers['designer'],json={'title':'Личная заметка','scope':'personal'}).json()
        self.assertFalse(any(t['id']==private['id'] for t in self.state(p).json()['tasks']))
        self.assertEqual(self.client.patch(base+'/'+str(private['id']),headers=self.headers['lead'],json={'status':'done'}).status_code,403)
        self.assertEqual(self.client.post(base,headers=self.headers['lead'],json={**payload,'assignee_id':self.ids['outsider']}).status_code,422)
    def test_private_messages_and_idempotent_send(self):
        p=self.project();url=f'/projects/{p}/messages';body={'text':'Личное сообщение','recipient_id':self.ids['qa'],'client_id':'unique-direct-message'}
        a=self.client.post(url,headers=self.headers['designer'],json=body);b=self.client.post(url,headers=self.headers['designer'],json=body)
        self.assertEqual(a.json()['id'],b.json()['id'])
        self.assertFalse(self.state(p).json()['messages'])
        self.assertFalse(self.state(p,'lead',f'?recipient_id={self.ids["designer"]}').json()['messages'])
        dm=self.state(p,'qa',f'?recipient_id={self.ids["designer"]}').json()['messages'];self.assertEqual(len(dm),1);self.assertEqual(dm[0]['text'],'Личное сообщение')
        self.assertEqual(self.client.post(url,headers=self.headers['designer'],json={**body,'recipient_id':self.ids['outsider'],'client_id':'other'}).status_code,422)
    def test_receipt_is_explicit_assignee_only_and_first_timestamp_is_stable(self):
        p=self.project();base=f'/projects/{p}/tasks'
        task=self.client.post(base,headers=self.headers['lead'],json={'title':'Receipt QA','assignee_id':self.ids['designer']}).json();url=base+f"/{task['id']}/activity"
        self.assertIsNone(self.state(p,'designer').json()['tasks'][0]['viewed_at'],'Polling is not a view')
        for who in ['lead','qa','outsider']:
            self.assertEqual(self.client.post(url,headers=self.headers[who],json={'event':'viewed'}).status_code,403)
        seen=self.client.post(url,headers=self.headers['designer'],json={'event':'viewed'}).json()
        self.assertTrue(seen['viewed_at']);self.assertIsNone(seen['started_at']);self.assertEqual(seen['status'],'todo')
        again=self.client.post(url,headers=self.headers['designer'],json={'event':'viewed'}).json()
        self.assertEqual(seen['viewed_at'],again['viewed_at'])
        self.assertEqual(self.client.post(url,headers=self.headers['designer'],json={'event':'viewed','viewed_at':'fake'}).status_code,422)
        started=self.client.post(url,headers=self.headers['designer'],json={'event':'started'}).json()
        self.assertEqual(started['status'],'in_progress');self.assertTrue(started['started_at'])
        self.assertEqual(self.state(p).json()['tasks'][0]['viewed_at'],seen['viewed_at'])
        self.client.patch(base+f"/{task['id']}",headers=self.headers['lead'],json={'status':'done'})
        done=self.client.post(url,headers=self.headers['designer'],json={'event':'started'}).json()
        self.assertEqual(done['status'],'done');self.assertEqual(done['started_at'],started['started_at'])
        reopened=self.client.patch(base+f"/{task['id']}",headers=self.headers['designer'],json={'status':'in_progress'}).json()
        self.assertEqual(reopened['status'],'in_progress');self.assertEqual(reopened['started_at'],started['started_at'])
        other=self.project()
        self.assertEqual(self.client.post(f"/projects/{other}/tasks/{task['id']}/activity",headers=self.headers['designer'],json={'event':'viewed'}).status_code,404)

    def test_checklist_starts_work_and_persists_without_completing_whole_task(self):
        p=self.project();base=f'/projects/{p}/tasks';payload={'title':'Steps QA','assignee_id':self.ids['designer'],'steps':['Read notes','Sketch flow']}
        task=self.client.post(base,headers=self.headers['lead'],json=payload).json();url=base+f"/{task['id']}/steps/0"
        self.assertEqual(task['steps'][0],{'title':'Read notes','done':False})
        self.assertEqual(self.client.patch(url,headers=self.headers['lead'],json={'done':True}).status_code,403)
        self.assertEqual(self.client.patch(url,headers=self.headers['designer'],json={'done':'true'}).status_code,422)
        changed=self.client.patch(url,headers=self.headers['designer'],json={'done':True}).json()
        self.assertEqual(changed['status'],'in_progress');self.assertTrue(changed['viewed_at']);self.assertTrue(changed['started_at'])
        saved=self.state(p).json()['tasks'][0];self.assertTrue(saved['steps'][0]['done']);self.assertFalse(saved['steps'][1]['done'])
        self.assertEqual(self.client.patch(base+f"/{task['id']}/steps/20",headers=self.headers['designer'],json={'done':True}).status_code,422)
        self.assertEqual(self.client.post(base,headers=self.headers['lead'],json={**payload,'steps':['']}).status_code,422)
        self.assertEqual(self.client.post(base,headers=self.headers['lead'],json={**payload,'steps':['x']*21}).status_code,422)
    def test_team_task_requires_leader_approval_but_personal_stays_private(self):
        p=self.project();base=f'/projects/{p}/tasks'
        task=self.client.post(base,headers=self.headers['lead'],json={'title':'Approval QA','assignee_id':self.ids['designer']}).json();url=base+f"/{task['id']}"
        self.assertEqual(self.client.patch(url,headers=self.headers['designer'],json={'status':'done'}).status_code,403)
        self.assertEqual(self.client.patch(url,headers=self.headers['designer'],json={'status':'review'}).json()['status'],'review')
        self.assertEqual(self.state(p).json()['tasks'][0]['status'],'review')
        self.assertEqual(self.client.patch(url,headers=self.headers['qa'],json={'status':'done'}).status_code,403)
        self.assertEqual(self.client.patch(url,headers=self.headers['lead'],json={'status':'in_progress'}).json()['status'],'in_progress')
        self.client.patch(url,headers=self.headers['designer'],json={'status':'review'})
        self.assertEqual(self.client.patch(url,headers=self.headers['lead'],json={'status':'done'}).json()['status'],'done')
        private=self.client.post(base,headers=self.headers['designer'],json={'title':'Private QA','scope':'personal'}).json()
        self.assertEqual(self.client.patch(base+f"/{private['id']}",headers=self.headers['designer'],json={'status':'done'}).json()['status'],'done')
    def test_custom_multiple_roles_and_authorization(self):
        p=self.project();url=f'/projects/{p}';lead=self.headers['lead'];member=self.headers['designer']
        self.assertEqual(self.client.post(url+'/roles',headers=member,json={'name':'Аналитик'}).status_code,403)
        custom=self.client.post(url+'/roles',headers=lead,json={'name':'  Аналитик  '});self.assertEqual(custom.status_code,200);rid=custom.json()['id']
        self.assertEqual(self.client.post(url+'/roles',headers=lead,json={'name':'Редактор'}).status_code,200)
        self.assertIn(rid,self.state(p).json()['roles'],'Adding a role keeps the existing catalog')
        self.assertEqual(self.client.post(url+'/roles',headers=lead,json={'name':'аналитик'}).status_code,409)
        self.assertEqual(self.client.post(url+'/roles',headers=lead,json={'name':'  '}).status_code,422)
        self.assertEqual(self.client.post(url+'/members',headers=lead,json={'user_id':self.ids['designer'],'roles':['design',rid]}).status_code,200)
        me=next(m for m in self.state(p,'designer').json()['members'] if m['user_id']==self.ids['designer'])
        self.assertEqual(me['roles'],['design',rid]);self.assertEqual(me['role'],'design');self.assertFalse(self.state(p,'designer').json()['can_manage'])
        self.assertEqual(self.client.post(url+'/members',headers=member,json={'user_id':self.ids['designer'],'roles':['teamlead']}).status_code,403)
        for roles in [[],['design','design'],['unknown']]:
            self.assertEqual(self.client.post(url+'/members',headers=lead,json={'user_id':self.ids['designer'],'roles':roles}).status_code,422)
        self.assertEqual(self.client.post(url+'/members',headers=lead,json={'user_id':self.ids['lead'],'roles':['design']}).status_code,422)
        self.assertEqual(self.client.post(url+'/members',headers=lead,json={'user_id':self.ids['lead'],'roles':['teamlead',rid]}).status_code,200)
        other=self.project();self.assertNotIn(rid,self.state(other).json()['roles'])
        self.assertEqual(self.client.post(f'/projects/{other}/members',headers=lead,json={'user_id':self.ids['designer'],'roles':[rid]}).status_code,422)
        self.client.post(url+'/members',headers=lead,json={'user_id':self.ids['designer'],'roles':['design','teamlead']})
        self.assertTrue(self.state(p,'designer').json()['can_manage'],'Secondary teamlead role grants management')
        self.client.post(url+'/members',headers=lead,json={'user_id':self.ids['designer'],'role':'design'})
        self.assertFalse(self.state(p,'designer').json()['can_manage'],'Legacy role update replaces all roles')

    def test_leader_task_edit_delete_and_private_access(self):
        p=self.project();base=f'/projects/{p}/tasks';lead=self.headers['lead'];member=self.headers['designer']
        payload={'title':'До правки','assignee_id':self.ids['designer'],'steps':['Готовый шаг','Второй шаг']}
        task=self.client.post(base,headers=lead,json=payload).json();url=base+f"/{task['id']}"
        self.client.patch(url+'/steps/0',headers=member,json={'done':True})
        edit={**payload,'title':'После правки','description':'Уточнённый результат','due_at':'2027-01-01T10:00:00Z','steps':['Второй шаг','Готовый шаг','Новый шаг']}
        self.assertEqual(self.client.put(url,headers=member,json=edit).status_code,403)
        self.assertEqual(self.client.delete(url,headers=member).status_code,403)
        saved=self.client.put(url,headers=lead,json=edit);self.assertEqual(saved.status_code,200,saved.text)
        self.assertEqual([s['done'] for s in saved.json()['steps']],[False,True,False]);self.assertEqual(saved.json()['status'],'in_progress')
        changed=self.client.put(url,headers=lead,json={**edit,'assignee_id':self.ids['qa']}).json()
        self.assertEqual(changed['status'],'todo');self.assertIsNone(changed['viewed_at']);self.assertIsNone(changed['started_at'])
        self.assertEqual(self.client.put(url,headers=lead,json={**edit,'assignee_id':self.ids['outsider']}).status_code,422)
        self.assertEqual(self.client.put(url,headers=lead,json={**edit,'scope':'personal'}).status_code,422)
        other=self.project();self.assertEqual(self.client.delete(f"/projects/{other}/tasks/{task['id']}",headers=lead).status_code,404)
        private=self.client.post(base,headers=member,json={'title':'Личная','scope':'personal'}).json()
        self.assertEqual(self.client.put(base+f"/{private['id']}",headers=lead,json={'title':'Нельзя','scope':'personal'}).status_code,403)
        self.assertEqual(self.client.delete(base+f"/{private['id']}",headers=lead).status_code,403)
        self.assertEqual(self.client.delete(url,headers=lead).json()['status'],'deleted')
        self.assertEqual(self.client.patch(url,headers=member,json={'status':'review'}).status_code,404)
        self.assertFalse(any(t['id']==task['id'] for t in self.state(p).json()['tasks']))

    def test_board_concurrency_delta_idempotency_and_atomic_batch(self):
        p=self.project();url=f'/projects/{p}/board/operations';op={'operation_id':'op-1','element_id':'note-1','element':{'type':'note','x':10,'y':20,'text':'Обсуждаем','color':'blue'}}
        r=self.client.post(url,headers=self.headers['lead'],json={'operations':[op]});self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(self.client.post(url,headers=self.headers['lead'],json={'operations':[op]}).json(),r.json())
        altered={**op,'element':{**op['element'],'text':'Другой текст с тем же ID запроса'}}
        self.assertEqual(self.client.post(url,headers=self.headers['lead'],json={'operations':[altered]}).status_code,409)
        before=self.state(p,'designer').json();self.assertEqual(before['board'][0]['version'],1)
        next_op={**op,'operation_id':'op-2','expected_version':1,'element':{**op['element'],'text':'Изменено другим участником'}}
        self.assertEqual(self.client.post(url,headers=self.headers['designer'],json={'operations':[next_op]}).status_code,200)
        stale={**op,'operation_id':'op-3','expected_version':1}
        self.assertEqual(self.client.post(url,headers=self.headers['qa'],json={'operations':[stale]}).status_code,409)
        delta=self.state(p,'qa','?after='+str(before['cursor'])).json()['board'];self.assertEqual(len(delta),1);self.assertEqual(delta[0]['element']['text'],'Изменено другим участником')
        good={**op,'operation_id':'batch-new','element_id':'not-to-be-saved'}
        bad={**op,'operation_id':'batch-bad','element_id':'bad','element':{'type':'html','text':'unsafe'}}
        self.assertEqual(self.client.post(url,headers=self.headers['lead'],json={'operations':[good,bad]}).status_code,422)
        self.assertNotIn('not-to-be-saved',[e['element_id'] for e in self.state(p).json()['board']])
    def test_private_assistant_history(self):
        p=self.project();url=f'/projects/{p}/assistant-history'
        self.assertEqual(self.client.post(url,headers=self.headers['designer'],json={'intent':'personal','message':'Моя задача','response':{'message':'Мой личный ответ'}}).status_code,200)
        self.assertEqual(len(self.client.get(url,headers=self.headers['designer']).json()),1)
        self.assertEqual(self.client.get(url,headers=self.headers['lead']).json(),[])
    def test_additive_migration_keeps_legacy_task(self):
        file=Path(temp.name)/'legacy.db'
        with sqlite3.connect(file) as conn:
            conn.execute('CREATE TABLE tasks (id INTEGER PRIMARY KEY, title VARCHAR)');conn.execute("INSERT INTO tasks VALUES (1,'Keep me')")
        with sqlite3.connect(file) as conn:
            conn.execute('CREATE TABLE project_members (id INTEGER PRIMARY KEY, role VARCHAR)');conn.execute("INSERT INTO project_members VALUES (1,'design')")
            conn.execute('CREATE TABLE project_settings (project_id INTEGER PRIMARY KEY, github_url VARCHAR)');conn.execute("INSERT INTO project_settings VALUES (1,'https://github.com/x/y')")
        legacy=create_engine('sqlite:///'+file.as_posix());migrate(legacy);migrate(legacy)
        self.assertIn('assignee_id',[c['name'] for c in inspect(legacy).get_columns('tasks')])
        self.assertTrue({'viewed_at','started_at','steps'}.issubset({c['name'] for c in inspect(legacy).get_columns('tasks')}))
        with sqlite3.connect(file) as conn:self.assertEqual(conn.execute('SELECT viewed_at,started_at,steps FROM tasks WHERE id=1').fetchone(),(None,None,'[]'))
        with sqlite3.connect(file) as conn:self.assertEqual(conn.execute('SELECT title FROM tasks WHERE id=1').fetchone()[0],'Keep me')
        with sqlite3.connect(file) as conn:
            self.assertEqual(conn.execute('SELECT role,roles FROM project_members WHERE id=1').fetchone(),('design',None))
            self.assertEqual(conn.execute('SELECT custom_roles FROM project_settings WHERE project_id=1').fetchone(),('{}',))
        legacy.dispose()

if __name__=='__main__':unittest.main()
