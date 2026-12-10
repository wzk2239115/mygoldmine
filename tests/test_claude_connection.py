import importlib.util
import json
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/stages/claude_connection.py"
spec = importlib.util.spec_from_file_location("claude_connection", SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_connection_settings_override_user_level_env():
    model, env = module.claude_connection(
        "360-proxy/deepseek/deepseek-v4.1-flash", {"OPENCODE_CONFIG": "/nonexistent"}
    )
    settings = module.connection_settings(env)
    assert model == "deepseek/deepseek-v4.1-flash"
    assert settings["env"]["ANTHROPIC_BASE_URL"] == "https://api.360.cn"
    assert settings["env"]["ANTHROPIC_MODEL"] == model
    assert "ANTHROPIC_AUTH_TOKEN" not in settings["env"]


def test_write_connection_settings_is_private(tmp_path, monkeypatch):
    monkeypatch.setattr(module.tempfile, "gettempdir", lambda: str(tmp_path))
    _, env = module.claude_connection(
        "opencode/custom", {"ANTHROPIC_BASE_URL": "https://configured.example", "ANTHROPIC_API_KEY": "k"}
    )
    path = module.write_connection_settings(env)
    assert path.parent == tmp_path
    assert path.stat().st_mode & 0o777 == 0o600
    assert json.loads(path.read_text())["env"]["ANTHROPIC_API_KEY"] == "k"
    assert json.loads(path.read_text())["env"]["ANTHROPIC_BASE_URL"] == "https://configured.example"
