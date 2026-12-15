from typing import Literal
"""INTEGRATION: team-workspace — project roles, tasks, private chat and operation-based board."""
import json, re, math, datetime
from uuid import UUID, uuid4
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Column, Integer, String, Text, Boolean, UniqueConstraint, inspect, text, update, func, or_, and_, case
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from database import Base, get_db
from auth import get_current_user
import models
from telegram_notifications import queue_assignment, queue_review, cancel_task_notifications

ROLES = {"teamlead":"Тимлид", "product":"Продукт", "design":"Дизайн", "frontend":"Frontend", "backend":"Backend", "core":"Core", "ai":"ИИ", "qa":"QA", "research":"Исследования", "member":"Участник", "mentor":"Ментор"}
router = APIRouter(prefix="/projects/{project_id}")

class ProjectSettings(Base):
    __tablename__ = 'project_settings'
    project_id = Column(Integer, primary_key=True)
    github_url = Column(String, default='')
    custom_roles = Column(Text, default='{}')

class BoardElement(Base):
    __tablename__ = 'board_elements'
    project_id = Column(Integer, primary_key=True)
    element_id = Column(String, primary_key=True)
    payload = Column(Text)
    version = Column(Integer, default=1)
    deleted = Column(Boolean, default=False)

class BoardOperation(Base):
    __tablename__ = 'board_operations'
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, index=True)
    operation_id = Column(String)
    payload = Column(Text)
    __table_args__ = (UniqueConstraint('project_id','operation_id'),)

class TeamMessage(Base):
    __tablename__ = 'team_messages'
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, index=True)
    author_id = Column(Integer)
    recipient_id = Column(Integer, nullable=True)
    client_id = Column(String)
    text = Column(Text)
    created_at = Column(String)
    __table_args__ = (UniqueConstraint('project_id','author_id','client_id'),)

class AssistantTurn(Base):
    __tablename__ = 'assistant_turns'
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, index=True)
    user_id = Column(Integer)
    intent = Column(String)
    message = Column(Text)
    response = Column(Text)
    created_at = Column(String)

def migrate(engine):
    """Only add columns to the existing tasks table; never reset user data."""
    columns = {'assignee_id':'INTEGER', 'assigned_role':"VARCHAR DEFAULT 'member'", 'due_at':'VARCHAR', 'created_by':'INTEGER', 'scope':"VARCHAR DEFAULT 'team'", 'viewed_at':'VARCHAR', 'started_at':'VARCHAR', 'steps':"TEXT DEFAULT '[]'"}
    with engine.begin() as conn:
        for table, additions in {'tasks':columns,'project_members':{'roles':'TEXT'},'project_settings':{'custom_roles':"TEXT DEFAULT '{}'"}}.items():
            if table not in inspect(conn).get_table_names(): continue
            found={c['name'] for c in inspect(conn).get_columns(table)}
            for name,sql in additions.items():
                if name not in found: conn.execute(text(f'ALTER TABLE {table} ADD COLUMN {name} {sql}'))

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

# INTEGRATION: team-roles — project-local catalog, legacy primary role + all roles.
def project_roles(db, project_id):
    settings=db.get(ProjectSettings,project_id)
    return {**ROLES,**json.loads(settings.custom_roles or '{}')} if settings else dict(ROLES)

def member_roles(row, owner=False):
    roles=json.loads(row.roles) if row.roles else [row.role or 'member']
    return ['teamlead',*[r for r in roles if r not in {'teamlead','owner'}]] if owner else roles

def access(project_id, db, user):
    project = db.get(models.Project, project_id)
    if not project: raise HTTPException(404,'Проект не найден')
    if project.owner_id != user.id and not db.query(models.ProjectMember).filter_by(project_id=project_id,user_id=user.id).first():
        raise HTTPException(403,'Нет доступа к проекту')
    return project

