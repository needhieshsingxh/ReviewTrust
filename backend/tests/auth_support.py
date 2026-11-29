ORIGIN = "http://127.0.0.1:3000"
PASSWORD = "a strong testing password"


def register(client, name, origin=ORIGIN):
    response = client.post("/api/auth/register", headers={"Origin": origin}, json={
        "name": name, "email": f"{name.lower()}@example.com", "password": PASSWORD,
    })
    assert response.status_code == 201, response.text
    cookie = response.headers["set-cookie"].split(";", 1)[0]
    client.cookies.clear()
    return response.json()["user"], {"Origin": origin, "Cookie": cookie}
