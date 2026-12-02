# ---- build: install packages into a virtualenv, then copy only that into the final image
FROM python:3.11-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH
COPY requirements.txt .
RUN pip install -r requirements.txt \
    && pip install --no-deps rapidocr-onnxruntime==1.4.4 \
    # we read with the English model below; the bundled Chinese one is never loaded
    && rm -f /opt/venv/lib/python3.11/site-packages/rapidocr_onnxruntime/models/ch_PP-OCRv4_rec_infer.onnx \
    && pip uninstall -y pip setuptools wheel

# English recognition model: keeps spaces between words (the default
# Chinese model glues "DUTCH LADY" into "DUTCHLADY").
RUN mkdir -p /models && python -c "import urllib.request; urllib.request.urlretrieve('https://huggingface.co/SWHL/RapidOCR/resolve/main/PP-OCRv3/en_PP-OCRv3_rec_infer.onnx', '/models/en_PP-OCRv3_rec_infer.onnx')"

# ---- runtime
FROM python:3.11-slim
# run as an unprivileged user
RUN useradd -m -u 1000 user
COPY --from=build /opt/venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH HOME=/home/user PYTHONDONTWRITEBYTECODE=1
USER user
WORKDIR /home/user/app
COPY --from=build --chown=user /models models
COPY --chown=user *.py .
# Load the engine once at build time so a broken model or missing library fails the build,
# not the first receipt
RUN python -c "import app"

# Render passes the port in $PORT; 7860 when run locally
EXPOSE 7860
CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port ${PORT:-7860}"]
