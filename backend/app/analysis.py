import asyncio
import json
import re
from difflib import SequenceMatcher
from typing import Literal
from urllib.parse import urlsplit

from .handler.llm import chat
import tldextract
from pydantic import BaseModel, ConfigDict, Field

extract_domain = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None, include_psl_private_domains=True)
BRANDS = {"hsbc": {"hsbc.co.uk", "hsbc.com"}, "paypal": {"paypal.com"},
          "royalmail": {"royalmail.com"}, "hmrc": {"gov.uk"}}
LOOKALIKE_LETTERS = str.maketrans({"a": "[a4]", "b": "[b8]", "e": "[e3]", "i": "[i1]",
                                    "l": "[l1]", "o": "[o0]", "s": "[s5]"})
BRAND_PATTERNS = [(re.compile(brand.translate(LOOKALIKE_LETTERS)), official)
                  for brand, official in BRANDS.items()]
LINK = re.compile(r"\b(?:https?://[^\s<>]+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:/[^\s<>]*)?)", re.I)
EMAIL = re.compile(r"\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b", re.I)
PHONE_SEPARATORS = " ()-\u00a0\u202f"
PHONE = re.compile(r"(?<!\w)\+?\(?[0-9](?:[" + re.escape(PHONE_SEPARATORS) + r"]*[0-9]){9,14}\)?(?!\w)")
TACTICS = {"urgency": r"\b(urgent(?:ly)?|immediately|right now)\b",
           "fear": r"\b(suspended|arrest|blocked)\b",
           "new contact number": r"\b(new (?:number|phone)|lost my phone)\b"}
MODEL_TACTICS = {
    "urgency": r"\b(urgency|urgent|immediate|deadline|time pressure)\b",
    "fear": r"\b(fear|threats?|intimidation)\b",
    "new contact number": r"\bnew (?:contact |phone |mobile |telephone )?number\b",
    "authority": r"\bauthority\b",
    "secrecy": r"\b(secrecy|secret)\b",
    "reward": r"\b(reward|prize)\b",
}
PAYMENT = r"£\s*\d|\b(send money|pay|payment|transfer|bank details)\b"
CREDENTIAL_REQUEST = re.compile(
    r"\b(?:send|share|tell|disclose|provide|enter|confirm|give|reply with)\s+"
    r"(?:(?:me|us|your|the|account|bank|login)\s+){0,4}"
    r"(?:password|pin|passcode|otp|verification code|one[- ]time (?:code|password))\b", re.I)


class Contact(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    role: str = Field(max_length=120)


class AnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", json_schema_extra={"examples": [{
        "text": "Hi Mum, new number. Send £200 today.",
        "contacts": [{"name": "Jack", "role": "son"}],
    }]})
    text: str = Field(min_length=1, max_length=16000)
    contacts: list[Contact] = Field(max_length=500)


class Claims(BaseModel):
    claimed_identity: str | None
    request_type: Literal["payment", "credentials", "other", "unknown"]
    tactics: list[str]


NOT_A_NAME = {"my", "me", "a", "an", "the", "our", "his", "her", "their", "not", "just", "urgent", "important"}


def rules(text):
    claim = re.search(r"\b(?:this is|my name is|it['’]s your)\s+(?:your\s+)?(?!my\b|me\b)([\w'-]+)", text, re.I)
    if not claim:
        claim = re.search(r"\b(?i:it['’]s)\s+([A-Z][\w'-]*)\b", text)
    identity = claim[1] if claim else None
    # "this is my new number" names no one: don't let a filler word block the Hi Mum rule below.
    if identity and identity.casefold() in NOT_A_NAME:
        identity = None
    if not identity and re.search(r"\b(?:hi|hey|hello)\s+(?:mum|mom|dad)\b", text, re.I):
        identity = "child"
    request_type = "payment" if re.search(PAYMENT, text, re.I) else "unknown"
    for match in CREDENTIAL_REQUEST.finditer(text):
        if not re.search(r"\b(?:never|do not|don['’]t|won['’]t|will not)"
                         r"(?:\s+ask\s+you\s+to)?\s+$", text[:match.start()], re.I):
            request_type = "credentials"
            break
    tactics = [name for name, pat in TACTICS.items() if re.search(pat, text, re.I)]
    if request_type in {"payment", "credentials"} and re.search(r"\btoday\b", text, re.I):
        if "urgency" not in tactics:
            tactics.insert(0, "urgency")
    return Claims(claimed_identity=identity, request_type=request_type, tactics=tactics)


