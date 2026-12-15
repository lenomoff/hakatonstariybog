"""INTEGRATION: telegram-notifications — opt-in binding, durable outbox, long polling."""
import asyncio
import contextlib
import datetime as dt
import hashlib
import os
import secrets
import time
from contextlib import asynccontextmanager
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import Column, Integer, String, Text, or_, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import get_current_user
from database import Base, SessionLocal, get_db
import models

router = APIRouter()
bot_username = ''
bot_ready = False


class TelegramLink(Base):
    __tablename__ = 'telegram_links'
    user_id = Column(Integer, primary_key=True)
    chat_id = Column(String, unique=True, nullable=True)
    version = Column(String, nullable=False)
    code_hash = Column(String, unique=True, nullable=True)
    expires_at = Column(Integer, default=0)


class TelegramOutbox(Base):
    __tablename__ = 'telegram_outbox'
    id = Column(Integer, primary_key=True)
    event_key = Column(String, unique=True, nullable=False)
    user_id = Column(Integer, index=True)
    link_version = Column(String)
    project_id = Column(Integer)
    task_id = Column(Integer, nullable=True)
    kind = Column(String)
    due_at = Column(String, nullable=True)
    actor = Column(String)
    state = Column(String, default='pending')
    attempts = Column(Integer, default=0)
    next_at = Column(Integer, default=0)
    created_at = Column(Integer)


class TelegramWorkerState(Base):
    __tablename__ = 'telegram_worker_state'
    id = Column(Integer, primary_key=True)
    offset = Column(Integer, default=0)
    owner = Column(String, default='')
    lease_until = Column(Integer, default=0)


def configured():
    return bool(os.environ.get('TELEGRAM_BOT_TOKEN', '').strip())


def site_url(project_id, review_task=None):
    # One trusted deployment URL, never a URL supplied by a message/user.
    root = os.environ.get('APP_PUBLIC_URL', 'https://arcanum-lenom1.msk1.amvera.tech').rstrip('/')
    return f'{root}/personal.html?project={project_id}' + (f'&review={review_task}' if review_task else '')


def queue(db, user_id, project_id, kind, event_key, task=None, actor=''):
    link = db.get(TelegramLink, user_id)
    if not link or not link.chat_id:
        return False
    if db.query(TelegramOutbox.id).filter_by(event_key=event_key).first():
        return False
    db.add(TelegramOutbox(event_key=event_key, user_id=user_id, link_version=link.version,
        project_id=project_id, task_id=task.id if task else None, kind=kind,
        due_at=task.due_at if task else None, actor=actor[:100], created_at=int(time.time())))
    return True


def queue_assignment(db, task, actor_id=None):
    if actor_id is None:
        actor_id = task.created_by
    if task.scope != 'personal' and task.assignee_id and task.assignee_id != actor_id:
        queue(db, task.assignee_id, task.project_id, 'assignment', f'assignment:{task.id}:{uuid4()}', task)


def queue_review(db, task, actor_id):
    from collaboration import members
    project = db.get(models.Project, task.project_id)
    db.execute(update(TelegramOutbox).where(TelegramOutbox.project_id == task.project_id,
        TelegramOutbox.task_id == task.id, TelegramOutbox.kind == 'review',
        TelegramOutbox.state == 'pending').values(state='cancelled'))
    batch = str(uuid4())
    for member in members(db, project):
        if 'teamlead' in member['roles'] and member['user_id'] != actor_id:
            queue(db, member['user_id'], task.project_id, 'review', f'review:{task.id}:{batch}:{member["user_id"]}', task)


def cancel_task_notifications(db, task, deleted=False):
    rows = db.query(TelegramOutbox).filter_by(project_id=task.project_id, task_id=task.id)
    if not deleted:
        rows = rows.filter(TelegramOutbox.kind.in_(['assignment', 'review']), TelegramOutbox.state == 'pending')
    for item in rows:
        if item.state == 'pending':
            item.state = 'cancelled'
        if deleted:
            # SQLite may reuse a deleted task ID; retire its deduplication keys too.
            item.event_key += ':retired:' + str(uuid4())


def schedule_deadlines(db, now=None):
    now = now or dt.datetime.now(dt.timezone.utc)
    for task in db.query(models.Task).filter(models.Task.status.in_(['todo', 'in_progress']), models.Task.due_at != None, models.Task.assignee_id != None):
        try:
            due = dt.datetime.fromisoformat(task.due_at.replace('Z', '+00:00'))
            if due.tzinfo is None:
                continue
            seconds = (due - now).total_seconds()
        except (ValueError, TypeError):
            continue
        if not 0 < seconds <= 86400:
            continue
        window = '1h' if seconds <= 3600 else '24h'
        key = f'deadline:{task.id}:{task.assignee_id}:{task.due_at}:{window}'
        queue(db, task.assignee_id, task.project_id, window, key, task)
    db.commit()


