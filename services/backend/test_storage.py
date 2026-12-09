"""Storage integration checks use a disposable SQLite database, never data/pdlc.db."""
import os
import tempfile
import unittest
from pathlib import Path

temp = tempfile.TemporaryDirectory()
os.environ['DATABASE_URL'] = 'sqlite:///' + (Path(temp.name) / 'test.db').as_posix()
os.environ['AUTH_SECRET'] = 'disposable-test-secret-not-for-deployment'
from fastapi.testclient import TestClient
from main import app
from database import engine


class StorageTests(unittest.TestCase):
    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        engine.dispose()
        temp.cleanup()

    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.tokens = {}
        cls.ids = {}
        for name in ['owner', 'other', 'member']:
            user = cls.client.post('/register', json={'name':name, 'username':name, 'password':'test-password-123'})
            assert user.status_code == 200, user.text
            cls.ids[name] = user.json()['id']
            login = cls.client.post('/token', data={'username':name,'password':'test-password-123'})
            assert login.status_code == 200, login.text
            cls.tokens[name] = {'Authorization':'Bearer ' + login.json()['access_token']}

    def create(self):
        data = {'name':'Командный проект', 'idea':'Идея команды', 'demo':False,
                'answers':['идея','люди и проблема','результат'],
                'hypotheses':[{'text':'Гипотеза','confirm':'Наблюдение за','reject':'Наблюдение против'}],
                'questions':['Последний случай?'], 'audience':'Студенты'}
        response = self.client.post('/projects/',headers=self.tokens['owner'],json={'title':data['name'],'description':data['idea'],'workspace':data})
        self.assertEqual(response.status_code,200,response.text)
        return response.json()['id'], data

    def test_roundtrip_all_fields_and_new_session(self):
        project_id,data = self.create()
        data['audience']='Студенты первого курса'
        response=self.client.put(f'/projects/{project_id}/workspace',headers=self.tokens['owner'],json=data)
        self.assertEqual(response.status_code,200,response.text)
        with TestClient(app) as new_session:
            result=new_session.get(f'/projects/{project_id}/workspace',headers=self.tokens['owner'])
            self.assertEqual(result.json(),data)
        self.assertTrue(self.client.get('/projects/',headers=self.tokens['owner']).json())

    def test_anonymous_and_cross_project_access(self):
        project_id,data=self.create()
        self.assertEqual(self.client.get('/projects/').status_code,401)
        for route in ['workspace','chat','canvas','tasks','sprints','members']:
            response=self.client.get(f'/projects/{project_id}/{route}',headers=self.tokens['other'])
            self.assertEqual(response.status_code,403,(route,response.text))
        for route,body in [('workspace',data),('chat',{'sender':'user','text':'x'}),('canvas',{}),('tasks',{'title':'x'}),('sprints',{'name':'x'}),('members',{'user_id':self.ids['other']})]:
            method=self.client.put if route=='workspace' else self.client.post
            response=method(f'/projects/{project_id}/{route}',headers=self.tokens['other'],json=body)
            self.assertEqual(response.status_code,403,(route,response.text))

    def test_membership_and_chat(self):
        project_id,_=self.create()
        response=self.client.post(f'/projects/{project_id}/members',headers=self.tokens['owner'],json={'user_id':self.ids['member']})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(self.client.get(f'/projects/{project_id}/workspace',headers=self.tokens['member']).status_code,200)
        self.assertEqual(self.client.post(f'/projects/{project_id}/members',headers=self.tokens['member'],json={'user_id':self.ids['other']}).status_code,403)
        for sender,text in [('user','Вопрос'),('mentor:mock','Учебный ответ')]:
            self.assertEqual(self.client.post(f'/projects/{project_id}/chat',headers=self.tokens['owner'],json={'sender':sender,'text':text}).status_code,200)
        result=self.client.get(f'/projects/{project_id}/chat',headers=self.tokens['member']).json()
        self.assertEqual([x['sender'] for x in result],['user','mentor:mock'])

    def test_canvas_roundtrip_partial_edit_access_and_validation(self):
        project_id, workspace = self.create()
        route = f'/projects/{project_id}/canvas'
        owner, member = self.tokens['owner'], self.tokens['member']
        self.assertEqual(self.client.get(route, headers=owner).json(), {'status':'empty','problem':'','target_audience':'','idea':'','solution':''})
        self.assertEqual(self.client.get(route).status_code, 401)
        self.assertEqual(self.client.post(f'/projects/{project_id}/members',headers=owner,json={'user_id':self.ids['member']}).status_code,200)
        initial={'problem':'Проблема','target_audience':'Студенты','idea':'Идея','solution':'Прототип'}
        self.assertEqual(self.client.post(route,headers=owner,json=initial).status_code,200)
        self.assertEqual(self.client.get(route,headers=member).json(),initial)
        self.assertEqual(self.client.post(route,headers=member,json={'solution':'','idea':'Уточнено'}).status_code,200)
        expected={**initial,'idea':'Уточнено','solution':''}
        for bad in [{'problem':None},{'problem':123},{'problem':'x'*6001},{'unknown':'x'}]:
            self.assertEqual(self.client.post(route,headers=owner,json=bad).status_code,422)
        self.assertEqual(self.client.get(route,headers=owner).json(),expected)
        self.assertEqual(self.client.get(f'/projects/{project_id}/workspace',headers=owner).json(),workspace)
        other_id,_=self.create()
        self.assertEqual(self.client.get(f'/projects/{other_id}/canvas',headers=owner).json()['status'],'empty')
        with TestClient(app) as fresh:
            self.assertEqual(fresh.get(route,headers=owner).json(),expected)

    def test_invalid_save_preserves_previous_data(self):
        project_id,data=self.create()
        bad={**data,'answers':['not three']}
        self.assertEqual(self.client.put(f'/projects/{project_id}/workspace',headers=self.tokens['owner'],json=bad).status_code,422)
        self.assertEqual(self.client.put(f'/projects/{project_id}/workspace',headers=self.tokens['owner'],json={**data,'demo':True}).status_code,422)
        self.assertEqual(self.client.get(f'/projects/{project_id}/workspace',headers=self.tokens['owner']).json(),data)


if __name__ == '__main__':
    try: unittest.main(exit=False)
    finally: engine.dispose();temp.cleanup()
