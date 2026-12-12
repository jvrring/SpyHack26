"""
Shared LLM client. ONE place that talks to the model, used by the double agent
(persona.py) and importable by Station Chief for /analyse.

Targets any OpenAI-compatible server, so the same code works with LM Studio,
llama.cpp's llama-server, vLLM, SGLang, or Ollama's /v1 endpoint.

Model: LiquidAI/LFM3-1.7B, a small local model. Things this file deals with:
  - Reasoning is ON by default, so replies can contain a <think>...</think> block.
    We always strip it, and give max_tokens enough room for the thinking.
  - It is small: don't rely on it for strict JSON or facts. Ask for plain text and
    let code (regex, rules) do the structured work.
  - Recommended sampling is temperature=0.1, top_k=50, repetition_penalty=1.1.
    temperature goes in the standard field; top_k etc. go in LLM_EXTRA_BODY because
    their names differ per server (llama.cpp: repeat_penalty, vLLM: repetition_penalty).

Env vars (all optional):
  LLM_BASE_URL    default http://localhost:1234/v1   (LM Studio's default port)
  LLM_MODEL       default LiquidAI/LFM3-1.7B         (must match the name the server reports)
  LLM_API_KEY     default "not-needed"
  LLM_TIMEOUT_S   default 30
  LLM_MAX_TOKENS  default 1200
  LLM_TEMPERATURE default 0.1
  LLM_EXTRA_BODY  JSON merged into the request, e.g.
                  {"top_k": 50, "repeat_penalty": 1.1}
                  {"chat_template_kwargs": {"enable_thinking": false}}

Quick check:  python -m handler.llm
"""
import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Optional

# Load a .env automatically: searches upward from where you run Python, so it works from
# backend/ or backend/app/. Harmless if python-dotenv isn't installed or no .env exists.
try:
    from dotenv import find_dotenv, load_dotenv
    load_dotenv(find_dotenv(usecwd=True))
except ImportError:
    pass

BASE_URL = os.getenv("LLM_BASE_URL", "http://localhost:1234/v1").rstrip("/")
MODEL = os.getenv("LLM_MODEL", "LiquidAI/LFM3-1.7B")
API_KEY = os.getenv("LLM_API_KEY", "not-needed")
TIMEOUT_S = float(os.getenv("LLM_TIMEOUT_S", "30"))
MAX_TOKENS = int(os.getenv("LLM_MAX_TOKENS", "1200"))
TEMPERATURE = float(os.getenv("LLM_TEMPERATURE", "0.1"))

_THINK_BLOCK = re.compile(r"<think>.*?</think>", re.S)

LAST_ERROR = ""  # why the most recent chat() returned None, for debugging


def _extra_body() -> dict:
    try:
        extra = json.loads(os.getenv("LLM_EXTRA_BODY", "{}"))
        return extra if isinstance(extra, dict) else {}
    except json.JSONDecodeError:
        return {}


def strip_think(text: Optional[str]) -> Optional[str]:
    """
    Remove the model's reasoning. Returns None if the output was cut off mid-thought
    (no answer was produced), so the caller can fall back.
    The chat template pre-fills '<think>', so some servers return only the closing tag.
    """
    if text is None:
        return None
    text = _THINK_BLOCK.sub("", text)
    if "<think>" in text:                 # opened but never closed: truncated
        return None
    if "</think>" in text:                # closing tag only: keep what follows the last one
        text = text.rsplit("</think>", 1)[1]
    return text.strip()


def chat(system: str, user: str, max_tokens: Optional[int] = None) -> Optional[str]:
    """Send one system+user turn. Returns the answer text (think-stripped) or None on ANY failure."""
    body = {
        "model": MODEL,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "temperature": TEMPERATURE,
        "max_tokens": max_tokens or MAX_TOKENS,
        "stream": False,
        **_extra_body(),
    }
    req = urllib.request.Request(
        f"{BASE_URL}/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {API_KEY}"},
        method="POST",
    )
    global LAST_ERROR
    LAST_ERROR = ""
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
            data = json.loads(resp.read().decode())
        choice = data["choices"][0]
        content = choice["message"].get("content") or ""
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            detail = e.read().decode()[:300]
        except Exception:
            pass
        LAST_ERROR = f"HTTP {e.code} from server: {detail}"
        return None
    except (TimeoutError, OSError) as e:  # URLError is an OSError; timeouts land here too
        LAST_ERROR = f"no response within {TIMEOUT_S}s or connection failed: {e}"
        return None
    except (KeyError, IndexError, ValueError) as e:
        LAST_ERROR = f"unexpected response shape: {e!r}"
        return None
    answer = strip_think(content)
    if answer is None:
        LAST_ERROR = ("model ran out of tokens while still thinking "
                      f"(finish_reason={choice.get('finish_reason')}); raise LLM_MAX_TOKENS or disable thinking")
    elif not answer:
        LAST_ERROR = "model returned an empty answer after the thinking block"
        return None
    return answer


if __name__ == "__main__":
    print(f"Server: {BASE_URL}  model: {MODEL}")
    t0 = time.time()
    out = chat("You are a friendly assistant. Reply in one short sentence.", "Say hello to a spy.")
    dt = time.time() - t0
    if out is None:
        print(f"FAILED after {dt:.1f}s.\nReason: {LAST_ERROR}")
    else:
        print(f"OK in {dt:.1f}s -> {out!r}")
