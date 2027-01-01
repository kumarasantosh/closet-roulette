FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 CR_EDITOR_DATA=/tmp/closet-jobs
WORKDIR /app
RUN useradd --uid 10001 --create-home app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py engine.py jobs.py ./
COPY README.md ./
RUN python -c "from engine import CloudflareEditor; from app import create_app"
USER app
CMD ["python", "app.py"]
