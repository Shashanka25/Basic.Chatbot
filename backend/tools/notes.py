import sqlite3
from datetime import datetime
from pathlib import Path

DB_PATH = Path(__file__).parent.parent / "jarvis_memory.db"


def _get_conn():
    return sqlite3.connect(DB_PATH)


def create_note(title: str, content: str) -> str:
    """Save a new note to the database."""
    with _get_conn() as conn:
        cursor = conn.execute(
            "INSERT INTO notes (title, content, created_at) VALUES (?, ?, ?)",
            (title, content, datetime.now().isoformat()),
        )
        note_id = cursor.lastrowid
        try:
            conn.execute(
                "INSERT INTO notes_fts(rowid, title, content) VALUES (?, ?, ?)",
                (note_id, title, content),
            )
        except Exception:
            pass  # FTS insert failure is non-critical
        conn.commit()
    return f"✓ Note saved: '{title}'"


def search_notes(query: str) -> str:
    """Search notes using full-text search."""
    with _get_conn() as conn:
        try:
            rows = conn.execute(
                """
                SELECT n.title, n.content, n.created_at
                FROM notes n
                JOIN notes_fts f ON n.id = f.rowid
                WHERE notes_fts MATCH ?
                ORDER BY rank LIMIT 5
                """,
                (query,),
            ).fetchall()
        except Exception:
            # Fallback to LIKE search
            rows = conn.execute(
                "SELECT title, content, created_at FROM notes WHERE title LIKE ? OR content LIKE ? LIMIT 5",
                (f"%{query}%", f"%{query}%"),
            ).fetchall()

    if not rows:
        return f"No notes found matching: '{query}'"

    output = f"Notes matching '{query}':\n\n"
    for title, content, created in rows:
        date = created[:10] if created else "unknown"
        output += f"• [{date}] {title}: {content}\n"
    return output.strip()


def list_notes() -> str:
    """List the 10 most recent notes."""
    with _get_conn() as conn:
        rows = conn.execute(
            "SELECT title, content, created_at FROM notes ORDER BY id DESC LIMIT 10"
        ).fetchall()

    if not rows:
        return "You have no saved notes yet."

    output = f"Your {len(rows)} most recent note(s):\n\n"
    for title, content, created in rows:
        date = created[:10] if created else "unknown"
        preview = content[:80] + ("..." if len(content) > 80 else "")
        output += f"• [{date}] {title}: {preview}\n"
    return output.strip()


def delete_note(title: str) -> str:
    """Delete the notes with this title, or those whose title contains it."""
    title = title.strip()
    if not title:
        return "Tell me the title of the note to delete."

    with _get_conn() as conn:
        rows = conn.execute(
            "SELECT id, title, content FROM notes WHERE lower(title) = lower(?)", (title,)
        ).fetchall()
        if not rows:
            # instr, not LIKE, so that "%" or "_" in a title is just a character.
            rows = conn.execute(
                "SELECT id, title, content FROM notes WHERE instr(lower(title), lower(?)) > 0",
                (title,),
            ).fetchall()

        for note_id, note_title, content in rows:
            try:
                # The search index keeps its own copy and has to be told.
                conn.execute(
                    "INSERT INTO notes_fts(notes_fts, rowid, title, content) VALUES ('delete', ?, ?, ?)",
                    (note_id, note_title, content),
                )
            except sqlite3.Error:
                pass  # search falls back to a plain match
            conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))
        conn.commit()

    if not rows:
        return f"No note found with the title '{title}'"
    names = ", ".join(f"'{row[1]}'" for row in rows)
    return f"Deleted {len(rows)} note(s): {names}"
