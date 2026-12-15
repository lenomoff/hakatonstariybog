"""INTEGRATION: meeting-voice — bounded ephemeral signaling, existing project authorization."""
import json
import base64
import binascii
import os
import time
from collections import deque
from itertools import count
from threading import RLock
from typing import Literal
from uuid import UUID, uuid4
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy.orm import Session
from auth import get_current_user
from database import get_db
from collaboration import access, member_ids
import models

router = APIRouter(prefix='/projects/{project_id}/voice')
TTL = 25
_rooms = {}
_lock = RLock()
_sequence = count(1)

class Strict(BaseModel):
    model_config = ConfigDict(extra='forbid')

class Mute(Strict):
    muted: bool

class AudioPacket(Strict):
    pcm: str = Field(min_length=4, max_length=8536)

    @model_validator(mode='after')
    def valid_pcm(self):
        try:
            data = base64.b64decode(self.pcm, validate=True)
        except (ValueError, binascii.Error):
            raise ValueError('Некорректный аудиопакет')
        if not 2 <= len(data) <= 6400 or len(data) % 2:
            raise ValueError('Нужен PCM16LE mono 16kHz, максимум 200 мс')
        return self

class Candidate(Strict):
    candidate: str = Field(max_length=4096)
    sdpMid: str | None = Field(default=None, max_length=256)
    sdpMLineIndex: int | None = Field(default=None, ge=0, le=50)
    usernameFragment: str | None = Field(default=None, max_length=256)

class Signal(Strict):
    to: UUID
    type: Literal['offer', 'answer', 'candidate']
    sdp: str | None = Field(default=None, min_length=1, max_length=32000)
    candidate: Candidate | None = None

    @model_validator(mode='after')
    def content(self):
        if self.type == 'candidate':
            if self.candidate is None or self.sdp is not None:
                raise ValueError('Нужен ICE-кандидат')
        elif self.sdp is None or self.candidate is not None:
            raise ValueError('Нужно SDP-описание')
        return self

def permission(project_id: int, db: Session = Depends(get_db), user: models.User = Depends(get_current_user)):
    project = access(project_id, db, user)
    return project_id, user, member_ids(db, project)

def ice_servers():
    try:
        raw = os.getenv('VOICE_ICE_SERVERS') or '[{"urls":"stun:stun.l.google.com:19302"}]'
        if len(raw) > 16000: raise ValueError()
        servers = json.loads(raw)
        if not isinstance(servers, list) or len(servers) > 8: raise ValueError()
        for server in servers:
            if not isinstance(server, dict) or set(server) - {'urls','username','credential'}: raise ValueError()
            urls = server.get('urls')
            urls = [urls] if isinstance(urls, str) else urls
            if not isinstance(urls, list) or not 1 <= len(urls) <= 8: raise ValueError()
            if any(not isinstance(u, str) or len(u) > 1024 or not u.startswith(('stun:','stuns:','turn:','turns:')) for u in urls): raise ValueError()
            if any(not isinstance(server.get(k,''), str) or len(server.get(k,'')) > 1024 for k in ('username','credential')): raise ValueError()
            if any(u.startswith(('turn:','turns:')) for u in urls) and not all(server.get(k) for k in ('username','credential')): raise ValueError()
        return servers
    except (ValueError, TypeError):
        raise HTTPException(503, 'Голосовая связь не настроена. Обратитесь к тимлиду.')

def room_for(pid, allowed):
    now = time.monotonic()
    for key, room in list(_rooms.items()):
        for peer, row in list(room.items()):
            if now - row['seen'] > TTL or (key == pid and row['user_id'] not in allowed):
                del room[peer]
        if not room: del _rooms[key]
    return _rooms.get(pid, {})

def own(room, peer, user):
    row = room.get(str(peer))
    if not row: raise HTTPException(410, 'Разговор завершён. Подключитесь снова.')
    if row['user_id'] != user.id: raise HTTPException(403, 'Чужое голосовое подключение')
    return row

def peers(room):
    return [{'peer_id': k, 'user_id': v['user_id'], 'name': v['name'], 'muted': v['muted']} for k,v in room.items()]

