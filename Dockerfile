FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY src src
COPY index.html tsconfig.json ./
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m atlas && mkdir var && chown atlas var
COPY --from=web /usr/local/bin/node /usr/local/bin/node
COPY --from=web /app/node_modules node_modules
COPY --from=web /app/dist dist
COPY backend backend
COPY server server
COPY src src
COPY package.json alembic.ini tsconfig.json ./
USER atlas
CMD ["python","-m","uvicorn","backend.api:app","--host","0.0.0.0","--port","4173","--no-proxy-headers", "--no-access-log"]
