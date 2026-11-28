import base64
import hashlib
import hmac
import json
import mimetypes
import os
import queue
import re
import secrets
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
IS_VERCEL = bool(os.environ.get("VERCEL"))
DATA_DIR = Path("/tmp/chlekya_data") if IS_VERCEL else BASE_DIR / "data"
UPLOADS_DIR = Path("/tmp/chlekya_uploads") if IS_VERCEL else BASE_DIR / "uploads"
DB_PATH = DATA_DIR / "registrations.db"
ENV_PATH = BASE_DIR / ".env"

MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB per image
ALLOWED_IMAGE_EXTS = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


def load_env(path: Path) -> dict[str, str]:
    """Load key=value pairs from a .env file into a dictionary."""
    env: dict[str, str] = {}
    if not path.exists():
        return env
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        env[key] = value
    return env


ENV = {**load_env(ENV_PATH), **os.environ}
PORT = int(ENV.get("PORT", "8100"))
ADMIN_SECRET_PATH = ENV.get("ADMIN_SECRET_PATH", "sure-admin-portal").strip("/")
ADMIN_PASSWORD = ENV.get("ADMIN_PASSWORD", "Surechltehai")
SESSION_SECRET = hashlib.sha256(f"chlekya-session:{ADMIN_PASSWORD}".encode("utf-8")).digest()

# Connected SSE admin listeners for real-time database updates
SSE_CLIENTS: set[queue.Queue] = set()
SSE_LOCK = threading.Lock()


def broadcast_admin_event(event_name: str, payload: dict) -> None:
    """Push a real-time event to all connected admin SSE clients."""
    msg = f"event: {event_name}\ndata: {json.dumps(payload)}\n\n".encode("utf-8")
    with SSE_LOCK:
        for q in list(SSE_CLIENTS):
            try:
                q.put_nowait(msg)
            except Exception:
                pass


