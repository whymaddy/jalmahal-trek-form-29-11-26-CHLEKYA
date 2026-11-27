import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import server  # noqa: E402

server.init_storage()


class handler(server.AppHandler):
    """Vercel Python Serverless Function entrypoint."""

    pass
