"""Shared test double (M8): the in-memory TaskRepository the use-case tests inject."""


class InMemoryTaskRepository:
    def __init__(self):
        self.saved = []
        self._by_id = {}

    def save(self, task):
        self.saved.append(task)
        self._by_id[task.id] = task

    def find_by_id(self, id):
        return self._by_id.get(id)
