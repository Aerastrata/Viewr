FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends gcc && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

# CPU-only torch first — keeps the image from ballooning to 6 GB
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir -r requirements.txt

# Pre-bake the embedding model so the first cold start isn't slow.
# Force the classic HF HTTPS download: the newer hf_xet CAS backend
# (cas-server.xethub.hf.co) intermittently returns 401 and breaks the build.
ENV HF_HUB_DISABLE_XET=1 HF_HUB_ENABLE_HF_TRANSFER=0
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')"

COPY app/ app/

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
