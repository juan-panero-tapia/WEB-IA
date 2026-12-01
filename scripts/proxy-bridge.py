"""
proxy-bridge.py — Local HTTP CONNECT proxy bridge
Listens on 172.24.48.1:3128 (accessible from Podman containers via WSL gateway)
Forwards all CONNECT requests through Ford corporate proxy at internet.ford.com:83

Run with: python proxy-bridge.py
"""
import socket
import threading
import sys

LISTEN_HOST = "0.0.0.0"
LISTEN_PORT = 3128
UPSTREAM_PROXY_HOST = "internet.ford.com"
UPSTREAM_PROXY_PORT = 83


def forward(src, dst):
    try:
        while True:
            data = src.recv(4096)
            if not data:
                break
            dst.sendall(data)
    except Exception:
        pass
    finally:
        try:
            src.close()
        except Exception:
            pass
        try:
            dst.close()
        except Exception:
            pass


def handle_client(client_sock, addr):
    try:
        # Read the initial HTTP request (CONNECT or plain HTTP)
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = client_sock.recv(4096)
            if not chunk:
                client_sock.close()
                return
            buf += chunk

        first_line = buf.split(b"\r\n")[0].decode("utf-8", errors="replace")
        parts = first_line.split()
        if len(parts) < 2:
            client_sock.close()
            return

        method = parts[0]
        target = parts[1]  # e.g. "intervals.icu:443" for CONNECT

        # Connect to upstream proxy
        upstream = socket.create_connection((UPSTREAM_PROXY_HOST, UPSTREAM_PROXY_PORT), timeout=30)

        if method.upper() == "CONNECT":
            # Forward the CONNECT to upstream proxy as-is
            upstream.sendall(buf)
            # Read upstream response
            resp = b""
            while b"\r\n\r\n" not in resp:
                chunk = upstream.recv(4096)
                if not chunk:
                    break
                resp += chunk
            # Forward upstream response to client
            client_sock.sendall(resp)
            # Check if upstream accepted (200 Connection established)
            resp_line = resp.split(b"\r\n")[0].decode("utf-8", errors="replace")
            if "200" not in resp_line:
                client_sock.close()
                upstream.close()
                return
        else:
            # Plain HTTP — forward request to upstream proxy
            upstream.sendall(buf)
            # Read response from upstream and forward to client
            t1 = threading.Thread(target=forward, args=(upstream, client_sock), daemon=True)
            t1.start()
            forward(client_sock, upstream)
            return

        # Bidirectional tunnel
        t1 = threading.Thread(target=forward, args=(client_sock, upstream), daemon=True)
        t2 = threading.Thread(target=forward, args=(upstream, client_sock), daemon=True)
        t1.start()
        t2.start()
        t1.join()
        t2.join()

    except Exception as e:
        print(f"[proxy] Error handling {addr}: {e}", flush=True)
        try:
            client_sock.close()
        except Exception:
            pass


def main():
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind((LISTEN_HOST, LISTEN_PORT))
    server.listen(128)
    print(f"[proxy-bridge] Listening on {LISTEN_HOST}:{LISTEN_PORT}", flush=True)
    print(f"[proxy-bridge] Forwarding to {UPSTREAM_PROXY_HOST}:{UPSTREAM_PROXY_PORT}", flush=True)
    print(f"[proxy-bridge] Containers should use: http://172.24.48.1:{LISTEN_PORT}", flush=True)

    while True:
        try:
            client_sock, addr = server.accept()
            t = threading.Thread(target=handle_client, args=(client_sock, addr), daemon=True)
            t.start()
        except KeyboardInterrupt:
            print("\n[proxy-bridge] Shutting down.")
            break
        except Exception as e:
            print(f"[proxy-bridge] Accept error: {e}", flush=True)


if __name__ == "__main__":
    main()