def delivery(db, item):
    from collaboration import member_ids
    if item.state != 'pending':
        return None
    link = db.get(TelegramLink, item.user_id)
    project = db.get(models.Project, item.project_id)
    if not link or not link.chat_id or link.version != item.link_version or not project or item.user_id not in member_ids(db, project):
        return None
    if item.kind == 'nudge':
        if time.time() - item.created_at > 3600:
            return None
        return link.chat_id, f'{item.actor} просит команду зайти в ARCANUM.\nПроект: {project.title[:200]}'
    task = db.get(models.Task, item.task_id)
    if item.kind == 'review':
        from collaboration import lead
        reviewer = db.get(models.User, item.user_id)
        if not task or task.project_id != item.project_id or task.scope == 'personal' or task.status != 'review' or not reviewer or not lead(db, project, reviewer):
            return None
        assignee = db.get(models.User, task.assignee_id) if task.assignee_id else None
        return link.chat_id, f'Задание сдано — ждёт вашей проверки\n{task.title[:200]}\nИсполнитель: {assignee.name[:100] if assignee else "Не назначен"}\nПроект: {project.title[:200]}'
    if not task or task.project_id != item.project_id or task.assignee_id != item.user_id or task.status not in {'todo', 'in_progress'}:
        return None
    if item.kind != 'assignment' and task.due_at != item.due_at:
        return None
    if item.kind in {'24h', '1h'}:
        seconds = (dt.datetime.fromisoformat(task.due_at.replace('Z', '+00:00')) - dt.datetime.now(dt.timezone.utc)).total_seconds()
        if seconds <= 0 or (item.kind == '24h' and seconds <= 3600):
            return None
    prefix = 'Вам назначено задание' if item.kind == 'assignment' else ('До дедлайна осталось не больше часа' if item.kind == '1h' else 'Дедлайн в ближайшие 24 часа')
    deadline = 'Без срока'
    if task.due_at:
        due = dt.datetime.fromisoformat(task.due_at.replace('Z', '+00:00'))
        deadline = due.astimezone(dt.timezone(dt.timedelta(hours=5))).strftime('%d.%m.%Y %H:%M') + ' (Екатеринбург, UTC+5)'
    return link.chat_id, f'{prefix}\n{task.title[:200]}\nПроект: {project.title[:200]}\nСрок: {deadline}'


