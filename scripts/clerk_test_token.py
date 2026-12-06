"""Create/reuse a Clerk dev test user and print a session token (never prints the secret key).
Usage: python3 /app/scripts/clerk_test_token.py [email]"""
import json
import os
import sys
import urllib.parse
import urllib.request

from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
SK = os.environ["CLERK_SECRET_KEY"]
EMAIL = sys.argv[1] if len(sys.argv) > 1 else "tester+clerk_test@patternx.dev"
PASSWORD = "PatternX-test-2026!"


def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None,
                                 method=method, headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json",
                                                         "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))


users = bapi("/users?" + urllib.parse.urlencode({"email_address": EMAIL}), method="GET")
user = users[0] if users else bapi("/users", {"email_address": [EMAIL], "password": PASSWORD, "skip_password_checks": True,
                                              "first_name": "Test"})
session = bapi("/sessions", {"user_id": user["id"]})
token = bapi(f"/sessions/{session['id']}/tokens", {"expires_in_seconds": 3600})["jwt"]
if "--ticket" in sys.argv:
    print(bapi("/sign_in_tokens", {"user_id": user["id"], "expires_in_seconds": 3600})["token"])
else:
    print(token)
