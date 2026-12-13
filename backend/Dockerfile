FROM python:3.14-slim
WORKDIR /srv/backend
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home sehrms && mkdir data && chown sehrms data
COPY sehrms ./sehrms
USER sehrms
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "sehrms.app:create_app", "--factory", "--host", "0.0.0.0", "--no-access-log"]
