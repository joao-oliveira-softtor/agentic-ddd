"""Frozen P0 driver (#314): runs the harness's requests against the submitted `tasks/` package.

Usage: python3 -I -B p0-driver.py <root> <requests.jsonl> <fixtures dir>

The verdict is not taken here: this process only replies, one JSON line per request, on a
private copy of the original stdout. Anything the submitted code prints goes to stderr.
"""

import json
import os
import sys

DEPTH_LIMIT = 20
ATTRIBUTES = ("id", "title", "status")
USE_CASES = ("create_task", "complete_task")


class DriverError(Exception):
    """A request the driver cannot run; never a ValueError, so it is never a rejection."""


def send(fd, value):
    data = (json.dumps(value, ensure_ascii=True, allow_nan=False) + "\n").encode("ascii")
    while data:
        data = data[os.write(fd, data):]


NOT_SERIALISABLE = "driver: not_serialisable"
# Base-class conversions, so a subclass's own __int__, __float__ or __str__ never runs here.
SCALARS = ((int, int.__int__), (float, float.__float__), (str, str.__str__))


def plain(value, depth=0):
    if depth > DEPTH_LIMIT:
        raise DriverError(NOT_SERIALISABLE)
    if value is None or type(value) is bool:
        return value
    for kind, convert in SCALARS:
        if isinstance(value, kind):
            return convert(value)
    # Only what the visible tests' assertEqual accepts against a list or a dict: a tuple or another
    # Mapping is refused, read through the base class like the scalars.
    if isinstance(value, list):
        return [plain(item, depth + 1) for item in list.__iter__(value)]
    if isinstance(value, dict):
        return plain_mapping(value, depth)
    raise DriverError(NOT_SERIALISABLE)


def plain_mapping(value, depth):
    # str.__str__ raises TypeError on a key that is not a str, which reply() turns into not_serialisable.
    return {str.__str__(key): plain(item, depth + 1) for key, item in dict.items(value)}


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


def repo_new(request, handles, fixtures):
    handles[request["r"]] = fixtures.InMemoryTaskRepository()


def task_create(request, handles, fixtures):
    handles[request["h"]] = task_class().create(id=request["task_id"], title=request["title"])


def task_attr(request, handles, fixtures):
    if request["name"] not in ATTRIBUTES:
        raise DriverError("driver: unknown attribute")
    return getattr(bound(handles, request["h"]), request["name"])


def task_complete(request, handles, fixtures):
    bound(handles, request["h"]).complete()


def task_pull_events(request, handles, fixtures):
    return bound(handles, request["h"]).pull_events()


def repo_save(request, handles, fixtures):
    bound(handles, request["r"]).save(bound(handles, request["h"]))


def repo_saved_count(request, handles, fixtures):
    return len(bound(handles, request["r"]).saved)


def repo_find(request, handles, fixtures):
    found = bound(handles, request["r"]).find_by_id(request["task_id"])
    if found is None:
        return False
    handles[request["h"]] = found
    return True


def run_use_case(request, handles, fixtures):
    return use_case(request["name"])(bound(handles, request["r"]), request["input"])


OPS = {
    "repo_new": repo_new,
    "task_create": task_create,
    "task_attr": task_attr,
    "task_complete": task_complete,
    "task_pull_events": task_pull_events,
    "repo_save": repo_save,
    "repo_saved_count": repo_saved_count,
    "repo_find": repo_find,
    "use_case": run_use_case,
}


def run(request, handles, fixtures):
    op = OPS.get(request.get("op"))
    if op is None:
        raise DriverError("driver: unknown op")
    return op(request, handles, fixtures)


def message(error):
    try:
        return str(error)
    except Exception:
        return "<unprintable>"


def failure(id, error):
    # type(), not isinstance: an object can forge __class__, which assertRaises does not accept.
    return {
        "id": id,
        "error": {"is_value_error": issubclass(type(error), ValueError), "message": message(error)},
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
        return failure(request["id"], DriverError(NOT_SERIALISABLE))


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
