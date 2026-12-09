from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from datetime import timedelta
import models, auth
from database import engine, get_db

models.Base.metadata.create_all(bind=engine)
app = FastAPI(title="PDLC Trainer - Backend API")

# --- АВТОРИЗАЦИЯ ---
@app.post("/register")
def register(user_data: dict, db: Session = Depends(get_db)):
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
def create_project(project_data: dict, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    new_project = models.Project(
        title=project_data["title"],
        description=project_data.get("description", ""),
        owner_id=current_user.id 
    )
    db.add(new_project)
    db.commit()
    db.refresh(new_project)

    member = models.ProjectMember(
        project_id=new_project.id,
        user_id=current_user.id,
        role="owner"
    )
    db.add(member)
    db.commit()
    
    return {"id": new_project.id, "title": new_project.title}

@app.get("/projects/")
def get_projects(db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    # Ищем все проекты, где текущий юзер является создателем ИЛИ участником
    projects = db.query(models.Project).outerjoin(models.ProjectMember).filter(
        (models.Project.owner_id == current_user.id) | 
        (models.ProjectMember.user_id == current_user.id)
    ).distinct().all()
    
    return [{"id": p.id, "title": p.title, "owner_id": p.owner_id} for p in projects]

# --- Canvas, Tasks и т.д. ---
@app.post("/projects/{project_id}/chat")
def save_chat_message(project_id: int, message_data: dict, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    # Проверяем, есть ли у юзера доступ к проекту (он владелец или участник)
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    
    new_msg = models.ChatMessage(project_id=project_id, sender=message_data["sender"], text=message_data["text"])
    db.add(new_msg)
    db.commit()
    return {"status": "saved"}

@app.get("/projects/{project_id}/chat")
def get_chat_history(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    messages = db.query(models.ChatMessage).filter(models.ChatMessage.project_id == project_id).all()
    return [{"sender": m.sender, "text": m.text} for m in messages]

@app.post("/projects/{project_id}/canvas")
def save_canvas(project_id: int, canvas_data: dict, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    canvas = db.query(models.Canvas).filter(models.Canvas.project_id == project_id).first()
    if not canvas:
        canvas = models.Canvas(project_id=project_id)
        db.add(canvas)
    canvas.problem = canvas_data.get("problem", canvas.problem)
    canvas.target_audience = canvas_data.get("target_audience", canvas.target_audience)
    canvas.idea = canvas_data.get("idea", canvas.idea)
    canvas.solution = canvas_data.get("solution", canvas.solution)
    db.commit()
    return {"status": "saved"}

@app.get("/projects/{project_id}/canvas")
def get_canvas(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    canvas = db.query(models.Canvas).filter(models.Canvas.project_id == project_id).first()
    if not canvas:
        return {"status": "empty"}
    return {"problem": canvas.problem, "target_audience": canvas.target_audience}

@app.post("/projects/{project_id}/tasks")
def create_task(project_id: int, task_data: dict, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    task = models.Task(project_id=project_id, title=task_data["title"], sprint_id=task_data.get("sprint_id"))
    db.add(task)
    db.commit()
    return {"id": task.id, "title": task.title}

@app.get("/projects/{project_id}/tasks")
def get_tasks(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    tasks = db.query(models.Task).filter(models.Task.project_id == project_id).all()
    
    result = []
    for index, t in enumerate(tasks):
        result.append({
            "task_number": index + 1, 
            "title": t.title,
            "status": t.status,
            "priority": t.priority if hasattr(t, 'priority') else "medium"
        })
    
    return result

@app.post("/projects/{project_id}/sprints")
def create_sprint(project_id: int, sprint_data: dict, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    sprint = models.Sprint(project_id=project_id, name=sprint_data["name"])
    db.add(sprint)
    db.commit()
    return {"id": sprint.id, "name": sprint.name}

@app.get("/projects/{project_id}/sprints")
def get_sprints(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    sprints = db.query(models.Sprint).filter(models.Sprint.project_id == project_id).all()
    return [{"sprint_number": index + 1, "name": s.name} for index, s in enumerate(sprints)]

# --- КОМАНДА ПРОЕКТА ---
@app.post("/projects/{project_id}/members")
def add_project_member(project_id: int, member_data: dict, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    if "user_id" not in member_data:
        raise HTTPException(status_code=400, detail="Нужно поле 'user_id'")
    
    # Проверяем, не добавлен ли уже
    existing = db.query(models.ProjectMember).filter(
        models.ProjectMember.project_id == project_id,
        models.ProjectMember.user_id == member_data["user_id"]
    ).first()
    
    if existing:
        return {"status": "already_member"}
        
    member = models.ProjectMember(
        project_id=project_id, 
        user_id=member_data["user_id"],
        role=member_data.get("role", "member")
    )
    db.add(member)
    db.commit()
    return {"status": "added", "member_id": member.id}

@app.get("/projects/{project_id}/members")
def get_project_members(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(auth.get_current_user)):
    members = db.query(models.ProjectMember).filter(models.ProjectMember.project_id == project_id).all()
    result = []
    for m in members:
        user = db.query(models.User).filter(models.User.id == m.user_id).first()
        result.append({
            "user_id": user.id,
            "name": user.name,
            "role": m.role
        })
    return result