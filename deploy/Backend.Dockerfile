FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OPENBLAS_NUM_THREADS=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home reviewtrust
COPY backend/requirements-lock.txt ./backend/
RUN python -m pip install --disable-pip-version-check --no-cache-dir --retries 5 --timeout 90 \
    -r backend/requirements-lock.txt
COPY backend ./backend
COPY data ./data
COPY docs/SCREENING_EVALUATION_RESULTS.json ./docs/SCREENING_EVALUATION_RESULTS.json
USER 10001
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-proxy-headers", "--no-access-log"]
