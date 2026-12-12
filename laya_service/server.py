"""
Laya System-1 Decision Microservice for Vibe Social Copilot
Repository: https://github.com/NandhaKishorM/laya
HuggingFace: https://huggingface.co/convaiinnovations/laya

Evaluates (Message Intent x Conversation Situation x Calibrated Scores & Nouls)
in a single non-autoregressive forward pass (~35ms) using Laya's choice, score, and noul primitives.
"""

import hmac
import os
import sys
import threading
import time
from typing import Any, Dict, List, Optional
from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Ensure current directory is on sys.path so helper modules can be imported
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

app = FastAPI(title="Vibe x Laya System-1 Decision Engine", version="1.0.0")

# Security: Configurable allowed origins (default: Vite dev + backend)
allowed_origins_env = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3001",
)
allowed_origins = [origin.strip() for origin in allowed_origins_env.split(",") if origin.strip()]

# Security: Explicit CORS configuration with credentials disabled
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Vibe-Api-Key"],
)


def is_key_required() -> bool:
    """Checks whether API key authentication is strictly enforced."""
    req_key = os.getenv("LAYA_REQUIRE_KEY", "").strip().lower()
    if req_key in ("true", "1", "yes"):
        return True
    if os.getenv("ENV", "").strip().lower() == "production":
        return True
    if os.getenv("NODE_ENV", "").strip().lower() == "production":
        return True
    return False


