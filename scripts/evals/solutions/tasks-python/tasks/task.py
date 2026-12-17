class Task:
    """Reference solution for entity:Task and method:Task.complete."""

    def __init__(self, id, title, status):
        self.id = id
        self.title = title
        self.status = status
        self._events = []

    @staticmethod
    def create(id, title):
        if title.strip() == "":
            raise ValueError("TASK_TITLE_REQUIRED (invariant:Task/titulo-obrigatorio)")
        task = Task(id, title.strip(), "pending")
        task._events.append({"type": "TaskCreated", "task_id": id, "title": task.title})
        return task

    def complete(self):
        if self.status != "pending":
            raise ValueError("TASK_ALREADY_COMPLETED")
        self.status = "completed"
        self._events.append({"type": "TaskCompleted", "task_id": self.id})

    def pull_events(self):
        events, self._events = self._events, []
        return events
