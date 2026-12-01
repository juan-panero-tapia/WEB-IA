import json
d = json.load(open('/tmp/insp.json'))
nets = d[0]['NetworkSettings']['Networks']
for k,v in nets.items():
    print(f'{k}: {v.get("IPAddress", "N/A")}')