@router.get('/telegram/status')
def status(db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    link = db.get(TelegramLink, user.id)
    return {'configured': configured(), 'available': configured() and bot_ready,
        'connected': bool(link and link.chat_id), 'bot_username': bot_username,
        'reminders': 'За 24 часа и за 1 час до дедлайна'}


@router.post('/telegram/link')
def start_link(db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    if not configured() or not bot_ready:
        raise HTTPException(503, 'Telegram-бот ещё не подключён. Тимлиду нужно добавить токен в Amvera.')
    code = secrets.token_urlsafe(24)
    link = db.get(TelegramLink, user.id)
    if not link:
        link = TelegramLink(user_id=user.id, version=str(uuid4()))
        db.add(link)
    link.code_hash = hashlib.sha256(code.encode()).hexdigest()
    link.expires_at = int(time.time()) + 600
    db.commit()
    return {'url': f'https://t.me/{bot_username}?start={code}', 'expires_in': 600}


@router.delete('/telegram/link')
def unlink(db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    link = db.get(TelegramLink, user.id)
    if link:
        link.chat_id = None
        link.code_hash = None
        link.expires_at = 0
        link.version = str(uuid4())
        db.commit()
    return {'connected': False}


@router.post('/projects/{project_id}/telegram/nudge')
def nudge(project_id: int, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    from collaboration import access, require_lead, member_ids
    project = access(project_id, db, user)
    require_lead(db, project, user)
    if not configured() or not bot_ready:
        raise HTTPException(503, 'Telegram-бот ещё не подключён. Добавьте токен в Amvera.')
    now = int(time.time())
    # Persistent cooldown applies across tabs and leader accounts in the project.
    latest = db.query(TelegramOutbox).filter_by(project_id=project_id, kind='nudge').order_by(TelegramOutbox.created_at.desc()).first()
    if latest and now - latest.created_at < 300:
        raise HTTPException(429, 'Команду уже позвали. Повторить можно через 5 минут.')
    ids = member_ids(db, project) - {user.id}
    count = 0
    batch = now // 300
    for user_id in ids:
        count += queue(db, user_id, project_id, 'nudge', f'nudge:{project_id}:{batch}:{user_id}', actor=user.name)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(429, 'Команду уже позвали. Повторите через 5 минут.')
    return {'queued': count, 'not_connected': len(ids) - count}


def consume_update(db, event):
    message = event.get('message') or {}
    chat = message.get('chat') or {}
    if chat.get('type') != 'private' or chat.get('id') != (message.get('from') or {}).get('id'):
        return None
    chat_id = str(chat['id'])
    text = message.get('text', '')
    if not text.startswith('/start '):
        return chat_id, 'Подключите Telegram в настройках ARCANUM и нажмите «Запустить» по полученной ссылке.'
    code = text.split(' ', 1)[1].strip()
    if not 20 <= len(code) <= 64:
        return chat_id, 'Ссылка недействительна. Получите новую в настройках ARCANUM.'
    link = db.query(TelegramLink).filter_by(code_hash=hashlib.sha256(code.encode()).hexdigest()).first()
    if not link or link.expires_at <= time.time():
        return chat_id, 'Ссылка истекла или уже использована. Получите новую в настройках ARCANUM.'
    occupied = db.query(TelegramLink).filter_by(chat_id=chat_id).first()
    if occupied and occupied.user_id != link.user_id:
        return chat_id, 'Этот Telegram уже привязан к другому аккаунту ARCANUM. Сначала отключите его там.'
    link.chat_id = chat_id
    link.code_hash = None
    link.expires_at = 0
    link.version = str(uuid4())
    db.commit()
    return chat_id, 'Telegram подключён. Здесь будут новые задания, напоминания за 24 часа и за час до срока, а также приглашения тимлида.'


def lease(db, owner):
    row = db.get(TelegramWorkerState, 1)
    if not row:
        db.add(TelegramWorkerState(id=1))
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
    now = int(time.time())
    acquired = db.execute(update(TelegramWorkerState).where(TelegramWorkerState.id == 1,
        or_(TelegramWorkerState.owner == owner, TelegramWorkerState.lease_until < now)).values(owner=owner, lease_until=now + 120)).rowcount
    db.commit()
    return bool(acquired)


async def run_worker():
    global bot_username, bot_ready
    token = os.environ['TELEGRAM_BOT_TOKEN'].strip()
    owner = str(uuid4())
    async with httpx.AsyncClient(timeout=25) as client:
        async def call(method, body):
            r = await client.post(f'https://api.telegram.org/bot{token}/{method}', json=body)
            return r.json()
        try:
            while True:
                try:
                    with SessionLocal() as db:
                        if not lease(db, owner):
                            await asyncio.sleep(5)
                            continue
                        if not bot_ready:
                            me = await call('getMe', {})
                            if not me.get('ok'):
                                raise RuntimeError('Telegram configuration')
                            bot_username = me['result']['username']
                            bot_ready = True
                        schedule_deadlines(db)
                        pending = db.query(TelegramOutbox).filter_by(state='pending').filter(TelegramOutbox.next_at <= time.time()).order_by(TelegramOutbox.id).limit(10).all()
                        for item in pending:
                            lease(db, owner)
                            target = delivery(db, item)
                            if not target:
                                item.state = 'cancelled'
                                db.commit()
                                continue
                            chat_id, text = target
                            result = await call('sendMessage', {'chat_id': chat_id, 'text': text,
                                'reply_markup': {'inline_keyboard': [[{'text': 'Открыть ARCANUM', 'url': site_url(item.project_id, item.task_id if item.kind == 'review' else None)}]]}})
                            item.attempts += 1
                            if result.get('ok'):
                                item.state = 'sent'
                            elif result.get('error_code') in {400, 403}:
                                item.state = 'failed'
                                link = db.get(TelegramLink, item.user_id)
                                if result.get('error_code') == 403 and link and link.version == item.link_version:
                                    link.chat_id = None
                                    link.version = str(uuid4())
                            else:
                                retry = result.get('parameters', {}).get('retry_after', min(3600, 30 * 2 ** min(item.attempts, 7)))
                                item.next_at = int(time.time()) + max(5, int(retry))
                            db.commit()
                        lease(db, owner)
                        cursor = db.get(TelegramWorkerState, 1)
                        updates = await call('getUpdates', {'offset': cursor.offset, 'timeout': 10, 'allowed_updates': ['message']})
                        if not updates.get('ok'):
                            raise RuntimeError('Telegram polling')
                        for event in updates.get('result', []):
                            reply = consume_update(db, event)
                            cursor.offset = event['update_id'] + 1
                            db.commit()
                            if reply:
                                await call('sendMessage', {'chat_id': reply[0], 'text': reply[1]})
                except asyncio.CancelledError:
                    raise
                except Exception:
                    # Do not log exceptions/URLs: httpx errors can contain the bot token.
                    print('Telegram temporarily unavailable; retrying. Tasks remain saved.', flush=True)
                    await asyncio.sleep(15)
        finally:
            bot_ready = False
            with SessionLocal() as db:
                db.execute(update(TelegramWorkerState).where(TelegramWorkerState.id == 1, TelegramWorkerState.owner == owner).values(lease_until=0))
                db.commit()


@asynccontextmanager
async def lifespan(app):
    worker = asyncio.create_task(run_worker()) if configured() else None
    try:
        yield
    finally:
        if worker:
            worker.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await worker