@router.post('/join')
def join(identity=Depends(permission)):
    pid, user, allowed = identity
    config = ice_servers()
    with _lock:
        room = room_for(pid, allowed)
        if any(row['user_id'] == user.id for row in room.values()): raise HTTPException(409, 'Вы уже в разговоре в другой вкладке. Выйдите из него или подождите 25 секунд.')
        if len(room) >= 7: raise HTTPException(409, 'В разговоре уже 7 участников.')
        if pid not in _rooms and len(_rooms) >= 64: raise HTTPException(503, 'Голосовые комнаты заняты. Попробуйте позже.')
        peer = str(uuid4())
        relay = any(r.get('relay') for r in room.values())
        room[peer] = {'user_id': user.id, 'name': user.name, 'muted': True, 'seen': time.monotonic(), 'signals': deque(), 'sent': deque(), 'relay': relay, 'audio': deque(maxlen=8), 'audio_sent': deque()}
        _rooms[pid] = room
        return {'peer_id': peer, 'peers': peers(room), 'ice_servers': config, 'poll_ms': 900, 'relay': relay}

@router.get('/{peer_id}')
def poll(peer_id: UUID, after: int = Query(default=0, ge=0), after_audio: int = Query(default=0, ge=0), identity=Depends(permission)):
    pid, user, allowed = identity
    with _lock:
        room = room_for(pid, allowed); row = own(room, peer_id, user)
        row['seen'] = time.monotonic()
        while row['signals'] and row['signals'][0]['id'] <= after: row['signals'].popleft()
        signals = list(row['signals'])
        while row['audio'] and (row['audio'][0]['id'] <= after_audio or time.monotonic() - row['audio'][0]['at'] > 1.5): row['audio'].popleft()
        audio = [{k:v for k,v in a.items() if k != 'at'} for a in row['audio'] if a['from'] in room and not room[a['from']]['muted']]
        return {'peers': peers(room), 'signals': signals, 'cursor': signals[-1]['id'] if signals else after, 'relay': row['relay'], 'audio': audio, 'audio_cursor': audio[-1]['id'] if audio else after_audio}

@router.post('/{peer_id}/relay')
def enable_relay(peer_id: UUID, identity=Depends(permission)):
    pid, user, allowed = identity
    with _lock:
        room = room_for(pid, allowed); own(room, peer_id, user)
        for row in room.values():
            row['relay'] = True
            row['signals'].clear()
        return {'ok': True}

@router.post('/{peer_id}/audio')
def relay_audio(peer_id: UUID, data: AudioPacket, identity=Depends(permission)):
    pid, user, allowed = identity
    with _lock:
        room = room_for(pid, allowed); row = own(room, peer_id, user)
        if not row['relay'] or row['muted']: raise HTTPException(403, 'Микрофон выключен или резервный канал не включён')
        now = time.monotonic()
        while row['audio_sent'] and row['audio_sent'][0] <= now - 1: row['audio_sent'].popleft()
        if len(row['audio_sent']) >= 8: raise HTTPException(429, 'Слишком частые аудиопакеты')
        row['audio_sent'].append(now)
        packet = {'id': next(_sequence), 'from': str(peer_id), 'pcm': data.pcm, 'at': now}
        for target, receiver in room.items():
            if target != str(peer_id): receiver['audio'].append(packet)
        return {'ok': True}

@router.patch('/{peer_id}')
def mute(peer_id: UUID, data: Mute, identity=Depends(permission)):
    pid, user, allowed = identity
    with _lock:
        room = room_for(pid, allowed); row = own(room, peer_id, user)
        row['muted'] = data.muted
        if data.muted:
            for receiver in room.values():
                receiver['audio'] = deque((p for p in receiver['audio'] if p['from'] != str(peer_id)), maxlen=8)
        return {'ok': True}

@router.post('/{peer_id}/signals')
def signal(peer_id: UUID, data: Signal, identity=Depends(permission)):
    pid, user, allowed = identity
    with _lock:
        room = room_for(pid, allowed); row = own(room, peer_id, user)
        if row['relay']: return {'ok': True}
        to = str(data.to)
        if to == str(peer_id) or to not in room: raise HTTPException(404, 'Участник вышел из разговора')
        now = time.monotonic()
        while row['sent'] and row['sent'][0] < now - 10: row['sent'].popleft()
        if len(row['sent']) >= 120 or len(room[to]['signals']) >= 128: raise HTTPException(429, 'Слишком много сигналов. Подключитесь снова.')
        row['sent'].append(now)
        payload = data.model_dump(mode='json', exclude_none=True); payload.pop('to')
        room[to]['signals'].append({'id': next(_sequence), 'from': str(peer_id), **payload})
        return {'ok': True}

@router.delete('/{peer_id}')
def leave(peer_id: UUID, identity=Depends(permission)):
    pid, user, allowed = identity
    with _lock:
        room = room_for(pid, allowed); own(room, peer_id, user)
        del room[str(peer_id)]
        if not room: _rooms.pop(pid, None)
        return {'ok': True}
