"""INTEGRATION: product-canvas — validated partial writes to the existing SQLite Canvas table."""
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy.dialects.sqlite import insert
from models import Canvas


class CanvasPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    problem: str = Field(default="", max_length=6000)
    target_audience: str = Field(default="", max_length=6000)
    idea: str = Field(default="", max_length=6000)
    solution: str = Field(default="", max_length=6000)


def write_canvas(db, project_id, data: CanvasPatch):
    changes = data.model_dump(exclude_unset=True)
    if changes:
        # Atomic upsert on the existing unique project_id: unrelated blocks are not overwritten.
        stmt = insert(Canvas).values(project_id=project_id, **changes)
        db.execute(stmt.on_conflict_do_update(index_elements=["project_id"], set_=changes))
        db.commit()
    return {"status": "saved"}


def read_canvas(db, project_id):
    canvas = db.query(Canvas).filter(Canvas.project_id == project_id).first()
    fields = {key: (getattr(canvas, key, "") or "") for key in CanvasPatch.model_fields}
    return fields if canvas else {"status": "empty", **fields}
