from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["teams"])


@router.get("/teams")
def list_teams():
    return []


@router.get("/teams/{team_id}/members/{member_id}")
def get_team_member(team_id: int, member_id: int):
    return {}


@router.delete("/members/{member_id}")
def delete_member(member_id: int):
    return None
