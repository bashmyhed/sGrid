"""Start the isolated seeded API used by the Playwright webServer fixture."""

import tempfile
from pathlib import Path

import uvicorn

from sehrms.app import create_app
from sehrms.demo import seed_demo

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        database = Path(directory) / "browser.sqlite3"
        seed_demo(database, "browser-test-password")
        uvicorn.run(
            create_app(database), host="127.0.0.1", port=18100, access_log=False
        )
