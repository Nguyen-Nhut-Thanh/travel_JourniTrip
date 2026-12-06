from pathlib import Path

from dotenv import load_dotenv
from pydantic import AliasChoices, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]
APP_DIR = Path(__file__).resolve().parents[1]

# Ensure root .env updates take precedence over stale shell env vars during local dev.
load_dotenv(ROOT / ".env", override=True)


class Settings(BaseSettings):
    OPENAI_API_KEY: SecretStr = SecretStr("")
    OPENAI_BASE_URL: str = "https://api.openai.com/v1"
    DATABASE_URL: SecretStr = SecretStr("")
    AI_HOST: str = "127.0.0.1"
    AI_PORT: int = 8000
    AI_SERVICE_TOKEN: SecretStr = SecretStr("")
    AI_MAX_CONCURRENT_REQUESTS: int = Field(default=8, ge=1, le=64)
    # Keep the existing internal names for RAG/index compatibility.
    AI_CHAT_MODEL: str = Field(default="gpt-4o-mini", validation_alias=AliasChoices("OPENAI_CHAT_MODEL", "AI_CHAT_MODEL"))
    AI_EMBEDDING_MODEL: str = Field(default="text-embedding-3-small", validation_alias=AliasChoices("OPENAI_EMBEDDING_MODEL", "AI_EMBEDDING_MODEL"))
    AI_TRYON_MODEL: str = Field(default="gpt-image-2.6-sunburst", validation_alias=AliasChoices("OPENAI_TRYON_MODEL", "AI_TRYON_MODEL"))
    AI_TRYON_SIZE: str = Field(default="1024x1024", validation_alias=AliasChoices("OPENAI_TRYON_SIZE", "AI_TRYON_SIZE"))
    CATVTON_API_URL: str = ""
    TRYON_JOB_TIMEOUT_SECONDS: int = Field(default=600, ge=60, le=1800)
    TRYON_JOB_TTL_SECONDS: int = Field(default=1800, ge=60, le=86400)
    TRYON_MAX_JOBS: int = Field(default=16, ge=1, le=64)
    TRYON_MAX_CONCURRENT_JOBS: int = Field(default=2, ge=1, le=8)
    CATVTON_TIMEOUT_SECONDS: int = Field(default=300, ge=30, le=1200)
    OPENAI_TRYON_TIMEOUT_SECONDS: int = Field(default=240, ge=30, le=1200)
    AI_INDEX_DIR: Path = APP_DIR / "data" / "faiss_index"
    AI_INDEX_TTL_SECONDS: int = Field(default=300, ge=30, le=86400)

    model_config = SettingsConfigDict(env_file=ROOT / ".env", env_file_encoding="utf-8-sig", extra="ignore")


settings = Settings()
