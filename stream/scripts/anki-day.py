"""Read one blog day from a temporary copy of the local Anki collection."""

import json
import sqlite3
import sys
from contextlib import closing
from datetime import date, datetime, time, timedelta, timezone as tz
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
from zoneinfo import ZoneInfo

from anki.collection import Collection


class CardText(HTMLParser):
    blocks = {"br", "div", "hr", "li", "ol", "p", "pre", "section", "table", "tr", "ul"}
    hidden = {"script", "style", "template", "iframe", "svg", "object"}

    def __init__(self, html):
        super().__init__()
        self.parts = []
        self.skip = None
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attributes):
        if self.skip:
            return
        if tag in self.hidden:
            self.skip = tag
            return
        attrs = dict(attributes)
        if tag == "hr" and attrs.get("id") == "answer":
            self.parts.clear()
        if tag in self.blocks:
            self.parts.append("\n")
        elif tag == "img":
            self.parts.append(attrs.get("alt") or "[Image in Anki]")
        elif tag in {"audio", "video", "canvas"}:
            self.parts.append(f"[{tag.capitalize()} in Anki]")

    def handle_startendtag(self, tag, attributes):
        self.handle_starttag(tag, attributes)
        self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if self.skip:
            if tag == self.skip:
                self.skip = None
        elif tag in self.blocks - {"br", "hr"}:
            self.parts.append("\n")

    def handle_data(self, text):
        if not self.skip:
            self.parts.append(text)

    def text(self):
        return "\n".join(line.strip() for line in "".join(self.parts).splitlines() if line.strip())


def copy_collection(source, destination):
    if not source.is_file():
        raise ValueError("Anki collection not found. Set RIDGE_ANKI_COLLECTION to its collection.anki2 file.")
    uri = source.as_uri()

    def copy(options):
        with closing(sqlite3.connect(uri + options, uri=True, timeout=1)) as db:
            def stop_if_busy(status, _remaining, _total):
                if status in (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED):
                    raise ValueError("Anki collection is busy. Finish syncing and try again.")

            with closing(sqlite3.connect(destination)) as snapshot:
                db.backup(snapshot, pages=128, progress=stop_if_busy)

    try:
        copy("?mode=ro")
    except sqlite3.OperationalError:
        # A closed WAL-mode database can still need to create shared-memory
        # files for a normal read. Only use immutable mode on a stable, closed DB.
        # Anki sometimes leaves an empty WAL after closing. It has no
        # pending frames, but SQLite may still try to create a -shm file.
        def stable_state():
            if any(Path(str(source) + suffix).exists() for suffix in ("-shm", "-journal")):
                return None
            wal = Path(str(source) + "-wal")
            marker = wal.stat() if wal.exists() else None
            if marker and marker.st_size:
                return None
            return source.stat(), marker

        before = stable_state()
        if before is None:
            raise ValueError("Anki collection could not be read. Finish syncing, close Anki and try again.") from None
        copy("?mode=ro&immutable=1")
        if before != stable_state():
            raise ValueError("Anki collection changed during export. Finish syncing, close Anki and try again.")


def card_faces(card):
    rendered = card.render_output()
    question = rendered.question_text
    answer = rendered.answer_text.removeprefix(question)
    front = CardText(question).text()
    back = CardText(answer).text()
    if rendered.question_av_tags:
        front = (front + "\n[Audio in Anki]").strip()
    if rendered.answer_av_tags:
        back = (back + "\n[Audio in Anki]").strip()
    return {"front": front or "[Card in Anki]", "back": back}


def export_day(collection, day, timezone, search):
    now = datetime.now(timezone)
    if day > now.date():
        raise ValueError("Anki export date must be today or earlier.")
    start = int(datetime.combine(day, time.min, timezone).timestamp() * 1000)
    end = int(datetime.combine(day + timedelta(days=1), time.min, timezone).timestamp() * 1000)
    reviewed = collection.db.scalar(
        "SELECT count(*) FROM revlog WHERE id >= ? AND id < ? AND ease BETWEEN 1 AND 4", start, end
    )
    ids = collection.db.list("SELECT id FROM cards WHERE id >= ? AND id < ? ORDER BY id", start, end)
    if ids and search:
        ids = sorted(collection.find_cards("cid:" + ",".join(map(str, ids)) + f" ({search})"))
    # The millisecond timestamp is also Anki's private card ID. Keep only
    # the minute in UTC, including across Sydney's repeated autumn hour.
    cards = []
    for cid in ids:
        created = datetime.fromtimestamp(cid // 60000 * 60, tz.utc)
        cards.append({**card_faces(collection.get_card(cid)), "created_at": created.strftime("%Y-%m-%dT%H:%M:00.000Z")})
    result = {"reviewed": reviewed, "cards": cards}
    if day == now.date():
        result["due"] = len(collection.find_cards("is:due"))
    return result


if __name__ == "__main__":
    try:
        source, requested_day, zone, search = sys.argv[1:]
        with TemporaryDirectory(prefix="ridge-anki-") as tmp:
            snapshot = str(Path(tmp) / "collection.anki2")
            copy_collection(Path(source).expanduser().resolve(), snapshot)
            collection = Collection(snapshot)
            try:
                result = export_day(collection, date.fromisoformat(requested_day), ZoneInfo(zone), search)
            finally:
                collection.close()
        print(json.dumps(result))
    except Exception as error:
        sys.exit(str(error))
