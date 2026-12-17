def complete_task(repository, input):
    task = repository.find_by_id(input["task_id"])
    if task is None:
        raise ValueError("TASK_NOT_FOUND")
    task.complete()
    repository.save(task)
    return {
        "output": {"task_id": task.id, "status": task.status},
        "events": task.pull_events(),
    }
