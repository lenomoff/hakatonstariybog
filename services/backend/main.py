# INTEGRATION: backend-api
from fastapi import FastAPI, Depends, HTTPException
from sqlalchemy.orm import Session
import models
from database import engine, get_db

# Создаем таблицы в БД при запуске
models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="PDLC Trainer - Backend API")

@app.get("/health")
def health_check():
    return {"status": "ok", "message": "Бэкенд работает!"}

@app.post("/projects/")
def create_project(project_data: dict, db: Session = Depends(get_db)):
    if "title" not in project_data:
        raise HTTPException(status_code=400, detail="Нужно поле 'title'")
    
    new_project = models.Project(
        title=project_data["title"],
        description=project_data.get("description", "")
    )
    db.add(new_project)
    db.commit()
    db.refresh(new_project)
    return {"id": new_project.id, "title": new_project.title}

@app.get("/projects/")
def get_projects(db: Session = Depends(get_db)):
    projects = db.query(models.Project).all()
    return [{"id": p.id, "title": p.title, "description": p.description} for p in projects]

@app.post("/projects/{project_id}/chat")
def save_chat_message(project_id: int, message_data: dict, db: Session = Depends(get_db)):
    if "sender" not in message_data or "text" not in message_data:
        raise HTTPException(status_code=400, detail="Нужны поля 'sender' и 'text'")
    
    new_msg = models.ChatMessage(
        project_id=project_id,
        sender=message_data["sender"],
        text=message_data["text"]
    )
    db.add(new_msg)
    db.commit()
    return {"status": "saved", "message_id": new_msg.id}

@app.get("/projects/{project_id}/chat")
def get_chat_history(project_id: int, db: Session = Depends(get_db)):
    messages = db.query(models.ChatMessage).filter(models.ChatMessage.project_id == project_id).all()
    return [{"sender": m.sender, "text": m.text, "time": m.created_at} for m in messages]