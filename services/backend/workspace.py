"""INTEGRATION: project-storage — complete UI state, without generated artifacts."""
import json
from typing import Annotated
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Column, ForeignKey, Integer, Text
from database import Base

ShortText = Annotated[str, Field(max_length=6000)]


class Hypothesis(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: ShortText
    confirm: ShortText
    reject: ShortText


class Workspace(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=100)
    idea: ShortText
    demo: bool = False
    answers: list[ShortText] = Field(min_length=3, max_length=3)
    hypotheses: list[Hypothesis] = Field(max_length=50)
    questions: list[Annotated[str, Field(max_length=3000)]] = Field(max_length=50)
    audience: ShortText


class WorkspaceState(Base):
    __tablename__ = "workspace_states"
    project_id = Column(Integer, ForeignKey("projects.id"), primary_key=True)
    payload = Column(Text, nullable=False)


def read_workspace(db, project):
    state = db.get(WorkspaceState, project.id)
    fields = json.loads(state.payload) if state else {
        "demo": False, "answers": ["", "", ""], "hypotheses": [],
        "questions": [], "audience": "",
    }
    return {"name": project.title, "idea": project.description or "", **fields}


def write_workspace(db, project, data):
    if data.demo:
        from fastapi import HTTPException
        raise HTTPException(422, "Учебный пример нельзя сохранять как исследование команды")
    project.title, project.description = data.name, data.idea
    state = db.get(WorkspaceState, project.id)
    if state is None:
        state = WorkspaceState(project_id=project.id)
        db.add(state)
    state.payload = json.dumps(data.model_dump(exclude={"name", "idea"}), ensure_ascii=False)
    db.commit()
    return read_workspace(db, project)
