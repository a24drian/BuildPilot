from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api import router
from database import init_db

app = FastAPI(title="BuildPilot API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup_event():
    init_db()


app.include_router(router, prefix="/api")


@app.get("/health")
def health():
    return {"status": "ok", "service": "BuildPilot API"}
