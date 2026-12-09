from fastapi import APIRouter
from sqlmodel import Session, select

from app.models import Member

router = APIRouter(prefix="/api", tags=["members"])


@router.get("/members")
def list_members(session: Session):
    return session.exec(select(Member)).all()
