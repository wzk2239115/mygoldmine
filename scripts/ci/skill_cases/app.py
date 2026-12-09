"""Fixed inventory fixture; no network server or external input execution."""
ROUTES = {
    ('GET', '/health'): lambda: {'status': 'ok'},
    ('GET', '/version'): lambda: {'version': '1.0'},
}
