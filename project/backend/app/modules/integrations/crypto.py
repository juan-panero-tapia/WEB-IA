"""
Symmetric encryption for credentials at rest.

Key is derived from SECRET_KEY so rotating the app secret invalidates
all stored credentials (intentional — forces users to re-enter them).
"""
import base64
import hashlib
import json

from cryptography.fernet import Fernet

from app.core.config import settings


def _fernet() -> Fernet:
    raw = hashlib.sha256(settings.SECRET_KEY.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(raw))


def encrypt(data: dict) -> str:
    return _fernet().encrypt(json.dumps(data).encode()).decode()


def decrypt(token: str) -> dict:
    try:
        return json.loads(_fernet().decrypt(token.encode()))
    except Exception:
        raise ValueError(
            "Las credenciales almacenadas no se pueden descifrar. "
            "Si la SECRET_KEY cambió desde que guardaste las credenciales, "
            "debes volver a introducirlas."
        )
