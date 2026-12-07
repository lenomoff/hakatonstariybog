"""Telegram tests use a fresh database and mock transport; never send real messages."""
import asyncio
import datetime as dt
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

temp = tempfile.TemporaryDirectory()
os.environ['DATABASE_URL'] = 'sqlite:///' + (Path(temp.name) / 'telegram.db').as_posix()
os.environ['AUTH_SECRET'] = 'telegram-isolated-test-secret'
from fastapi.testclient import TestClient
from main import app
from database import SessionLocal, engine
import models
import telegram_notifications as tg


class TelegramTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.headers, cls.users = {}, {}
        for name in ['lead', 'member', 'other']:
            r = cls.client.post('/register', json={'name': name, 'username': name, 'password': 'TelegramTest!26'})
            cls.users[name] = r.json()['id']
            token = cls.client.post('/token', data={'username': name, 'password': 'TelegramTest!26'}).json()['access_token']
            cls.headers[name] = {'Authorization': 'Bearer ' + token}

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        engine.dispose()
        temp.cleanup()

    def setUp(self):
        self.env = patch.dict(os.environ, {'TELEGRAM_BOT_TOKEN': 'fake-unit-test-token'})
        self.env.start()
        tg.bot_ready, tg.bot_username = True, 'arcanum_test_bot'
        with SessionLocal() as db:
            for table in [tg.TelegramOutbox, tg.TelegramLink, tg.TelegramWorkerState, models.Task]:
                db.query(table).delete()
            db.commit()
        self.project = self.client.post('/projects/', headers=self.headers['lead'], json={'title': 'Telegram QA'}).json()['id']
        self.client.post(f'/projects/{self.project}/members', headers=self.headers['lead'], json={'username': 'member', 'role': 'design'})

    def tearDown(self):
        tg.bot_ready, tg.bot_username = False, ''
        self.env.stop()

    def bind(self, who='member', chat=12345):
        r = self.client.post('/telegram/link', headers=self.headers[who])
        self.assertEqual(r.status_code, 200, r.text)
        code = r.json()['url'].split('start=')[1]
        with SessionLocal() as db:
            reply = tg.consume_update(db, {'message': {'chat': {'id': chat, 'type': 'private'}, 'from': {'id': chat}, 'text': '/start ' + code}})
        self.assertIn('подключён', reply[1])
        return code

    def task(self, **overrides):
        body = {'title': 'Проверить прототип', 'assignee_id': self.users['member'], **overrides}
        r = self.client.post(f'/projects/{self.project}/tasks', headers=self.headers['lead'], json=body)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_not_configured_is_honest_and_requires_login(self):
        self.assertEqual(self.client.get('/telegram/status').status_code, 401)
        with patch.dict(os.environ, {'TELEGRAM_BOT_TOKEN': ''}):
            state = self.client.get('/telegram/status', headers=self.headers['lead']).json()
            self.assertFalse(state['configured'])
            self.assertFalse(state['available'])
            self.assertEqual(self.client.post('/telegram/link', headers=self.headers['lead']).status_code, 503)
        self.assertEqual(self.task()['title'], 'Проверить прототип', 'missing bot never blocks tasks')

    def test_binding_private_single_use_expiry_rotation_and_no_chat_id_in_api(self):
        first = self.client.post('/telegram/link', headers=self.headers['member']).json()['url'].split('start=')[1]
        second = self.client.post('/telegram/link', headers=self.headers['member']).json()['url'].split('start=')[1]
        def event(code, kind='private'):
            return {'message': {'chat': {'id': 42, 'type': kind}, 'from': {'id': 42}, 'text': '/start ' + code}}
        with SessionLocal() as db:
            self.assertIsNone(tg.consume_update(db, event(second, 'group')))
            self.assertIn('истекла', tg.consume_update(db, event(first))[1])
            link = db.get(tg.TelegramLink, self.users['member'])
            self.assertNotEqual(link.code_hash, second)
            self.assertIn('подключён', tg.consume_update(db, event(second))[1])
            self.assertIn('истекла', tg.consume_update(db, event(second))[1])
        state = self.client.get('/telegram/status', headers=self.headers['member']).json()
        self.assertTrue(state['connected'])
        self.assertNotIn('chat_id', state)
        self.client.delete('/telegram/link', headers=self.headers['member'])
        new = self.client.post('/telegram/link', headers=self.headers['member']).json()['url'].split('start=')[1]
        with SessionLocal() as db:
            link = db.get(tg.TelegramLink, self.users['member']); link.expires_at = 0; db.commit()
            self.assertIn('истекла', tg.consume_update(db, event(new))[1])

    def test_telegram_account_cannot_be_taken_over_by_another_arcanum_user(self):
        self.bind('member', 99)
        code = self.client.post('/telegram/link', headers=self.headers['other']).json()['url'].split('start=')[1]
        with SessionLocal() as db:
            result = tg.consume_update(db, {'message': {'chat': {'id': 99, 'type': 'private'}, 'from': {'id': 99}, 'text': '/start ' + code}})
            self.assertIn('другому аккаунту', result[1])
            self.assertIsNone(db.get(tg.TelegramLink, self.users['other']).chat_id)

    def test_assignment_is_durable_and_old_assignee_or_unlinked_user_never_receives(self):
        self.bind()
        task = self.task()
        with SessionLocal() as db:
            item = db.query(tg.TelegramOutbox).one()
            self.assertIn('назначено', tg.delivery(db, item)[1])
        self.client.delete('/telegram/link', headers=self.headers['member'])
        self.bind('member', 12345)
        with SessionLocal() as db:
            self.assertIsNone(tg.delivery(db, db.query(tg.TelegramOutbox).one()), 'old binding queue is cancelled')
        self.client.put(f'/projects/{self.project}/tasks/{task["id"]}', headers=self.headers['lead'], json={'title': 'Переназначено', 'assignee_id': self.users['lead']})
        with SessionLocal() as db:
            self.assertIsNone(tg.delivery(db, db.query(tg.TelegramOutbox).first()))

    def test_deadlines_two_windows_no_duplicates_completed_or_review_and_changed_due(self):
        self.bind()
        now = dt.datetime.now(dt.timezone.utc)
        task = self.task(due_at=(now + dt.timedelta(hours=3)).isoformat())
        with SessionLocal() as db:
            tg.schedule_deadlines(db, now); tg.schedule_deadlines(db, now)
            self.assertEqual(db.query(tg.TelegramOutbox).filter_by(kind='24h').count(), 1)
            tg.schedule_deadlines(db, now + dt.timedelta(hours=2, minutes=5))
            self.assertEqual(db.query(tg.TelegramOutbox).filter_by(kind='1h').count(), 1)
            row = db.get(models.Task, task['id']); row.due_at = (now + dt.timedelta(days=3)).isoformat(); db.commit()
            for item in db.query(tg.TelegramOutbox).filter(tg.TelegramOutbox.kind != 'assignment'):
                self.assertIsNone(tg.delivery(db, item))
            for status in ['review', 'done']:
                row.status = status; row.due_at = (now + dt.timedelta(minutes=30)).isoformat(); db.commit()
                count = db.query(tg.TelegramOutbox).count(); tg.schedule_deadlines(db, now)
                self.assertEqual(count, db.query(tg.TelegramOutbox).count())

    def test_leader_nudge_permissions_opt_in_counts_and_persistent_cooldown(self):
        self.bind()
        route = f'/projects/{self.project}/telegram/nudge'
        self.assertEqual(self.client.post(route, headers=self.headers['member']).status_code, 403)
        self.assertEqual(self.client.post(route, headers=self.headers['other']).status_code, 403)
        self.client.post(f'/projects/{self.project}/members', headers=self.headers['lead'], json={'username': 'other', 'role': 'qa'})
        r = self.client.post(route, headers=self.headers['lead'])
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json(), {'queued': 1, 'not_connected': 1})
        self.assertEqual(self.client.post(route, headers=self.headers['lead']).status_code, 429)
        with SessionLocal() as db:
            item = db.query(tg.TelegramOutbox).one()
            self.assertIn('просит команду', tg.delivery(db, item)[1])
            self.assertEqual(tg.site_url(self.project), f'https://arcanum-lenom1.msk1.amvera.tech/personal.html?project={self.project}')

    def test_worker_retries_429_and_persists_send_with_only_one_lease(self):
        import httpx
        self.bind(); self.task()
        success = False
        def transport(request):
            method = request.url.path.rsplit('/', 1)[-1]
            if method == 'getMe': return httpx.Response(200, json={'ok': True, 'result': {'username': 'test_bot'}})
            if method == 'sendMessage': return httpx.Response(200, json={'ok': True} if success else {'ok': False, 'error_code': 429, 'parameters': {'retry_after': 30}})
            if method == 'getUpdates': raise asyncio.CancelledError()
            raise AssertionError(method)
        cls = httpx.AsyncClient
        for turn in [0, 1]:
            success = bool(turn); tg.bot_ready = False
            with patch.object(httpx, 'AsyncClient', lambda **kwargs: cls(transport=httpx.MockTransport(transport), **kwargs)):
                with self.assertRaises(asyncio.CancelledError): asyncio.run(tg.run_worker())
            with SessionLocal() as db:
                item = db.query(tg.TelegramOutbox).filter_by(kind='assignment').one()
                self.assertEqual(item.state, 'sent' if success else 'pending')
                self.assertEqual(item.attempts, turn + 1)
                if not success:
                    self.assertGreater(item.next_at, int(__import__('time').time()))
                    item.next_at = 0; db.commit()
                self.assertTrue(tg.lease(db, 'one'))
                self.assertFalse(tg.lease(db, 'two'))
                state = db.get(tg.TelegramWorkerState, 1); state.lease_until = 0; db.commit()

    def test_deleted_or_reassigned_task_cancels_pending_events_even_if_sqlite_reuses_id(self):
        self.bind()
        old = self.task()
        self.client.delete(f'/projects/{self.project}/tasks/{old["id"]}', headers=self.headers['lead'])
        new = self.task(title='Новая задача')
        with SessionLocal() as db:
            items = db.query(tg.TelegramOutbox).order_by(tg.TelegramOutbox.id).all()
            self.assertEqual(items[0].state, 'cancelled')
            self.assertIsNone(tg.delivery(db, items[0]))
            self.assertIn('Новая задача', tg.delivery(db, items[-1])[1])
        route = f'/projects/{self.project}/tasks/{new["id"]}'
        for assignee in [self.users['lead'], self.users['member']]:
            self.assertEqual(self.client.put(route, headers=self.headers['lead'], json={'title': 'Новая задача', 'assignee_id': assignee}).status_code, 200)
        with SessionLocal() as db:
            self.assertEqual(db.query(tg.TelegramOutbox).filter_by(state='pending').count(), 1)

    def test_review_notifies_leader_once_per_submission_and_never_completes_task(self):
        self.bind('lead', 777)
        task = self.task()
        route = f'/projects/{self.project}/tasks/{task["id"]}'
        for _ in range(3):
            r = self.client.patch(route, headers=self.headers['member'], json={'status': 'review'})
            self.assertEqual(r.status_code, 200, r.text)
            self.assertEqual(r.json()['status'], 'review')
        with SessionLocal() as db:
            items = db.query(tg.TelegramOutbox).filter_by(kind='review').all()
            self.assertEqual(len(items), 1)
            self.assertEqual(items[0].user_id, self.users['lead'])
            self.assertIn('ждёт вашей проверки', tg.delivery(db, items[0])[1])
            self.assertTrue(tg.site_url(self.project, task['id']).endswith(f'&review={task["id"]}'))
        self.client.patch(route, headers=self.headers['lead'], json={'status': 'in_progress'})
        self.client.patch(route, headers=self.headers['member'], json={'status': 'review'})
        with SessionLocal() as db:
            self.assertEqual(db.query(tg.TelegramOutbox).filter_by(kind='review', state='pending').count(), 1)
            self.assertEqual(db.query(tg.TelegramOutbox).filter_by(kind='review', state='cancelled').count(), 1)
        self.client.patch(route, headers=self.headers['lead'], json={'status': 'done'})
        with SessionLocal() as db:
            self.assertTrue(all(tg.delivery(db, item) is None for item in db.query(tg.TelegramOutbox).filter_by(kind='review')))

    def test_review_uses_actual_leaders_and_never_leaks_personal_tasks(self):
        self.bind('lead', 777); self.bind('other', 888)
        self.client.post(f'/projects/{self.project}/members', headers=self.headers['lead'], json={'username': 'other', 'role': 'teamlead'})
        task = self.task()
        self.client.patch(f'/projects/{self.project}/tasks/{task["id"]}', headers=self.headers['member'], json={'status': 'review'})
        self.client.post(f'/projects/{self.project}/members', headers=self.headers['lead'], json={'username': 'other', 'role': 'qa'})
        personal = self.client.post(f'/projects/{self.project}/tasks', headers=self.headers['member'], json={'title': 'Личная', 'scope': 'personal'}).json()
        self.client.patch(f'/projects/{self.project}/tasks/{personal["id"]}', headers=self.headers['member'], json={'status': 'review'})
        with SessionLocal() as db:
            self.assertEqual(db.query(tg.TelegramOutbox).filter_by(kind='review').count(), 2)
            other = db.query(tg.TelegramOutbox).filter_by(kind='review', user_id=self.users['other']).one()
            self.assertIsNone(tg.delivery(db, other), 'revoked leader cannot receive task review details')


if __name__ == '__main__':
    unittest.main()
