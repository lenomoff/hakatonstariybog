from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Text
from sqlalchemy.orm import relationship
import datetime
from database import Base

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    username = Column(String, unique=True, index=True) # <-- ИЗМЕНЕНО (было email)
    hashed_password = Column(String)
    role = Column(String, default="student")

    memberships = relationship("ProjectMember", back_populates="user")
    owned_projects = relationship("Project", back_populates="owner")

class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String)
    description = Column(String)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    owner = relationship("User", back_populates="owned_projects")
    chats = relationship("ChatMessage", back_populates="project", cascade="all, delete-orphan")
    canvas = relationship("Canvas", back_populates="project", uselist=False, cascade="all, delete-orphan")
    research_plan = relationship("ResearchPlan", back_populates="project", uselist=False, cascade="all, delete-orphan")
    sprints = relationship("Sprint", back_populates="project", cascade="all, delete-orphan")
    tasks = relationship("Task", back_populates="project", cascade="all, delete-orphan")
    members = relationship("ProjectMember", back_populates="project", cascade="all, delete-orphan")

class ProjectMember(Base):
    __tablename__ = "project_members"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    user_id = Column(Integer, ForeignKey("users.id"))
    role = Column(String, default="member")
    roles = Column(Text, nullable=True)  # Legacy role remains the first role for older clients.

    project = relationship("Project", back_populates="members")
    user = relationship("User", back_populates="memberships")

class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    sender = Column(String)
    text = Column(String)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    project = relationship("Project", back_populates="chats")

class Canvas(Base):
    __tablename__ = "canvas"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), unique=True)
    problem = Column(Text, default="")
    target_audience = Column(Text, default="")
    idea = Column(Text, default="")
    solution = Column(Text, default="")
    project = relationship("Project", back_populates="canvas")

class ResearchPlan(Base):
    __tablename__ = "research_plans"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), unique=True)
    hypotheses = Column(Text, default="")
    questions = Column(Text, default="")
    methods = Column(Text, default="")
    project = relationship("Project", back_populates="research_plan")

class Task(Base):
    __tablename__ = "tasks"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    sprint_id = Column(Integer, ForeignKey("sprints.id"), nullable=True)
    title = Column(String)
    description = Column(Text, default="")
    status = Column(String, default="todo")
    priority = Column(String, default="medium")
    assignee_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    assigned_role = Column(String, default="member")
    due_at = Column(String, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    scope = Column(String, default="team")
    viewed_at = Column(String, nullable=True)
    started_at = Column(String, nullable=True)
    steps = Column(Text, default="[]")
    project = relationship("Project", back_populates="tasks")
    sprint = relationship("Sprint", back_populates="tasks")

class Sprint(Base):
    __tablename__ = "sprints"
    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"))
    name = Column(String)
    start_date = Column(DateTime, nullable=True)
    end_date = Column(DateTime, nullable=True)
    project = relationship("Project", back_populates="sprints")
    tasks = relationship("Task", back_populates="sprint")