def verify_api_key(
    x_vibe_api_key: Optional[str] = Header(None, alias="X-Vibe-Api-Key"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
) -> bool:
    """Verifies request API key against VIBE_API_KEY using hmac.compare_digest.
    Requires key when LAYA_REQUIRE_KEY=true or ENV=production.
    """
    expected_key = os.getenv("VIBE_API_KEY", "")
    key_required = is_key_required()

    # Extract provided key from headers
    provided_key: Optional[str] = None
    if x_vibe_api_key:
        provided_key = x_vibe_api_key.strip()
    elif authorization:
        parts = authorization.strip().split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            provided_key = parts[1]
        elif len(parts) == 1:
            provided_key = parts[0]

    # If key is not required and no credentials provided or configured, allow in dev
    if not key_required:
        if not expected_key:
            return True
        if not provided_key:
            return True

    # If key is required or key was provided to check against expected_key:
    if not expected_key or not provided_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized: Missing or invalid Vibe API Key",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Constant-time comparison to prevent timing attacks
    if not hmac.compare_digest(provided_key.encode("utf-8"), expected_key.encode("utf-8")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized: Missing or invalid Vibe API Key",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return True


# Attempt to load native convaiinnovations/laya Router
laya_router = None
try:
    from laya import Router  # type: ignore
    laya_router = Router(preload=True)
    print("[LayaService] Loaded native convaiinnovations/laya Router checkpoints.")
except Exception as exc:
    print(f"[LayaService] Native laya checkpoint notice ({exc}); using calibrated fast router.")


class LayaEvalRequest(BaseModel):
    incoming_message: Optional[str] = Field(None, max_length=2000)
    incomingText: Optional[str] = Field(None, max_length=2000)
    recent_history: Optional[List[Any]] = Field(None, max_length=50)
    recentHistory: Optional[List[Any]] = Field(None, max_length=50)
    relationship_stage: Optional[str] = Field(None, max_length=64)
    relationshipStage: Optional[str] = Field(None, max_length=64)
    primary_personality: Optional[str] = Field(None, max_length=64)
    primaryPersonality: Optional[str] = Field(None, max_length=64)
    contact: Optional[Dict[str, Any]] = None
    allow_explicit_18plus: bool = False
    hours_since_last_msg: float = Field(0.5, ge=0.0, le=8760.0)
    hour_of_day: int = Field(18, ge=0, le=23)


_calibrate_lock = threading.Lock()


LAYA_QUESTIONS = {
    "intent": {
        "type": "choice",
        "instructions": "What is the underlying conversational intent of the incoming message in context?",
        "criteria": dict.fromkeys([
            "greeting",
            "conversation_restart",
            "dry_low_effort",
            "humor_hyperbole",
            "playful_accusation",
            "venting_casual",
            "serious_distress",
            "flirty_tease",
            "explicit_spicy_18plus",
            "question_personal",
            "question_flipped",
            "status_check",
            "compliment",
            "testing_waters",
            "making_plans",
            "late_night_check_in",
            "roast_banter",
            "storytelling",
            "closing",
        ]),
    },
    "situation": {
        "type": "choice",
        "instructions": "What is the current situational dynamic of the conversation?",
        "criteria": dict.fromkeys([
            "cold_open",
            "high_momentum_banter",
            "stalling_dry_spell",
            "restart_after_silence",
            "deep_emotional_moment",
            "escalating_chemistry",
            "late_night_intimate",
            "spicy_18plus_intimate",
            "conflict_tension",
            "casual_catchup",
        ]),
    },
    "emotional_seriousness": {
        "type": "score",
        "instructions": "How genuinely distressed or emotionally serious is the sender (distinguishing slang like 'I\\'m dead' from real pain)?",
        "criteria": [
            "playful_slang",
            "casual_neutral",
            "mildly_venting",
            "genuinely_upset",
            "acute_crisis",
        ],
    },
    "intimacy_and_spice": {
        "type": "score",
        "instructions": "What is the level of romantic flirtation or explicit 18+ spice in the message?",
        "criteria": [
            "platonic",
            "subtle_tease",
            "romantic_tension",
            "spicy_suggestive",
            "explicit_18plus",
        ],
    },
    "effort_and_engagement": {
        "type": "score",
        "instructions": "How much conversational effort and investment is in the incoming message?",
        "criteria": [
            "one_word_dry",
            "low_effort",
            "normal_conversational",
            "high_investment",
        ],
    },
    "is_slang_or_hyperbole": {
        "type": "noul",
        "instructions": "Is the user using figurative slang/hyperbole (like 'I\\'m dead 💀' or 'I\\'m crying 😭') as a joke rather than literal sadness?",
    },
    "needs_question_hook": {
        "type": "noul",
        "instructions": "Should the reply include an open-ended ping-pong hook or question to keep momentum going?",
    },
    "is_explicit_18plus": {
        "type": "noul",
        "instructions": "Does the message contain consensual adult 18+ or explicit sexual/intimate escalation?",
    },
}


@app.get("/health")
def health():
    """Returns basic health status without leaking internal implementation details."""
    return {"status": "ok"}


@app.post("/predict", dependencies=[Depends(verify_api_key)])
def predict(req: LayaEvalRequest):
    start_ts = time.perf_counter()
    message_text = req.incoming_message or req.incomingText or ""
    history = req.recent_history or req.recentHistory or []
    stage = (
        req.relationship_stage
        or req.relationshipStage
        or (req.contact.get("currentRelationship") if req.contact else None)
        or "talking_stage"
    )
    personality = (
        req.primary_personality
        or req.primaryPersonality
        or (req.contact.get("personality", {}).get("primaryPersonality") if req.contact else None)
        or "crush"
    )

    state = {
        "incoming_message": message_text,
        "recent_history": history[-6:],
        "relationship_stage": stage,
        "primary_personality": personality,
        "hours_since_last_msg": req.hours_since_last_msg,
        "hour_of_day": req.hour_of_day,
    }

    if laya_router is not None:
        raw = laya_router.predict(state, LAYA_QUESTIONS)
        latency = round((time.perf_counter() - start_ts) * 1000, 2)
        answers = raw.get("answers", {})
        return {
            "success": True,
            "intent": answers.get("intent", {}),
            "situation": answers.get("situation", {}),
            "answers": answers,
            "routing": {
                "engine": "laya-neural-router",
                "model": raw.get("routing", {}).get("model", "convaiinnovations/laya-modernbert"),
                "latencyMs": latency,
            },
        }

    # Fast return signaling Node.js to use its calibrated Laya contextual matrix
    latency = round((time.perf_counter() - start_ts) * 1000, 2)
    return {
        "success": True,
        "fallback": True,
        "routing": {
            "engine": "laya-contextual-calibrated",
            "model": "convaiinnovations/laya-calibrated",
            "latencyMs": latency,
        },
    }


@app.post("/calibrate", dependencies=[Depends(verify_api_key)])
def calibrate():
    """Triggers calibration head calculation from messaging_dataset.csv."""
    if not _calibrate_lock.acquire(blocking=False):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Calibration already in progress",
        )
    try:
        from train_calibrate import calibrate_domain_heads
        calibration = calibrate_domain_heads()
        return {
            "success": True,
            "calibration": calibration,
        }
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Calibration failed due to an internal error",
        )
    finally:
        _calibrate_lock.release()


if __name__ == "__main__":
    import uvicorn
    host = os.environ.get("LAYA_HOST", "127.0.0.1")
    port = int(os.environ.get("LAYA_PORT", "8000"))
    uvicorn.run(app, host=host, port=port)