def members(db, project):
    rows = db.query(models.ProjectMember,models.User).join(models.User,models.User.id==models.ProjectMember.user_id).filter(models.ProjectMember.project_id==project.id).all()
    result = {u.id:{'user_id':u.id,'name':u.name,'username':u.username,'role':member_roles(m,u.id==project.owner_id)[0],'roles':member_roles(m,u.id==project.owner_id),'owner':u.id==project.owner_id} for m,u in rows}
    if project.owner_id and project.owner_id not in result:
        u=db.get(models.User,project.owner_id)
        if u: result[u.id]={'user_id':u.id,'name':u.name,'username':u.username,'role':'teamlead','roles':['teamlead'],'owner':True}
    return list(result.values())

def lead(db, project, user):
    return project.owner_id==user.id or any(m['user_id']==user.id and 'teamlead' in m['roles'] for m in members(db,project))

def require_lead(db, project, user):
    if not lead(db,project,user): raise HTTPException(403,'Это действие доступно тимлиду')

def member_ids(db,project): return {m['user_id'] for m in members(db,project)}

class Strict(BaseModel):
    model_config=ConfigDict(extra='forbid')

class SettingsInput(Strict):
    github_url: str = Field(default='',max_length=300)
    @field_validator('github_url')
    @classmethod
    def github(cls,value):
        value=value.strip().rstrip('/')
        if value and not re.fullmatch(r'https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+',value):
            raise ValueError('Нужна ссылка https://github.com/владелец/репозиторий')
        return value

class MemberInput(Strict):
    username: str | None = Field(default=None,max_length=100)
    user_id: int | None = Field(default=None,gt=0)
    role: str | None = None
    roles: list[str] | None = Field(default=None,min_length=1,max_length=20)

class RoleInput(Strict):
    name: str = Field(min_length=1,max_length=60)
    @field_validator('name')
    @classmethod
    def role_name(cls,v):
        v=' '.join(v.split())
        if not v: raise ValueError('Укажите название роли')
        return v

