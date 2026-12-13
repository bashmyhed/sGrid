from shutil import copyfile

import pytest
from fastapi.testclient import TestClient

from sehrms.app import create_app
from sehrms.demo import seed_demo


@pytest.fixture(scope="session")
def template(tmp_path_factory):
    path = tmp_path_factory.mktemp("demo") / "seed.sqlite3"
    seed_demo(path, "test-password")
    return path


@pytest.fixture
def database(tmp_path, template):
    path = tmp_path / "test.sqlite3"
    copyfile(template, path)
    return path


@pytest.fixture
def api(database):
    with TestClient(create_app(database)) as client:
        yield client


@pytest.fixture
def auth(api):
    def login(name):
        response = api.post(
            "/auth/login",
            json={"email": f"{name}@demo.invalid", "password": "test-password"},
        )
        assert response.status_code == 200, response.text
        return {"Authorization": "Bearer " + response.json()["access_token"]}

    return login
