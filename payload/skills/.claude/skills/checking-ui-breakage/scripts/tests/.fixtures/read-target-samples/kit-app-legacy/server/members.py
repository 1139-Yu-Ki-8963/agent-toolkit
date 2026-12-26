def members_view(db):
    return db.execute("SELECT name FROM members").fetchall()
