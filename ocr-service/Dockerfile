FROM python:3.11-slim

# OpenCV (used by RapidOCR) needs these shared libs
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

# run as an unprivileged user
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# English recognition model: keeps spaces between words (the default
# Chinese model glues "DUTCH LADY" into "DUTCHLADY").
RUN mkdir -p models && python -c "import urllib.request; urllib.request.urlretrieve('https://huggingface.co/SWHL/RapidOCR/resolve/main/PP-OCRv3/en_PP-OCRv3_rec_infer.onnx', 'models/en_PP-OCRv3_rec_infer.onnx')"

COPY --chown=user . .
# Load the engine once at build time so a broken model fails the build, not the first request
RUN python -c "import app"

# Render passes the port in $PORT; 7860 when run locally
EXPOSE 7860
CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port ${PORT:-7860}"]