def init_storage() -> None:
    """Create required directories and initialize SQLite schema."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS registrations (
                id TEXT PRIMARY KEY,
                entry_type TEXT NOT NULL,
                amount INTEGER NOT NULL,
                p1_name TEXT NOT NULL,
                p1_gender TEXT NOT NULL,
                p1_selfie TEXT NOT NULL,
                p1_mobile TEXT NOT NULL,
                p1_email TEXT NOT NULL,
                p1_terms_accepted INTEGER NOT NULL,
                p2_name TEXT,
                p2_gender TEXT,
                p2_selfie TEXT,
                p2_mobile TEXT,
                p2_email TEXT,
                p2_terms_accepted INTEGER,
                note TEXT DEFAULT '',
                payment_screenshot TEXT NOT NULL,
                messaged INTEGER NOT NULL DEFAULT 0,
                payment_status TEXT NOT NULL DEFAULT 'pending',
                remark TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def create_session_token() -> str:
    """Generate a signed admin session token valid for 24 hours."""
    exp = str(int(time.time()) + 86400)
    sig = hmac.new(SESSION_SECRET, exp.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{exp}.{sig}"


def verify_session_token(token: str) -> bool:
    """Verify HMAC signature and expiry of an admin session token."""
    if not token or "." not in token:
        return False
    exp_str, sig = token.split(".", 1)
    if not exp_str.isdigit():
        return False
    if int(exp_str) < int(time.time()):
        return False
    expected = hmac.new(SESSION_SECRET, exp_str.encode("utf-8"), hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected)


def save_data_url_image(data_url: str, prefix: str) -> str:
    """Decode a base64 image data URL, validate size/type, and save to uploads/."""
    match = re.match(r"^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$", data_url.strip(), re.DOTALL)
    if not match:
        raise ValueError("Invalid image format. Please upload a valid image file.")
    mime_type = match.group(1).lower()
    ext = ALLOWED_IMAGE_EXTS.get(mime_type)
    if not ext:
        raise ValueError(f"Unsupported image type: {mime_type}")
    try:
        raw_bytes = base64.b64decode(match.group(2), validate=True)
    except Exception as exc:
        raise ValueError("Corrupted image data.") from exc
    if len(raw_bytes) == 0 or len(raw_bytes) > MAX_IMAGE_BYTES:
        raise ValueError("Image must be between 1 byte and 10 MB.")
    filename = f"{prefix}-{uuid.uuid4().hex[:12]}{ext}"
    (UPLOADS_DIR / filename).write_bytes(raw_bytes)
    return filename


def validate_person(person: dict, label: str) -> dict:
    """Validate required fields for a single registrant."""
    if not isinstance(person, dict):
        raise ValueError(f"{label} details are missing.")
    name = str(person.get("name", "")).strip()
    gender = str(person.get("gender", "")).strip().lower()
    mobile = re.sub(r"\s+", "", str(person.get("mobile", "")).strip())
    email = str(person.get("email", "")).strip()
    selfie = str(person.get("selfie", "")).strip()
    terms_accepted = bool(person.get("termsAccepted", False))

    if not name:
        raise ValueError(f"{label}: Name is required.")
    if len(name) > 50:
        raise ValueError(f"{label}: Name must be within 50 characters.")
    if gender not in ("male", "female"):
        raise ValueError(f"{label}: Please select Male or Female.")
    if not selfie:
        raise ValueError(f"{label}: Selfie upload is required.")
    if not re.match(r"^[0-9]{10}$", mobile):
        raise ValueError(f"{label}: Enter a valid 10-digit mobile number.")
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise ValueError(f"{label}: Enter a valid email address.")
    if len(email) > 50:
        raise ValueError(f"{label}: Email must be within 50 characters.")
    if not terms_accepted:
        raise ValueError(f"{label}: You must accept the Terms and Conditions.")

    return {
        "name": name,
        "gender": gender,
        "mobile": mobile,
        "email": email,
        "selfie": selfie,
        "terms_accepted": 1,
    }


class AppHandler(BaseHTTPRequestHandler):
    """HTTP handler serving static UI, registration API, and admin endpoints."""

    server_version = "RegistrationServer/1.0"

    def log_message(self, format: str, *args) -> None:
        # Keep console output concise
        print(f"[{datetime.now().strftime('%H:%M:%S')}] {self.address_string()} - {format % args}")

    def send_json(self, status: int, payload: dict | list) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, file_path: Path, cache_control: str = "no-cache") -> None:
        if not file_path.exists() or not file_path.is_file():
            self.send_json(404, {"error": "Not found"})
            return
        mime_type, _ = mimetypes.guess_type(str(file_path))
        if not mime_type:
            mime_type = "application/octet-stream"
        data = file_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        self.wfile.write(data)

    def read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 35 * 1024 * 1024:
            raise ValueError("Invalid request size.")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def is_admin_authenticated(self) -> bool:
        auth_header = self.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            return verify_session_token(auth_header[7:].strip())
        cookie_header = self.headers.get("Cookie", "")
        for part in cookie_header.split(";"):
            if "=" in part:
                k, v = part.strip().split("=", 1)
                if k == "admin_token":
                    return verify_session_token(v)
        return False

    def do_GET(self) -> None:
        path = urlparse(self.path).path

        if path == "/" or path == "/index.html":
            self.send_file(PUBLIC_DIR / "index.html")
            return
        if path == f"/{ADMIN_SECRET_PATH}" or path == f"/{ADMIN_SECRET_PATH}/":
            self.send_file(PUBLIC_DIR / "admin.html")
            return
        if path == "/api/config":
            self.send_json(
                200,
                {
                    "upiId": ENV.get("UPI_ID", "udayupmanyu21@oksbi"),
                    "payMobileNumber": ENV.get("WHATSAPP_NUMBER", "8302272624"),
                    "whatsappNumber": ENV.get("WHATSAPP_NUMBER", "8302272624"),
                    "whatsappMessagePrefix": ENV.get(
                        "WHATSAPP_MESSAGE_PREFIX",
                        "Hello! I have submitted my trek registration and payment screenshot.",
                    ),
                    "singlePrice": int(ENV.get("SINGLE_PRICE", "199")),
                    "couplePrice": int(ENV.get("COUPLE_PRICE", "299")),
                    "trackDetailsImage": ENV.get(
                        "TRACK_DETAILS_IMAGE",
                        "https://res.cloudinary.com/zkzi4ahx/image/upload/v1795860950/6836c0c2-e861-49ed-b796-46199d321856.png",
                    ),
                    "qr199Image": ENV.get(
                        "QR_199_IMAGE",
                        "https://res.cloudinary.com/zkzi4ahx/image/upload/v1795859943/uday_199.png",
                    ),
                    "qr299Image": ENV.get(
                        "QR_299_IMAGE",
                        "https://res.cloudinary.com/zkzi4ahx/image/upload/v1795860066/uday_299.png",
                    ),
                    "instagramUrl": ENV.get("INSTAGRAM_URL", "https://www.instagram.com/chlekya.in/"),
                    "whatsappCommunityUrl": ENV.get(
                        "WHATSAPP_COMMUNITY_URL",
                        "https://chat.whatsapp.com/BZeO28YYMa2DEaE3juJGtk?s=qt&p=a&iam=2",
                    ),
                },
            )
            return

        if path == "/api/admin/stream":
            if not self.is_admin_authenticated():
                self.send_json(401, {"error": "Unauthorized"})
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "keep-alive")
            self.end_headers()
            q: queue.Queue = queue.Queue(maxsize=50)
            with SSE_LOCK:
                SSE_CLIENTS.add(q)
            try:
                self.wfile.write(b"event: connected\ndata: {\"ok\":true}\n\n")
                self.wfile.flush()
                while True:
                    try:
                        msg = q.get(timeout=20)
                        self.wfile.write(msg)
                        self.wfile.flush()
                    except queue.Empty:
                        self.wfile.write(b": keepalive\n\n")
                        self.wfile.flush()
            except Exception:
                pass
            finally:
                with SSE_LOCK:
                    SSE_CLIENTS.discard(q)
            return

        if path == "/api/admin/registrations":
            if not self.is_admin_authenticated():
                self.send_json(401, {"error": "Unauthorized"})
                return
            with sqlite3.connect(DB_PATH) as conn:
                conn.row_factory = sqlite3.Row
                rows = conn.execute(
                    "SELECT * FROM registrations ORDER BY created_at DESC"
                ).fetchall()
            items = [dict(row) for row in rows]
            self.send_json(200, {"registrations": items})
            return

        if path.startswith("/uploads/"):
            if not self.is_admin_authenticated():
                self.send_json(401, {"error": "Unauthorized"})
                return
            rel = path[len("/uploads/"):]
            if "/" in rel or "\\" in rel or ".." in rel:
                self.send_json(403, {"error": "Forbidden"})
                return
            self.send_file(UPLOADS_DIR / rel, cache_control="private, max-age=3600")
            return

        # Serve static files from public/
        clean_rel = path.lstrip("/")
        if clean_rel in ("styles.css", "app.js", "admin.js", "firebase-config.js") or clean_rel.startswith("assets/"):
            target = (PUBLIC_DIR / clean_rel).resolve()
            if PUBLIC_DIR.resolve() in target.parents:
                self.send_file(target)
                return

        self.send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        path = urlparse(self.path).path

        if path == "/api/register":
            try:
                body = self.read_json_body()
                entry_type = str(body.get("entryType", "")).strip().lower()
                if entry_type not in ("single", "couple"):
                    raise ValueError("Invalid entry type.")

                p1 = validate_person(body.get("person1"), "Primary Form" if entry_type == "single" else "Left Form")
                p2 = None
                if entry_type == "couple":
                    p2 = validate_person(body.get("person2"), "Right Form")
                    if p1["gender"] == p2["gender"]:
                        raise ValueError("Couple entry must have one Male and one Female.")

                screenshot_data = str(body.get("paymentScreenshot", "")).strip()
                if not screenshot_data:
                    raise ValueError("Payment screenshot is required before submitting.")

                note = str(body.get("note", "")).strip()[:500]
                amount = int(ENV.get("SINGLE_PRICE", "199")) if entry_type == "single" else int(ENV.get("COUPLE_PRICE", "299"))

                p1_selfie_file = save_data_url_image(p1["selfie"], "selfie-p1")
                p2_selfie_file = save_data_url_image(p2["selfie"], "selfie-p2") if p2 else None
                screenshot_file = save_data_url_image(screenshot_data, "payment")

                client_id = str(body.get("id", "")).strip()
                reg_id = client_id if re.match(r"^REG-[A-Z0-9]{8}$", client_id) else f"REG-{uuid.uuid4().hex[:8].upper()}"
                created_at = datetime.now(timezone.utc).isoformat()

                with sqlite3.connect(DB_PATH) as conn:
                    conn.execute(
                        """
                        INSERT INTO registrations (
                            id, entry_type, amount,
                            p1_name, p1_gender, p1_selfie, p1_mobile, p1_email, p1_terms_accepted,
                            p2_name, p2_gender, p2_selfie, p2_mobile, p2_email, p2_terms_accepted,
                            note, payment_screenshot, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            reg_id,
                            entry_type,
                            amount,
                            p1["name"],
                            p1["gender"],
                            p1_selfie_file,
                            p1["mobile"],
                            p1["email"],
                            p1["terms_accepted"],
                            p2["name"] if p2 else None,
                            p2["gender"] if p2 else None,
                            p2_selfie_file,
                            p2["mobile"] if p2 else None,
                            p2["email"] if p2 else None,
                            p2["terms_accepted"] if p2 else None,
                            note,
                            screenshot_file,
                            created_at,
                        ),
                    )
                    conn.commit()

                broadcast_admin_event("new_registration", {"id": reg_id, "entryType": entry_type, "amount": amount})
                self.send_json(201, {"id": reg_id, "createdAt": created_at, "amount": amount})
            except ValueError as err:
                self.send_json(400, {"error": str(err)})
            except Exception as err:
                self.send_json(500, {"error": f"Server error: {err}"})
            return

        if path == "/api/admin/login":
            try:
                body = self.read_json_body()
                password = str(body.get("password", ""))
                if not hmac.compare_digest(password, ADMIN_PASSWORD):
                    self.send_json(401, {"error": "Incorrect password."})
                    return
                token = create_session_token()
                resp = json.dumps({"token": token}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(resp)))
                self.send_header("Set-Cookie", f"admin_token={token}; Path=/; HttpOnly; SameSite=Strict")
                self.end_headers()
                self.wfile.write(resp)
            except Exception:
                self.send_json(400, {"error": "Invalid login request."})
            return

        if path == "/api/admin/clear-database":
            if not self.is_admin_authenticated():
                self.send_json(401, {"error": "Unauthorized"})
                return
            try:
                with sqlite3.connect(DB_PATH) as conn:
                    conn.execute("DELETE FROM registrations")
                    conn.commit()
                broadcast_admin_event("database_cleared", {})
                self.send_json(200, {"ok": True, "message": "Database cleared successfully."})
            except Exception as err:
                self.send_json(500, {"error": f"Failed to clear database: {err}"})
            return

        if path == "/api/admin/toggle-registration":
            if not self.is_admin_authenticated():
                self.send_json(401, {"error": "Unauthorized"})
                return
            try:
                body = self.read_json_body()
                is_open = bool(body.get("isOpen", True))
                broadcast_admin_event("registration_toggle", {"isOpen": is_open})
                self.send_json(200, {"ok": True, "isOpen": is_open})
            except Exception as err:
                self.send_json(500, {"error": str(err)})
            return

        self.send_json(404, {"error": "Not found"})

    def do_PATCH(self) -> None:
        path = urlparse(self.path).path
        if path.startswith("/api/admin/registrations/"):
            if not self.is_admin_authenticated():
                self.send_json(401, {"error": "Unauthorized"})
                return
            reg_id = path[len("/api/admin/registrations/"):].strip()
            if not re.match(r"^REG-[A-F0-9]{8}$", reg_id):
                self.send_json(400, {"error": "Invalid registration ID"})
                return
            try:
                body = self.read_json_body()
                messaged = 1 if body.get("messaged") else 0
                payment_status = str(body.get("payment_status", "pending")).lower()
                if payment_status not in ("pending", "accepted", "rejected"):
                    raise ValueError("Invalid payment status")
                remark = str(body.get("remark", "")).strip()[:1000]

                with sqlite3.connect(DB_PATH) as conn:
                    cur = conn.execute(
                        """
                        UPDATE registrations
                        SET messaged = ?, payment_status = ?, remark = ?
                        WHERE id = ?
                        """,
                        (messaged, payment_status, remark, reg_id),
                    )
                    conn.commit()
                    if cur.rowcount == 0:
                        self.send_json(404, {"error": "Registration not found"})
                        return
                self.send_json(200, {"ok": True})
            except ValueError as err:
                self.send_json(400, {"error": str(err)})
            except Exception as err:
                self.send_json(500, {"error": f"Server error: {err}"})
            return

        self.send_json(404, {"error": "Not found"})


def main() -> None:
    init_storage()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), AppHandler)
    print(f"Registration server running on http://localhost:{PORT}")
    print(f"Admin portal URL: http://localhost:{PORT}/{ADMIN_SECRET_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    main()
