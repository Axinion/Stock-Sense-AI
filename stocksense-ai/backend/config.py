"""Validated operator configuration; imported only after .env is loaded."""

from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

import bootstrap  # noqa: F401
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="STOCKSENSE_", extra="ignore")
    data_dir: Path = Path(__file__).resolve().parent / "data"
    demo: bool = False
    public: bool = False
    environment: Literal["local", "production", "test"] = "local"
    allowed_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    allowed_hosts: list[str] = ["localhost", "127.0.0.1", "testserver", "backend"]
    news_provider: Literal["newsapi", "freenewsapi"] = "newsapi"
    provider_timeout: float = Field(10, ge=1, le=60)
    cache_size: int = Field(128, ge=1, le=1024)
    cache_ttl: float = Field(60, ge=1, le=3600)
    training_enabled: bool = False
    training_workers: int = Field(1, ge=1, le=2)
    training_queue: int = Field(2, ge=1, le=8)
    chat_concurrency: int = Field(2, ge=1, le=8)
    chat_timeout: float = Field(60, ge=1, le=120)
    ollama_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "mistral:7b-instruct"
    groq_model: str = "openai/gpt-oss-20b"
    finbert_revision: str = "4556d13015211d73dccd3fdd39d39232506f3e43"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    max_body_bytes: int = Field(65536, ge=1024, le=1048576)

    @model_validator(mode="after")
    def trust_boundary(self):
        parsed = urlparse(self.ollama_url)
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or parsed.username
            or parsed.password
        ):
            raise ValueError("Invalid operator-controlled Ollama endpoint")
        if self.environment == "production" and not self.public:
            raise ValueError(
                "Production requires read-only public demo; authenticated owner hosting is not implemented"
            )
        if self.public and (not self.demo or self.training_enabled):
            raise ValueError(
                "Public mode requires read-only demo and disabled training"
            )
        if "*" in self.allowed_origins or "*" in self.allowed_hosts:
            raise ValueError("Explicit hosts/origins required")
        return self


settings = Settings()
