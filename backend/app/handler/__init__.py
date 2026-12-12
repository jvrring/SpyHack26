# Load .env before any handler module reads os.getenv (bait.PUBLIC_URL, email_ops.DECOY_EMAIL...).
# Searches upward from the working directory. Harmless if python-dotenv or .env is missing.
try:
    from dotenv import find_dotenv, load_dotenv
    load_dotenv(find_dotenv(usecwd=True))
except ImportError:
    pass
