# おたより自由帳をコンテナで動かす。compose.yaml から作られる。
FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    OTAYORI_FREE_DATA=/app/data \
    OTAYORI_FREE_ENV_FILE=/app/data/.env

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY server.py ./
COPY static ./static
COPY prompts ./prompts

EXPOSE 8788
CMD ["python", "server.py", "--host", "0.0.0.0", "--port", "8788", "--no-open"]
