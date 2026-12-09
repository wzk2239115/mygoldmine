"""Resolve an inherited file descriptor using the Darwin kernel, without reopening it."""
import fcntl
import sys

if sys.platform != 'darwin' or not hasattr(fcntl, 'F_GETPATH'):
    raise SystemExit('当前系统不支持此文件描述符查询')
value = fcntl.fcntl(3, fcntl.F_GETPATH, bytes(1024))
sys.stdout.buffer.write(value.split(b'\0', 1)[0])
