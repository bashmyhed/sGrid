"""Deliver pending operational emails from the transactional outbox."""

import os
import smtplib
import ssl
import time
from email.message import EmailMessage

from .db import db_path, transaction


def send(row):
    message = EmailMessage()
    message["From"] = os.environ["SEHRMS_MAIL_FROM"]
    message["To"] = row["email"]
    message["Subject"] = "SEHRMS " + row["event"].replace("_", " ")
    message["Message-ID"] = (
        f"<sehrms-notification-{row['id']}@{message['From'].split('@')[-1]}>"
    )
    message.set_content(
        f"Operational update for record {row['entity_id']}. Sign in to see details."
    )
    with smtplib.SMTP(
        os.environ["SEHRMS_SMTP_HOST"],
        int(os.getenv("SEHRMS_SMTP_PORT", "587")),
        timeout=10,
    ) as mail:
        mail.starttls(context=ssl.create_default_context())
        if os.getenv("SEHRMS_SMTP_USER"):
            mail.login(
                os.environ["SEHRMS_SMTP_USER"], os.environ["SEHRMS_SMTP_PASSWORD"]
            )
        mail.send_message(message)


def deliver_one(path, sender=send):
    with transaction(path, write=True) as db:
        row = db.execute(
            """SELECT q.id,q.attempts,u.email,n.event,n.entity_id,u.active FROM email_queue q
            JOIN notifications n ON n.id=q.id JOIN users u ON u.id=n.user_id
            WHERE q.state IN ('pending','sending') AND q.next_attempt<=?
            ORDER BY (n.priority='high') DESC,q.id LIMIT 1""",
            (time.time(),),
        ).fetchone()
        if not row:
            return False
        attempt = row["attempts"] + 1
        db.execute(
            "UPDATE email_queue SET attempts=?,state='sending',next_attempt=? WHERE id=?",
            (attempt, time.time() + 120, row["id"]),
        )
    state = "skipped"
    if row["active"]:
        try:
            sender(row)
            state = "sent"
        except (OSError, smtplib.SMTPException):
            state = "failed" if attempt >= 5 else "pending"
    with transaction(path, write=True) as db:
        db.execute(
            "UPDATE email_queue SET state=?,next_attempt=? WHERE id=? AND attempts=?",
            (
                state,
                time.time() + min(3600, 30 * 2 ** min(attempt, 7)),
                row["id"],
                attempt,
            ),
        )
    return True


if __name__ == "__main__":
    if not os.getenv("SEHRMS_SMTP_HOST") or not os.getenv("SEHRMS_MAIL_FROM"):
        raise SystemExit("Configure SEHRMS_SMTP_HOST and SEHRMS_MAIL_FROM first")
    while True:
        if not deliver_one(db_path()):
            time.sleep(2)
