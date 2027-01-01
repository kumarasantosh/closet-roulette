"""Single-worker persistent queue. Inputs/results expire and never enter application logs."""
import os
import logging
import re
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from PIL import Image


class QueueFull(Exception):
    pass


class Jobs:
    def __init__(self, root: str, engine, ttl=3600, capacity=3, recover_running=True):
        self.root = Path(root)
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.engine, self.ttl, self.capacity = engine, ttl, capacity
        self.lock = threading.RLock()
        self.stop = threading.Event()
        with self.db() as db:
            db.execute("CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, status TEXT NOT NULL, created REAL NOT NULL, updated REAL NOT NULL)")
            if 'cost_usd' not in [row['name'] for row in db.execute('PRAGMA table_info(jobs)')]:
                db.execute('ALTER TABLE jobs ADD COLUMN cost_usd REAL')
            if 'error_code' not in [row['name'] for row in db.execute('PRAGMA table_info(jobs)')]:
                db.execute('ALTER TABLE jobs ADD COLUMN error_code TEXT')
            db.execute("UPDATE jobs SET status=? WHERE status='running'", ('queued' if recover_running else 'failed',))
        os.chmod(self.root / 'jobs.sqlite3', 0o600)
        self.thread = threading.Thread(target=self.run, daemon=True)

    @contextmanager
    def db(self):
        db = sqlite3.connect(self.root / 'jobs.sqlite3', timeout=10)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    def path(self, job_id, suffix):
        if not re.fullmatch(r'[a-f0-9]{32}', job_id):
            raise KeyError(job_id)
        return self.root / f'{job_id}-{suffix}.png'

    def submit(self, image):
        with self.lock:
            self.cleanup()
            with self.db() as db:
                count = db.execute("SELECT COUNT(*) FROM jobs WHERE status IN ('queued','running')").fetchone()[0]
                if count >= self.capacity:
                    raise QueueFull()
                job_id = uuid.uuid4().hex
                image.save(self.path(job_id, 'input'), 'PNG')
                os.chmod(self.path(job_id, 'input'), 0o600)
                now = time.time()
                db.execute("INSERT INTO jobs (id,status,created,updated) VALUES (?, 'queued', ?, ?)", (job_id, now, now))
            return self.get(job_id)

    def get(self, job_id):
        self.path(job_id, 'input')
        with self.lock, self.db() as db:
            self.cleanup()
            row = db.execute('SELECT id,status,cost_usd,error_code FROM jobs WHERE id=?', (job_id,)).fetchone()
            if not row:
                raise KeyError(job_id)
            return dict(row)

    def cancel(self, job_id):
        with self.lock:
            self.get(job_id)
            with self.db() as db:
                db.execute("UPDATE jobs SET status='cancelled', updated=? WHERE id=?", (time.time(), job_id))
            self.erase(job_id)

    def erase(self, job_id):
        for suffix in ['input', 'output', 'temporary']:
            self.path(job_id, suffix).unlink(missing_ok=True)

    def cleanup(self):
        with self.lock, self.db() as db:
            rows = db.execute("SELECT id FROM jobs WHERE status NOT IN ('queued','running') AND updated<?", (time.time() - self.ttl,)).fetchall()
            for row in rows:
                self.erase(row['id'])
                db.execute('DELETE FROM jobs WHERE id=?', (row['id'],))

    def process_next(self):
        with self.lock, self.db() as db:
            row = db.execute("SELECT id FROM jobs WHERE status='queued' ORDER BY created LIMIT 1").fetchone()
            if not row:
                return False
            job_id = row['id']
            db.execute("UPDATE jobs SET status='running', updated=? WHERE id=?", (time.time(), job_id))
        try:
            with Image.open(self.path(job_id, 'input')) as image:
                result = self.engine.generate(image.copy())
            if result.size != (1024, 1024):
                raise ValueError('Unexpected generated image dimensions')
            cost = result.info.get('provider_cost_usd')
            result = result.convert('RGB')
            with self.lock:
                if self.get(job_id)['status'] != 'cancelled':
                    temporary = self.path(job_id, 'temporary')
                    result.save(temporary, 'PNG')
                    os.chmod(temporary, 0o600)
                    temporary.replace(self.path(job_id, 'output'))
                    with self.db() as db:
                        db.execute("UPDATE jobs SET status='ready', updated=?, cost_usd=? WHERE id=?", (time.time(), cost, job_id))
        except Exception as error:
            logging.getLogger('closet.editor').warning('Photo generation failed (%s)', type(error).__name__)
            # Do not expose prompts, image content, tokens or raw infrastructure exceptions.
            code = getattr(error, 'public_code', None)
            code = code if code in {'provider_auth', 'provider_limit', 'provider_failed', 'provider_content'} else None
            with self.lock, self.db() as db:
                db.execute("UPDATE jobs SET status='failed', updated=?, error_code=? WHERE id=? AND status!='cancelled'", (time.time(), code, job_id))
        finally:
            self.path(job_id, 'input').unlink(missing_ok=True)
        return True

    def run(self):
        while not self.stop.is_set():
            self.cleanup()
            if not self.process_next():
                self.stop.wait(1)

    def close(self):
        self.stop.set()
        if self.thread.is_alive():
            self.thread.join(timeout=5)
