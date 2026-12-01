"""Diagnose Instagram scraping from within the container."""
import sys, json, re, requests
from html import unescape

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Referer": "https://www.instagram.com/",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
}

url = "https://www.instagram.com/p/DKtPPbWMFn1/"
f = open("/tmp/diag.log", "w")

# 1. Public HTML
f.write("=== PUBLIC HTML ===\n")
try:
    r = requests.get(url, headers=HEADERS, timeout=20)
    f.write(f"Status: {r.status_code}, Length: {len(r.text)}\n")
    # Extract og:image
    og_match = re.search(r'<meta\s+(?:property|name)=["\']og:image["\']\s+content=["\'](.*?)["\']', r.text, re.I)
    if not og_match:
        og_match = re.search(r'content=["\'](.*?)["\']\s+(?:property|name)=["\']og:image["\']', r.text, re.I)
    f.write(f"og:image: {og_match.group(1)[:200] if og_match else 'NOT FOUND'}\n")
    # Extract og:title
    title_match = re.search(r'<meta\s+(?:property|name)=["\']og:title["\']\s+content=["\'](.*?)["\']', r.text, re.I)
    if not title_match:
        title_match = re.search(r'content=["\'](.*?)["\']\s+(?:property|name)=["\']og:title["\']', r.text, re.I)
    f.write(f"og:title: {title_match.group(1)[:200] if title_match else 'NOT FOUND'}\n")
    # Count scontent URLs
    scontent = re.findall(r'https://scontent[^"\s<>]+', r.text)
    f.write(f"scontent URLs in public HTML: {len(scontent)}\n")
    for i, u in enumerate(scontent[:5]):
        f.write(f"  [{i}] {u[:150]}\n")
except Exception as e:
    f.write(f"Error: {e}\n")

# 2. Embed HTML (plain GET, no JS)
embed_url = url.rstrip("/") + "/embed/captioned/"
f.write("\n=== EMBED HTML (no JS) ===\n")
try:
    r2 = requests.get(embed_url, headers=HEADERS, timeout=20)
    f.write(f"Status: {r2.status_code}, Length: {len(r2.text)}\n")
    scontent2 = re.findall(r'https://scontent[^"\s<>]+', r2.text)
    f.write(f"scontent URLs in embed HTML: {len(scontent2)}\n")
    for i, u in enumerate(scontent2[:10]):
        f.write(f"  [{i}] {unescape(u)[:150]}\n")
    # Check for login wall
    if "login" in r2.text.lower()[:2000]:
        f.write("WARNING: Login wall detected in embed HTML\n")
except Exception as e:
    f.write(f"Error: {e}\n")

# 3. oEmbed API
oembed_url = f"https://graph.facebook.com/v18.0/instagram_oembed?url={url}&access_token=DUMMY"
f.write("\n=== oEmbed API ===\n")
try:
    r3 = requests.get(oembed_url, timeout=10)
    f.write(f"Status: {r3.status_code}\n")
    f.write(f"Body: {r3.text[:500]}\n")
except Exception as e:
    f.write(f"Error: {e}\n")

f.close()
print("DONE")