@router.post('/roles')
def create_role(project_id:int,data:RoleInput,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    require_lead(db,access(project_id,db,user),user)
    row=db.get(ProjectSettings,project_id)
    existing=row is not None
    row=row or ProjectSettings(project_id=project_id)
    prior=row.custom_roles
    custom=json.loads(row.custom_roles or '{}')
    if any(label.casefold()==data.name.casefold() for label in {**ROLES,**custom}.values()): raise HTTPException(409,'Такая роль уже есть')
    if len(custom)>=30: raise HTTPException(422,'В проекте уже 30 собственных ролей')
    role_id='role_'+uuid4().hex;custom[role_id]=data.name;encoded=json.dumps(custom,ensure_ascii=False)
    if existing:
        # Do not lose another leader's newly-created role between read and write.
        changed=db.query(ProjectSettings).filter(ProjectSettings.project_id==project_id,ProjectSettings.custom_roles==prior).update({'custom_roles':encoded},synchronize_session=False)
        if changed!=1: db.rollback();raise HTTPException(409,'Список ролей изменился. Повторите создание')
    else:
        row.custom_roles=encoded;db.add(row)
    try: db.commit()
    except IntegrityError:
        db.rollback();raise HTTPException(409,'Настройки изменились. Повторите создание роли')
    return {'id':role_id,'name':data.name,'roles':{**ROLES,**custom}}

@router.get('/settings')
def settings(project_id:int,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    p=access(project_id,db,user);s=db.get(ProjectSettings,project_id)
    return {'github_url':s.github_url if s else '', 'can_manage':lead(db,p,user),'roles':project_roles(db,project_id)}

@router.put('/settings')
def save_settings(project_id:int,data:SettingsInput,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    require_lead(db,access(project_id,db,user),user)
    row=db.get(ProjectSettings,project_id) or ProjectSettings(project_id=project_id)
    row.github_url=data.github_url;db.add(row);db.commit()
    return {'github_url':row.github_url}

@router.get('/members')
def get_members(project_id:int,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    return members(db,access(project_id,db,user))

@router.post('/members')
def add_member(project_id:int,data:MemberInput,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    project=access(project_id,db,user);require_lead(db,project,user)
    target=db.get(models.User,data.user_id) if data.user_id else db.query(models.User).filter_by(username=data.username).first()
    if not target: raise HTTPException(404,'Пользователь не найден. Ему нужно зарегистрироваться на этом сервере')
    if data.role is not None and data.roles is not None: raise HTTPException(422,'Передайте role или roles')
    roles=data.roles if data.roles is not None else [data.role or 'member']
    if len(set(roles))!=len(roles) or any(r not in project_roles(db,project_id) for r in roles): raise HTTPException(422,'Неизвестные или повторяющиеся роли')
    if target.id==project.owner_id and 'teamlead' not in roles: raise HTTPException(422,'Владелец проекта остаётся тимлидом')
    if target.id==project.owner_id: roles=['teamlead',*[r for r in roles if r!='teamlead']]
    row=db.query(models.ProjectMember).filter_by(project_id=project_id,user_id=target.id).first()
    if not row: row=models.ProjectMember(project_id=project_id,user_id=target.id);db.add(row)
    row.role=roles[0];row.roles=json.dumps(roles);db.commit()
    return {'status':'saved','user_id':target.id,'role':row.role,'roles':roles}

# INTEGRATION: team-members — revoke project membership without deleting authored work.
@router.delete('/members/{user_id}')
def remove_member(project_id:int,user_id:int,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    project=access(project_id,db,user);require_lead(db,project,user)
    if user_id==project.owner_id: raise HTTPException(403,'Владельца проекта удалить нельзя')
    if user_id==user.id: raise HTTPException(403,'Нельзя удалить себя из команды')
    row=db.query(models.ProjectMember).filter_by(project_id=project_id,user_id=user_id).first()
    if not row: raise HTTPException(404,'Участник не найден')
    from telegram_notifications import TelegramOutbox
    db.query(TelegramOutbox).filter_by(project_id=project_id,user_id=user_id,state='pending').update({'state':'cancelled'})
    db.delete(row);db.commit()
    return {'status':'removed','user_id':user_id}

class TaskInput(Strict):
    title: str = Field(min_length=1,max_length=200)
    description: str = Field(default='',max_length=6000)
    assignee_id: int | None = Field(default=None,gt=0)
    due_at: str | None = None
    scope: str = 'team'
    sprint_id: int | None = None
    priority: Literal['low','medium','high'] = 'medium'
    steps: list[str] = Field(default_factory=list,max_length=20)
    @field_validator('steps')
    @classmethod
    def steps_valid(cls,v):
        if any(not s.strip() or len(s.strip())>200 for s in v): raise ValueError('Шаг: 1–200 символов')
        return [s.strip() for s in v]
    @field_validator('title')
    @classmethod
    def title_valid(cls,v):
        if not v.strip(): raise ValueError('Укажите задачу')
        return v.strip()
    @field_validator('scope')
    @classmethod
    def scope_valid(cls,v):
        if v not in {'team','personal'}: raise ValueError('Недопустимый список')
        return v
    @field_validator('due_at')
    @classmethod
    def deadline(cls,v):
        if v:
            dt=datetime.datetime.fromisoformat(v.replace('Z','+00:00'))
            if not dt.tzinfo: raise ValueError('Укажите часовой пояс дедлайна')
            return dt.astimezone(datetime.timezone.utc).isoformat()
        return None

def task_json(t):
    return {**{k:getattr(t,k) for k in ['id','title','description','status','priority','assignee_id','assigned_role','due_at','created_by','scope','sprint_id','viewed_at','started_at']},'steps':json.loads(t.steps or '[]')}

def tasks(db,project_id,user):
    return [task_json(t) for t in db.query(models.Task).filter(models.Task.project_id==project_id,or_(models.Task.scope=='team',models.Task.scope==None,models.Task.assignee_id==user.id)).order_by(models.Task.id.desc()).all()]

@router.get('/tasks')
def get_tasks(project_id:int,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    access(project_id,db,user);return tasks(db,project_id,user)

@router.post('/tasks')
def create_task(project_id:int,data:TaskInput,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    project=access(project_id,db,user)
    assignee=user.id if data.scope=='personal' else data.assignee_id
    if assignee and assignee not in member_ids(db,project): raise HTTPException(422,'Исполнитель не входит в команду')
    if assignee and assignee!=user.id: require_lead(db,project,user)
    if data.sprint_id is not None:
        sprint=db.get(models.Sprint,data.sprint_id)
        if not sprint or sprint.project_id!=project_id: raise HTTPException(422,'Спринт относится к другому проекту или не найден')
    role=next((m['role'] for m in members(db,project) if m['user_id']==assignee),'member')
    row=models.Task(project_id=project_id,title=data.title,description=data.description,assignee_id=assignee,assigned_role=role,due_at=data.due_at,created_by=user.id,scope=data.scope,sprint_id=data.sprint_id,priority=data.priority)
    row.steps=json.dumps([{'title':s,'done':False} for s in data.steps])
    db.add(row);db.flush();queue_assignment(db,row);db.commit();db.refresh(row);return task_json(row)

class TaskStatus(Strict):
    status: str
    @field_validator('status')
    @classmethod
    def status_valid(cls,v):
        if v not in {'todo','in_progress','review','done'}: raise ValueError('Неизвестный статус')
        return v

@router.patch('/tasks/{task_id}')
def update_task(project_id:int,task_id:int,data:TaskStatus,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    p=access(project_id,db,user);t=db.get(models.Task,task_id)
    if not t or t.project_id!=project_id: raise HTTPException(404,'Задача не найдена')
    if t.scope=='personal' and t.assignee_id!=user.id: raise HTTPException(403,'Личная задача другого участника')
    if user.id not in {t.assignee_id,t.created_by} and not lead(db,p,user): raise HTTPException(403,'Статус меняет исполнитель или тимлид')
    # INTEGRATION: task-approval — a member cannot bypass the leader through the API.
    if t.scope!='personal' and data.status=='done' and not lead(db,p,user):
        raise HTTPException(403,'Выполнение подтверждает тимлид. Отправьте задачу на проверку')
    if t.scope!='personal' and data.status=='review':
        changed=db.execute(update(models.Task).where(models.Task.id==t.id,models.Task.status!='review').values(status='review')).rowcount
        if changed: queue_review(db,t,user.id)
    else:
        t.status=data.status
    if user.id==t.assignee_id and data.status=='in_progress':
        db.flush()  # Session disables autoflush; activity must see the explicit new status.
        record_activity(db,t,True)
    db.commit();db.refresh(t);return task_json(t)

# INTEGRATION: task-management — leader edits/deletes, private tasks stay private.
def managed_task(project_id,task_id,db,user):
    project=access(project_id,db,user);require_lead(db,project,user)
    task=db.get(models.Task,task_id)
    if not task or task.project_id!=project_id: raise HTTPException(404,'Задача не найдена')
    if task.scope=='personal' and task.assignee_id!=user.id: raise HTTPException(403,'Личная задача другого участника')
    return project,task

@router.put('/tasks/{task_id}')
def edit_task(project_id:int,task_id:int,data:TaskInput,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    project,task=managed_task(project_id,task_id,db,user)
    if data.scope!=(task.scope or 'team'): raise HTTPException(422,'Список задачи нельзя изменить')
    assignee=user.id if data.scope=='personal' else data.assignee_id
    if assignee and assignee not in member_ids(db,project): raise HTTPException(422,'Исполнитель не входит в команду')
    if data.sprint_id is not None:
        sprint=db.get(models.Sprint,data.sprint_id)
        if not sprint or sprint.project_id!=project_id: raise HTTPException(422,'Спринт относится к другому проекту или не найден')
    reassigned=assignee!=task.assignee_id
    if reassigned:
        cancel_task_notifications(db,task)
        task.viewed_at=None;task.started_at=None;task.status='todo'
    prior={}
    for step in json.loads(task.steps or '[]'): prior.setdefault(step['title'],[]).append(step['done'])
    task.steps=json.dumps([{'title':s,'done':prior[s].pop(0) if prior.get(s) else False} for s in data.steps])
    task.title=data.title;task.description=data.description;task.due_at=data.due_at;task.priority=data.priority
    task.assignee_id=assignee;task.assigned_role=next((m['role'] for m in members(db,project) if m['user_id']==assignee),'member');task.sprint_id=data.sprint_id
    if reassigned: queue_assignment(db,task,actor_id=user.id)
    db.commit();db.refresh(task);return task_json(task)

@router.delete('/tasks/{task_id}')
def delete_task(project_id:int,task_id:int,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    _,task=managed_task(project_id,task_id,db,user)
    cancel_task_notifications(db,task,deleted=True)
    db.delete(task);db.commit();return {'status':'deleted','id':task_id}

# INTEGRATION: task-activity — explicit assignee actions, never a polling side effect.
def assigned_task(project_id,task_id,db,user):
    access(project_id,db,user);task=db.get(models.Task,task_id)
    if not task or task.project_id!=project_id: raise HTTPException(404,'Задача не найдена')
    if task.assignee_id!=user.id: raise HTTPException(403,'Действие доступно исполнителю задачи')
    return task

def record_activity(db,task,started=False):
    # COALESCE preserves the first receipt even when two browser tabs act together.
    values={'viewed_at':func.coalesce(models.Task.viewed_at,now())}
    if started:
        values['started_at']=case((models.Task.status!='done',func.coalesce(models.Task.started_at,now())),else_=models.Task.started_at)
        values['status']=case((models.Task.status=='todo','in_progress'),else_=models.Task.status)
    db.execute(update(models.Task).where(models.Task.id==task.id).values(**values))

class TaskActivity(Strict):
    event: str
    @field_validator('event')
    @classmethod
    def event_valid(cls,v):
        if v not in {'viewed','started'}: raise ValueError('Неизвестное действие')
        return v

@router.post('/tasks/{task_id}/activity')
def task_activity(project_id:int,task_id:int,data:TaskActivity,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    task=assigned_task(project_id,task_id,db,user)
    record_activity(db,task,data.event=='started');db.commit();db.refresh(task);return task_json(task)

class TaskStep(Strict):
    done: bool = Field(strict=True)

@router.patch('/tasks/{task_id}/steps/{step_index}')
def update_task_step(project_id:int,task_id:int,step_index:int,data:TaskStep,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    task=assigned_task(project_id,task_id,db,user);steps=json.loads(task.steps or '[]')
    if step_index<0 or step_index>=len(steps): raise HTTPException(422,'Шаг не найден')
    steps[step_index]['done']=data.done;task.steps=json.dumps(steps)
    record_activity(db,task,True);db.commit();db.refresh(task);return task_json(task)

class MessageInput(Strict):
    text: str = Field(min_length=1,max_length=4000)
    recipient_id: int | None = Field(default=None,gt=0)
    client_id: str = Field(min_length=1,max_length=80)
    @field_validator('text')
    @classmethod
    def nonempty(cls,v):
        if not v.strip(): raise ValueError('Пустое сообщение')
        return v.strip()

def message_json(row,db):
    author=db.get(models.User,row.author_id)
    return {'id':row.id,'author_id':row.author_id,'name':author.name if author else 'Участник','recipient_id':row.recipient_id,'text':row.text,'created_at':row.created_at}

def messages(db,project_id,user,recipient_id):
    q=db.query(TeamMessage).filter_by(project_id=project_id)
    if recipient_id is None: q=q.filter(TeamMessage.recipient_id==None)
    else: q=q.filter(or_(and_(TeamMessage.author_id==user.id,TeamMessage.recipient_id==recipient_id),and_(TeamMessage.author_id==recipient_id,TeamMessage.recipient_id==user.id)))
    return [message_json(r,db) for r in reversed(q.order_by(TeamMessage.id.desc()).limit(100).all())]

@router.post('/messages')
def send_message(project_id:int,data:MessageInput,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    p=access(project_id,db,user)
    if data.recipient_id is not None and (data.recipient_id not in member_ids(db,p) or data.recipient_id==user.id): raise HTTPException(422,'Выберите другого участника команды')
    existing=db.query(TeamMessage).filter_by(project_id=project_id,author_id=user.id,client_id=data.client_id).first()
    if existing: return message_json(existing,db)
    row=TeamMessage(project_id=project_id,author_id=user.id,recipient_id=data.recipient_id,client_id=data.client_id,text=data.text,created_at=now())
    db.add(row)
    try: db.commit()
    except IntegrityError:
        db.rollback();row=db.query(TeamMessage).filter_by(project_id=project_id,author_id=user.id,client_id=data.client_id).one()
    return message_json(row,db)

def board_payload(value):
    if not isinstance(value,dict) or value.get('type') not in {'note','stroke','arrow'}: raise HTTPException(422,'Некорректный элемент доски')
    def num(key,default=0):
        n=value.get(key,default)
        if isinstance(n,bool) or not isinstance(n,(int,float)) or not math.isfinite(n) or abs(n)>100000: raise HTTPException(422,'Некорректные координаты')
        return n
    color=value.get('color','blue')
    if color not in {'blue','gold','green','red'}: raise HTTPException(422,'Неизвестный цвет')
    common={'type':value['type'],'color':color}
    if value['type']=='note':
        label=value.get('text','')
        if not isinstance(label,str) or not 1<=len(label)<=400: raise HTTPException(422,'Текст заметки: 1–400 символов')
        return {**common,'x':num('x'),'y':num('y'),'text':label}
    if value['type']=='arrow':
        linked={}
        for key in ['from_id','to_id']:
            if key in value:
                if not isinstance(value[key],str) or not 1<=len(value[key])<=80: raise HTTPException(422,'Некорректная связь')
                linked[key]=value[key]
        return {**common,**{k:num(k) for k in ['x1','y1','x2','y2']},**linked}
    points=value.get('points',[])
    if not isinstance(points,list) or not 2<=len(points)<=1200: raise HTTPException(422,'Некорректный штрих')
    if any(not isinstance(p,list) or len(p)!=2 or any(isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v) or abs(v)>100000 for v in p) for p in points): raise HTTPException(422,'Некорректные точки')
    return {**common,'points':points}

class BoardOp(Strict):
    operation_id: str = Field(min_length=1,max_length=80)
    element_id: str = Field(min_length=1,max_length=80)
    expected_version: int = Field(default=0,ge=0)
    kind: str = 'put'
    element: dict | None = None

class BoardBatch(Strict):
    operations: list[BoardOp] = Field(min_length=1,max_length=60)

@router.post('/board/operations')
def board_operations(project_id:int,data:BoardBatch,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    access(project_id,db,user);results=[]
    for op in data.operations:
        old=db.query(BoardOperation).filter_by(project_id=project_id,operation_id=op.operation_id).first()
        if old:
            saved=json.loads(old.payload)
            same=saved['element_id']==op.element_id and saved['version']==op.expected_version+1 and saved['deleted']==(op.kind=='delete') and op.kind in {'put','delete'}
            if same and op.kind=='put': same=saved['element']==board_payload(op.element)
            if not same: raise HTTPException(409,'Этот запрос уже сохранён с другим содержимым. Обновите доску; текст черновика остаётся в форме')
            results.append(saved);continue
        if op.kind not in {'put','delete'}: raise HTTPException(422,'Неизвестная операция')
        element=board_payload(op.element) if op.kind=='put' else None
        row=db.get(BoardElement,(project_id,op.element_id))
        if not row:
            if op.expected_version or op.kind=='delete': raise HTTPException(409,'Доска изменилась. Обновите её и повторите')
            if db.query(BoardElement).filter_by(project_id=project_id,deleted=False).count()>=2000: raise HTTPException(422,'На доске уже 2000 элементов. Удалите лишние')
            row=BoardElement(project_id=project_id,element_id=op.element_id,payload=json.dumps(element),version=1,deleted=False);db.add(row)
            try: db.flush()
            except IntegrityError: db.rollback();raise HTTPException(409,'Элемент уже изменён другим участником')
        else:
            changed=db.execute(update(BoardElement).where(BoardElement.project_id==project_id,BoardElement.element_id==op.element_id,BoardElement.version==op.expected_version).values(payload=json.dumps(element),version=op.expected_version+1,deleted=op.kind=='delete'))
            if not changed.rowcount: raise HTTPException(409,'Элемент уже изменён другим участником. Ваш черновик остаётся на экране')
        result={'element_id':op.element_id,'version':op.expected_version+1,'deleted':op.kind=='delete','element':element}
        event=BoardOperation(project_id=project_id,operation_id=op.operation_id,payload=json.dumps(result));db.add(event);db.flush();results.append(result)
    db.commit();return {'operations':results}

@router.get('/collaboration/state')
def state(project_id:int,after:int=Query(default=-1,ge=-1),recipient_id:int|None=None,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    p=access(project_id,db,user)
    if recipient_id is not None and recipient_id not in member_ids(db,p): raise HTTPException(422,'Участник не найден')
    cursor=db.query(func.max(BoardOperation.id)).filter_by(project_id=project_id).scalar() or 0
    if after<0:
        elements=[{'element_id':r.element_id,'version':r.version,'deleted':r.deleted,'element':json.loads(r.payload)} for r in db.query(BoardElement).filter_by(project_id=project_id).all()]
    else:
        elements=[json.loads(r.payload) for r in db.query(BoardOperation).filter(BoardOperation.project_id==project_id,BoardOperation.id>after,BoardOperation.id<=cursor).order_by(BoardOperation.id).all()]
    s=db.get(ProjectSettings,project_id)
    return {'project_id':project_id,'me':user.id,'can_manage':lead(db,p,user),'members':members(db,p),'roles':project_roles(db,project_id),'github_url':s.github_url if s else '', 'sprints':[{'id':s.id,'name':s.name} for s in db.query(models.Sprint).filter_by(project_id=project_id).all()],'tasks':tasks(db,project_id,user),'messages':messages(db,project_id,user,recipient_id),'board':elements,'cursor':cursor}

class TurnInput(Strict):
    intent: str = Field(max_length=30)
    message: str = Field(min_length=1,max_length=6000)
    response: dict

@router.get('/assistant-history')
def get_history(project_id:int,intent:str='personal',db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    access(project_id,db,user)
    return [{'id':r.id,'message':r.message,'response':json.loads(r.response),'created_at':r.created_at} for r in reversed(db.query(AssistantTurn).filter_by(project_id=project_id,user_id=user.id,intent=intent).order_by(AssistantTurn.id.desc()).limit(20).all())]

@router.post('/assistant-history')
def save_history(project_id:int,data:TurnInput,db:Session=Depends(get_db),user:models.User=Depends(get_current_user)):
    access(project_id,db,user)
    payload=json.dumps(data.response,ensure_ascii=False)
    if len(payload)>32000: raise HTTPException(422,'Слишком большой ответ')
    row=AssistantTurn(project_id=project_id,user_id=user.id,intent=data.intent,message=data.message,response=payload,created_at=now());db.add(row);db.commit()
    return {'id':row.id}
