FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pip \
    && ln -sf /usr/bin/python3 /usr/bin/python \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY ml-engine/requirements.txt ./ml-engine/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages -r ./ml-engine/requirements.txt || \
    pip3 install --no-cache-dir --break-system-packages scikit-learn numpy pandas joblib

COPY frontend/package*.json ./frontend/
RUN cd frontend && (npm ci || npm install)
COPY frontend ./frontend
RUN cd frontend && npm run build

COPY backend/package*.json ./backend/
RUN cd backend && (npm ci --omit=dev || npm install --omit=dev)
COPY backend ./backend
COPY ml-engine ./ml-engine

WORKDIR /app/backend
EXPOSE 5000
CMD ["node", "server.js"]