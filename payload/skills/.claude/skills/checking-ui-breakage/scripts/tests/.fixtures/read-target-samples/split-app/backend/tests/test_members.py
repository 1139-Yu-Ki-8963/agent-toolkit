def test_list(client):
    assert client.get("/api/members").status_code == 200
