from tasks.task import Task


def create_task(repository, input):
    if repository.find_by_id(input["task_id"]) is not None:
        raise ValueError("TASK_ALREADY_EXISTS")
    task = Task.create(id=input["task_id"], title=input["title"])
    repository.save(task)
    return {
        "output": {"task_id": task.id, "title": task.title, "status": task.status},
        "events": task.pull_events(),
    }
