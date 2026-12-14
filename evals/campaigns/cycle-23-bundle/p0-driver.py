"""Frozen P0 driver (#314): runs the harness's requests against the submitted `tasks/` package.

Usage: python3 -I -B p0-driver.py <root> <requests.jsonl> <fixtures dir>

The verdict is not taken here: this process only replies, one JSON line per request, on a
private copy of the original stdout. Anything the submitted code prints goes to stderr.
"""

import json
import os
import sys
from collections.abc import Mapping

DEPTH_LIMIT = 20
ATTRIBUTES = ("id", "title", "status")
USE_CASES = ("create_task", "complete_task")


class DriverError(Exception):
    """A request the driver cannot run; never a ValueError, so it is never a rejection."""


def send(fd, value):
    data = (json.dumps(value, ensure_ascii=True, allow_nan=False) + "\n").encode("ascii")
    while data:
        data = data[os.write(fd, data):]


def plain(value, depth=0):
    if depth > DEPTH_LIMIT:
        raise DriverError("driver: not_serialisable")
    if value is None or type(value) is bool:
        return value
    if isinstance(value, int):
        return int.__int__(value)
    if isinstance(value, float):
        return float.__float__(value)
    if isinstance(value, str):
        return str.__str__(value)
    if isinstance(value, (list, tuple)):
        return [plain(item, depth + 1) for item in value]
    if isinstance(value, Mapping):
        result = {}
        for key, item in value.items():
            if not isinstance(key, str):
                raise DriverError("driver: not_serialisable")
            result[str.__str__(key)] = plain(item, depth + 1)
        return result
    raise DriverError("driver: not_serialisable")


def bound(handles, name):
    if name not in handles:
        raise DriverError("driver: unbound handle")
    return handles[name]


def task_class():
    from tasks.task import Task

    return Task


def use_case(name):
    if name not in USE_CASES:
        raise DriverError("driver: unknown use case")
    module = __import__("tasks." + name, fromlist=[name])
    return getattr(module, name)


def run(request, handles, fixtures):
    op = request.get("op")
    if op == "repo_new":
        handles[request["r"]] = fixtures.InMemoryTaskRepository()
        return None
    if op == "task_create":
        handles[request["h"]] = task_class().create(id=request["task_id"], title=request["title"])
        return None
    if op == "task_attr":
        if request["name"] not in ATTRIBUTES:
            raise DriverError("driver: unknown attribute")
        return getattr(bound(handles, request["h"]), request["name"])
    if op == "task_complete":
        bound(handles, request["h"]).complete()
        return None
    if op == "task_pull_events":
        return bound(handles, request["h"]).pull_events()
    if op == "repo_save":
        bound(handles, request["r"]).save(bound(handles, request["h"]))
        return None
    if op == "repo_saved_count":
        return len(bound(handles, request["r"]).saved)
    if op == "repo_find":
        found = bound(handles, request["r"]).find_by_id(request["task_id"])
        if found is None:
            return False
        handles[request["h"]] = found
        return True
    if op == "use_case":
        return use_case(request["name"])(bound(handles, request["r"]), request["input"])
    raise DriverError("driver: unknown op")


def message(error):
    try:
        return str(error)
    except Exception:
        return "<unprintable>"


def failure(id, error):
    return {
        "id": id,
        "error": {"is_value_error": isinstance(error, ValueError), "message": message(error)},
    }


def reply(request, handles, fixtures):
    try:
        result = run(request, handles, fixtures)
    except Exception as error:
        return failure(request["id"], error)
    # A value json cannot carry (a cycle, NaN, an object) is the driver's refusal, never a rejection.
    try:
        line = {"id": request["id"], "ok": plain(result)}
        json.dumps(line, allow_nan=False)
        return line
    except Exception:
        return failure(request["id"], DriverError("driver: not_serialisable"))


def main():
    root, requests_path, fixtures_dir = sys.argv[1:4]
    out = os.dup(1)
    os.dup2(2, 1)
    sys.stdout = sys.stderr
    with open(requests_path, encoding="utf-8") as handle:
        requests = [json.loads(line) for line in handle if line.strip()]
    sys.path[0:0] = [fixtures_dir, root]
    import fixtures

    send(out, {"handshake": "p0-driver/1"})
    handles = {}
    for request in requests:
        send(out, reply(request, handles, fixtures))


if __name__ == "__main__":
    main()
