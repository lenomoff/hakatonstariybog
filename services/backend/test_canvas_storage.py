"""Real SQLite storage test, independent of FastAPI auth dependencies."""
import unittest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from pydantic import ValidationError
from models import Base, Project
from canvas_storage import CanvasPatch, read_canvas, write_canvas


class CanvasStorageTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        Base.metadata.create_all(self.engine)
        with Session(self.engine) as db:
            db.add_all([Project(id=1,title='One'),Project(id=2,title='Two')]);db.commit()

    def tearDown(self):
        self.engine.dispose()

    def test_roundtrip_and_partial_updates(self):
        with Session(self.engine) as db:
            self.assertEqual(read_canvas(db,1)['status'],'empty')
            write_canvas(db,1,CanvasPatch(problem='Проблема',idea='Идея',target_audience='Аудитория',solution='Решение'))
        with Session(self.engine) as db:
            write_canvas(db,1,CanvasPatch(solution='',idea='Новая идея'))
        with Session(self.engine) as db:
            self.assertEqual(read_canvas(db,1),{'problem':'Проблема','target_audience':'Аудитория','idea':'Новая идея','solution':''})
            self.assertEqual(read_canvas(db,2)['status'],'empty')
            write_canvas(db,2,CanvasPatch(problem='Другое'))
            self.assertEqual(read_canvas(db,2)['idea'],'')
            self.assertEqual(read_canvas(db,1)['problem'],'Проблема')

    def test_invalid_input(self):
        for data in ({'unknown':'x'},{'idea':None},{'idea':1},{'idea':'x'*6001}):
            with self.assertRaises(ValidationError): CanvasPatch(**data)
