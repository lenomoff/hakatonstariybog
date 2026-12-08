"""Isolated API tests: authorization, delivery/retry, lifecycle and resource bounds."""
import os, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

temp = tempfile.TemporaryDirectory()
os.environ['DATABASE_URL'] = 'sqlite:///' + (Path(temp.name)/'voice.db').as_posix()
os.environ['AUTH_SECRET'] = 'voice-disposable-qa-secret'
from fastapi.testclient import TestClient
from main import app
from database import engine
import voice_chat as voice

class VoiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client=TestClient(app);cls.headers={}
        for name in ['lead','member','outsider']:
            cls.client.post('/register',json={'name':name,'username':'voice_'+name,'password':'VoiceQA!123'})
            token=cls.client.post('/token',data={'username':'voice_'+name,'password':'VoiceQA!123'}).json()['access_token']
            cls.headers[name]={'Authorization':'Bearer '+token}

    @classmethod
    def tearDownClass(cls):
        cls.client.close();engine.dispose();temp.cleanup()

    def setUp(self):
        voice._rooms.clear()
        p=self.client.post('/projects/',headers=self.headers['lead'],json={'title':'Voice synthetic QA'}).json()['id']
        self.client.post(f'/projects/{p}/members',headers=self.headers['lead'],json={'username':'voice_member','role':'member'})
        self.url=f'/projects/{p}/voice'

    def join(self,name):
        r=self.client.post(self.url+'/join',headers=self.headers[name],json={})
        self.assertEqual(r.status_code,200,r.text);return r.json()['peer_id']

    def test_access_and_session_ownership(self):
        self.assertEqual(self.client.post(self.url+'/join').status_code,401)
        self.assertEqual(self.client.post(self.url+'/join',headers=self.headers['outsider']).status_code,403)
        a=self.join('lead');b=self.join('member')
        self.assertEqual(self.client.patch(self.url+'/'+a,headers=self.headers['member'],json={'muted':False}).status_code,403)
        self.assertEqual(self.client.delete(self.url+'/'+a,headers=self.headers['member']).status_code,403)
        self.assertEqual(self.client.get(self.url+'/'+b,headers=self.headers['outsider']).status_code,403)
        self.assertEqual(self.client.post(self.url+'/join',headers=self.headers['lead']).status_code,409)

    def test_signal_delivery_retries_and_ack(self):
        a=self.join('lead');b=self.join('member')
        r=self.client.post(self.url+'/'+a+'/signals',headers=self.headers['lead'],json={'to':b,'type':'offer','sdp':'synthetic SDP'})
        self.assertEqual(r.status_code,200,r.text)
        poll=lambda after:self.client.get(self.url+'/'+b,headers=self.headers['member'],params={'after':after}).json()
        first=poll(0);self.assertEqual(first['signals'][0]['from'],a)
        self.assertEqual(first['signals'],poll(0)['signals'])
        self.assertEqual(poll(first['cursor'])['signals'],[])
        self.assertEqual(self.client.get(self.url+'/'+a,headers=self.headers['lead']).json()['signals'],[])

    def test_mute_leave_expiry_and_rejoin(self):
        a=self.join('lead');b=self.join('member')
        self.assertEqual(self.client.patch(self.url+'/'+a,headers=self.headers['lead'],json={'muted':False}).status_code,200)
        peers=self.client.get(self.url+'/'+b,headers=self.headers['member']).json()['peers']
        self.assertFalse(next(p for p in peers if p['peer_id']==a)['muted'])
        self.assertEqual(self.client.delete(self.url+'/'+a,headers=self.headers['lead']).status_code,200)
        a=self.join('lead')
        with patch.object(voice.time,'monotonic',return_value=voice.time.monotonic()+26):
            self.assertEqual(self.client.get(self.url+'/'+a,headers=self.headers['lead']).status_code,410)
        self.join('lead')

    def test_bounds_and_validation(self):
        a=self.join('lead');b=self.join('member');url=self.url+'/'+a+'/signals'
        for body in [{'to':b,'type':'offer'}, {'to':b,'type':'offer','sdp':'x'*32001}, {'to':b,'type':'offer','sdp':'x','from':b}]:
            self.assertEqual(self.client.post(url,headers=self.headers['lead'],json=body).status_code,422)
        for _ in range(120):
            self.assertEqual(self.client.post(url,headers=self.headers['lead'],json={'to':b,'type':'candidate','candidate':{'candidate':'synthetic','sdpMid':'0'}}).status_code,200)
        self.assertEqual(self.client.post(url,headers=self.headers['lead'],json={'to':b,'type':'offer','sdp':'x'}).status_code,429)

    def test_ice_configuration_and_project_isolation(self):
        with patch.dict(os.environ,{'VOICE_ICE_SERVERS':'invalid'}):
            self.assertEqual(self.client.post(self.url+'/join',headers=self.headers['lead']).status_code,503)
        with patch.dict(os.environ,{'VOICE_ICE_SERVERS':'[]'}):
            self.assertEqual(self.client.post(self.url+'/join',headers=self.headers['lead']).json()['ice_servers'],[])
        b=self.join('member')
        p=self.client.post('/projects/',headers=self.headers['lead'],json={'title':'Other voice room'}).json()['id']
        a=self.client.post(f'/projects/{p}/voice/join',headers=self.headers['lead']).json()['peer_id']
        self.assertEqual(self.client.post(f'/projects/{p}/voice/{a}/signals',headers=self.headers['lead'],json={'to':b,'type':'offer','sdp':'x'}).status_code,404)

    def test_removed_member_loses_session(self):
        from database import SessionLocal
        import models
        a=self.join('lead');b=self.join('member')
        with SessionLocal() as db:
            user=db.query(models.User).filter_by(username='voice_member').one()
            db.query(models.ProjectMember).filter_by(project_id=int(self.url.split('/')[2]),user_id=user.id).delete()
            db.commit()
        self.assertEqual(self.client.get(self.url+'/'+b,headers=self.headers['member']).status_code,403)
        state=self.client.get(self.url+'/'+a,headers=self.headers['lead']).json()
        self.assertEqual([p['peer_id'] for p in state['peers']],[a])

if __name__=='__main__':unittest.main()
