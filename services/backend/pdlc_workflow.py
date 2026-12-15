"""INTEGRATION: pdlc-workflow — manual evidence and planning, isolated partial writes."""
import json
from typing import Annotated
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Column, ForeignKey, Integer, Text
from sqlalchemy.dialects.sqlite import insert
from database import Base

TextValue = Annotated[str, Field(max_length=6000)]

class Record(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=200)
    detail: TextValue = ""
    evidence: TextValue = ""
    outcome: TextValue = ""
    @field_validator("title")
    @classmethod
    def nonempty_title(cls, value):
        if not value.strip(): raise ValueError("Укажите название записи")
        return value.strip()

class WorkflowPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    goals: list[Record] = Field(default_factory=list, max_length=40)
    interviews: list[Record] = Field(default_factory=list, max_length=40)
    stories: list[Record] = Field(default_factory=list, max_length=40)
    sprints: list[Record] = Field(default_factory=list, max_length=40)
    daily: list[Record] = Field(default_factory=list, max_length=40)
    demo: list[Record] = Field(default_factory=list, max_length=40)
    retro: list[Record] = Field(default_factory=list, max_length=40)

class WorkflowState(Base):
    __tablename__ = "pdlc_workflow"
    project_id = Column(Integer, ForeignKey("projects.id"), primary_key=True)
    payload = Column(Text, nullable=False)

def read_workflow(db, project_id):
    state = db.get(WorkflowState, project_id)
    return WorkflowPatch.model_validate(json.loads(state.payload) if state else {}).model_dump()

def write_workflow(db, project_id, patch):
    # Each category is written independently; another category is never overwritten.
    # SQLite's write lock keeps read/merge/write atomic within this transaction.
    from sqlalchemy import text
    db.execute(text("BEGIN IMMEDIATE"))
    data = {**read_workflow(db, project_id), **patch.model_dump(exclude_unset=True)}
    stmt = insert(WorkflowState).values(project_id=project_id, payload=json.dumps(data, ensure_ascii=False))
    db.execute(stmt.on_conflict_do_update(index_elements=["project_id"], set_={"payload": stmt.excluded.payload}))
    db.commit()
    return data
