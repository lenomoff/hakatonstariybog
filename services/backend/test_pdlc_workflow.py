"""Disposable integration checks for partial workflow persistence and access."""
import os, tempfile, unittest
from pathlib import Path
temp = tempfile.TemporaryDirectory()
os.environ['DATABASE_URL'] = 'sqlite:///' + (Path(temp.name)/'workflow.db').as_posix()
os.environ['AUTH_SECRET'] = 'disposable-workflow-test-secret'
from fastapi.testclient import TestClient
from main import app
from database import engine

class WorkflowTests(unittest.TestCase):
    def test_roundtrip_access_and_validation(self):
        with TestClient(app) as c:
            tokens=[]
            for name in ['owner','outsider']:
                self.assertEqual(c.post('/register',json={'name':name,'username':name,'password':'test-password-123'}).status_code,200)
                token=c.post('/token',data={'username':name,'password':'test-password-123'}).json()['access_token']
                tokens.append({'Authorization':'Bearer '+token})
            pid=c.post('/projects/',headers=tokens[0],json={'title':'Manual evidence'}).json()['id']
            url=f'/projects/{pid}/workflow'
            record={'title':'QA goal','detail':'metric and date','evidence':'QA source','outcome':''}
            for category in ['goals','interviews','stories','sprints','daily','demo','retro']:
                r=c.patch(url,headers=tokens[0],json={category:[record]})
                self.assertEqual(r.status_code,200,r.text)
            result=c.get(url,headers=tokens[0]).json()
            self.assertTrue(all(v==[record] for v in result.values()))
            self.assertEqual(c.patch(url,headers=tokens[0],json={'goals':[{'title':'x'*201}]}).status_code,422)
            self.assertEqual(c.patch(url,headers=tokens[0],json={'auto_execute':True}).status_code,422)
            for method in [c.get,c.patch]:
                options={'json':{'goals':[]}} if method==c.patch else {}
                self.assertEqual(method(url,headers=tokens[1],**options).status_code,403)
                self.assertEqual(method(url,**options).status_code,401)
            self.assertEqual(c.get(url,headers=tokens[0]).json(),result)
            sprint_url=f'/projects/{pid}/sprints'
            self.assertEqual(c.post(sprint_url,headers=tokens[0],json={'name':'x','start_date':'2026-12-15T00:00:00Z','end_date':'2026-12-10T00:00:00'}).status_code,422)
            sprint=c.post(sprint_url,headers=tokens[0],json={'name':'Sprint','start_date':'2026-12-10T00:00:00Z','end_date':'2026-12-15T00:00:00Z'})
            self.assertEqual(sprint.status_code,200,sprint.text)
            task_url=f'/projects/{pid}/tasks'
            task=c.post(task_url,headers=tokens[0],json={'title':'Manual task','priority':'high','sprint_id':sprint.json()['id']})
            self.assertEqual(task.status_code,200,task.text)
            self.assertEqual(task.json()['priority'],'high')
            self.assertEqual(task.json()['sprint_id'],sprint.json()['id'])
            self.assertEqual(c.post(task_url,headers=tokens[0],json={'title':'x','priority':'superadmin'}).status_code,422)
            self.assertEqual(c.post(task_url,headers=tokens[0],json={'title':'x','sprint_id':99999}).status_code,422)
        engine.dispose();temp.cleanup()

if __name__=='__main__': unittest.main()
