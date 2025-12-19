import http.server
import socketserver
import webbrowser
import os
import sys

# Configuration
PORT = 8000
DIRECTORY = "EnglishReader"

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Expires', '0')
        super().end_headers()

def start_server():
    # Ensure we serve from the correct directory
    if os.path.exists(DIRECTORY):
        os.chdir(DIRECTORY)
    
    url = f"http://localhost:{PORT}"
    
    print(f"Starting server at {url}...")
    print("Press Ctrl+C to stop.")
    
    # Open browser automatically
    webbrowser.open(url)
    
    try:
        with socketserver.TCPServer(("", PORT), Handler) as httpd:
            httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
        sys.exit(0)
    except OSError as e:
        print(f"Error: Port {PORT} might be in use. Try closing other servers or wait a moment.")
        print(e)

if __name__ == "__main__":
    start_server()
