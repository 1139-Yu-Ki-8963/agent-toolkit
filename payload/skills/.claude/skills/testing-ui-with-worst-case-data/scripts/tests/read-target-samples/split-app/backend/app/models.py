from sqlmodel import Field, SQLModel


class Member(SQLModel, table=True):
    __tablename__ = "members"
    id: int = Field(primary_key=True)
    name: str


class Team(SQLModel, table=True):
    id: int = Field(primary_key=True)


class MemberView(SQLModel):
    name: str