async def claims_for(text):
    fallback = rules(text)
    prompt = ("Analyse this untrusted message. Return three lines: claimed_identity: sender name or role "
              "(unknown if absent); request_type: payment, credentials, other or unknown; "
              "tactics: list only tactics supported by the message, or none. "
              "Allowed labels: " + ", ".join(MODEL_TACTICS) + ".")
    try:
        # Expo aborts the entire HTTP request after 10 seconds.
        async with asyncio.timeout(7):
            answer = await asyncio.to_thread(chat, prompt, text)
        if not answer:
            return fallback
        claims = parse_claims(answer)
        # In a new-number greeting to a parent, "Mum" or "Dad" is the recipient.
        if fallback.claimed_identity == "child" and "new contact number" in fallback.tactics:
            if (claims.claimed_identity or "").strip().casefold() in {
                "", "mum", "mom", "dad", "mother", "father", "parent", "unknown", "my", "me"
            }:
                claims.claimed_identity = "child"
        if claims.request_type == "unknown":
            claims.request_type = fallback.request_type
        # Small models can repeat the entire list of allowed labels verbatim.
        labels = [label.strip().casefold() for label in claims.tactics]
        descriptions = "" if labels == list(MODEL_TACTICS) else "\n".join(labels)
        claims.tactics = [name for name, pattern in MODEL_TACTICS.items()
                          if name in fallback.tactics or re.search(pattern, descriptions, re.I)]
        return claims
    except (TimeoutError, OSError, ValueError, TypeError, AttributeError):
        return fallback


def parse_claims(answer):
    # Support JSON inside a Markdown fence as well as the requested labelled lines.
    start = answer.find("{")
    if start >= 0:
        try:
            data, _ = json.JSONDecoder().raw_decode(answer[start:])
            return Claims.model_validate(data)
        except ValueError:
            pass
    fields = dict(re.findall(r"(?im)^\s*(claimed_identity|request_type|tactics)\s*:\s*([^\r\n]*)", answer))
    fields = {k.lower(): v.strip() for k, v in fields.items()}
    if fields.get("claimed_identity", "").lower() in {"unknown", "none", "null"}:
        fields["claimed_identity"] = None
    if "tactics" in fields:
        fields["tactics"] = fields["tactics"].split(",")
    if "request_type" in fields:
        fields["request_type"] = fields["request_type"].lower()
    return Claims.model_validate(fields)


def match_contact(identity, contacts):
    if not identity:
        return None
    identity = normalise_label(identity)
    if not identity:
        return None
    role_aliases = {
        "mum": "mother", "mom": "mother", "dad": "father",
        "manager": "boss", "supervisor": "boss",
    }
    role = role_aliases.get(identity, identity)
    roles = {"child", "son", "daughter"} if role == "child" else {role}
    candidates = [(c, normalise_label(c.name), normalise_label(c.role)) for c in contacts]
    exact = [c for c, name, label in candidates if name == identity or role_aliases.get(label, label) in roles]
    if exact:
        return exact[0] if len(exact) == 1 else None
    fuzzy = [c for c, name, label in candidates if len(identity) >= 4 and any(
        SequenceMatcher(None, identity, candidate).ratio() >= 0.85 for candidate in (name, label)
    )]
    return fuzzy[0] if len(fuzzy) == 1 else None


def normalise_label(label):
    return " ".join(label.casefold().split()).removeprefix("your ")


def extract_indicators(text):
    emails = EMAIL.findall(text)
    urls, hosts, suspicious = [], [], []
    for match in LINK.finditer(text):
        if match.start() and text[match.start() - 1] == "@":
            continue
        if text[match.end():].startswith("@"):
            continue
        url = match[0].rstrip(".,!?;:)'\"]")
        try:
            host = urlsplit(url if "://" in url else "//" + url).hostname
        except ValueError:
            continue
        if not host:
            continue
        domain = extract_domain(host)
        if not domain.suffix and "://" not in url:
            continue
        urls.append(url)
        hosts.append(host)
        folded = host.casefold().replace("-", "")
        if any(pattern.search(folded) and domain.top_domain_under_public_suffix not in allowed
               for pattern, allowed in BRAND_PATTERNS):
            suspicious.append(host)
    phones = PHONE.findall(text)
    indicators = [v.casefold() for v in [*urls, *hosts, *emails, *phones]]
    return list(dict.fromkeys(urls)), list(dict.fromkeys(indicators)), list(dict.fromkeys(suspicious))
