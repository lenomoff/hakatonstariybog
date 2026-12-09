from pdlc_workflow import WorkflowPatch, read_workflow, write_workflow
from canvas_storage import CanvasPatch, read_canvas, write_canvas
from fastapi import FastAPI, Depends, HTTPException, status, Request
from pydantic import BaseModel, Field, ConfigDict, model_validator
from workspace import Workspace, read_workspace, write_workspace
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from datetime import timedelta, datetime, timezone
import models, auth
from database import engine, get_db

from collaboration import router as collaboration_router, migrate
from telegram_notifications import router as telegram_router, lifespan as telegram_lifespan
from voice_chat import router as voice_router

migrate(engine)
models.Base.metadata.create_all(bind=engine)
app = FastAPI(title="PDLC Trainer - Backend API", lifespan=telegram_lifespan)


def project_user(request: Request, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    project_id = request.path_params.get("project_id")
    if project_id is not None:
        try:
            project_id = int(project_id)
        except ValueError:
            raise HTTPException(422, "Некорректный ID проекта")
        project = db.get(models.Project, project_id)
        if project is None:
            raise HTTPException(404, "Проект не найден")
        member = db.query(models.ProjectMember).filter_by(project_id=project.id, user_id=current_user.id).first()
        if project.owner_id != current_user.id and member is None:
            raise HTTPException(403, "Нет доступа к проекту")
    return current_user


class Registration(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    username: str = Field(min_length=3, max_length=100, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=72)


class ProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=6000)
    workspace: Workspace | None = None


@app.get("/health")
def health(db: Session = Depends(get_db)):
    from sqlalchemy import text
    db.execute(text("SELECT 1"))
    return {"ok": True, "storage": "database"}


@app.get("/me")
def me(current_user: models.User = Depends(auth.get_current_user)):
    return {"id": current_user.id, "name": current_user.name, "username": current_user.username}


# INTEGRATION: pdlc-backend-api-v1
# INTEGRATION: project-storage
@app.get("/projects/{project_id}/workspace")
def get_workspace(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    return read_workspace(db, db.get(models.Project, project_id))


@app.put("/projects/{project_id}/workspace")
def put_workspace(project_id: int, data: Workspace, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    return write_workspace(db, db.get(models.Project, project_id), data)

# --- АВТОРИЗАЦИЯ ---
@app.post("/register")
def register(data: Registration, db: Session = Depends(get_db)):
    user_data = data.model_dump()
    if len(data.password.encode()) > 72:
        raise HTTPException(422, "Пароль должен занимать не больше 72 байт UTF-8")
    if "username" not in user_data or "password" not in user_data or "name" not in user_data:
        raise HTTPException(status_code=400, detail="Нужны name, username, password")

    db_user = db.query(models.User).filter(models.User.username == user_data["username"]).first()
    if db_user:
        raise HTTPException(status_code=400, detail="Логин уже занят")

    new_user = models.User(
        name=user_data["name"],
        username=user_data["username"],
        hashed_password=auth.get_password_hash(user_data["password"])
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return {"id": new_user.id, "username": new_user.username}

@app.post("/token")
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.username == form_data.username).first()
    if not user or not auth.verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")

    access_token = auth.create_access_token(data={"user_id": user.id})
    return {"access_token": access_token, "token_type": "bearer"}

# --- ПРОЕКТЫ (Защищенные) ---
@app.post("/projects/")
def create_project(data: ProjectCreate, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    project_data = data.model_dump()
    if data.workspace and data.workspace.demo:
        raise HTTPException(422, "Создайте собственный проект вместо учебного примера")
    new_project = models.Project(
        title=project_data["title"],
        description=project_data.get("description", ""),
        owner_id=current_user.id
    )
    db.add(new_project)
    db.flush()

    member = models.ProjectMember(
        project_id=new_project.id,
        user_id=current_user.id,
        role="owner"
    )
    db.add(member)
    if data.workspace:
        write_workspace(db, new_project, data.workspace)
    else:
        db.commit()

    return {"id": new_project.id, "title": new_project.title}

@app.get("/projects/")
def get_projects(db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    # Ищем все проекты, где текущий юзер является создателем ИЛИ участником
    projects = db.query(models.Project).outerjoin(models.ProjectMember).filter(
        (models.Project.owner_id == current_user.id) |
        (models.ProjectMember.user_id == current_user.id)
    ).distinct().all()

    return [{"id": p.id, "title": p.title, "owner_id": p.owner_id} for p in projects]

# --- Canvas, Tasks и т.д. ---
@app.post("/projects/{project_id}/chat")
def save_chat_message(project_id: int, message_data: dict, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    if not isinstance(message_data.get("sender"), str) or not 1 <= len(message_data["sender"]) <= 40 or not isinstance(message_data.get("text"), str) or not 1 <= len(message_data["text"]) <= 64000:
        raise HTTPException(422, "Некорректное сообщение")
    # Проверяем, есть ли у юзера доступ к проекту (он владелец или участник)
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")

    new_msg = models.ChatMessage(project_id=project_id, sender=message_data["sender"], text=message_data["text"])
    db.add(new_msg)
    db.commit()
    return {"status": "saved"}

@app.get("/projects/{project_id}/chat")
def get_chat_history(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    messages = db.query(models.ChatMessage).filter(models.ChatMessage.project_id == project_id).order_by(models.ChatMessage.id).all()
    return [{"sender": m.sender, "text": m.text} for m in messages]

# INTEGRATION: product-canvas
@app.post("/projects/{project_id}/canvas")
def save_canvas(project_id: int, canvas_data: CanvasPatch, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    return write_canvas(db, project_id, canvas_data)

@app.get("/projects/{project_id}/canvas")
def get_canvas(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    return read_canvas(db, project_id)

class SprintInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=200)
    start_date: datetime | None = None
    end_date: datetime | None = None
    @model_validator(mode="after")
    def valid_dates(self):
        if not self.name.strip(): raise ValueError("Укажите название спринта")
        if self.start_date: self.start_date = self.start_date.replace(tzinfo=self.start_date.tzinfo or timezone.utc)
        if self.end_date: self.end_date = self.end_date.replace(tzinfo=self.end_date.tzinfo or timezone.utc)
        if self.start_date and self.end_date and self.end_date <= self.start_date:
            raise ValueError("Конец спринта должен быть позже начала")
        return self

def sprint_json(s):
    return {"id":s.id,"name":s.name,"start_date":s.start_date,"end_date":s.end_date}

@app.post("/projects/{project_id}/sprints")
def create_sprint(project_id: int, sprint_data: SprintInput, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    from collaboration import require_lead
    require_lead(db, db.get(models.Project, project_id), current_user)
    sprint = models.Sprint(project_id=project_id, **sprint_data.model_dump())
    db.add(sprint);db.commit();db.refresh(sprint)
    return sprint_json(sprint)

@app.get("/projects/{project_id}/sprints")
def get_sprints(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    return [sprint_json(s) for s in db.query(models.Sprint).filter_by(project_id=project_id).all()]

# INTEGRATION: team-workspace
app.include_router(collaboration_router)
app.include_router(telegram_router)
app.include_router(voice_router)

# INTEGRATION: pdlc-workflow
@app.get("/projects/{project_id}/workflow")
def get_workflow(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    return read_workflow(db, project_id)

@app.patch("/projects/{project_id}/workflow")
def patch_workflow(project_id: int, data: WorkflowPatch, db: Session = Depends(get_db), current_user: models.User = Depends(project_user)):
    return write_workflow(db, project_id, data)
