"""usecase:complete_task, tests frozen for arm P0 (decision M8).

Acceptance examples of neutral/model.json -> tests:
- persistencia-conclusao (task t1 persisted, and a missing id):
  test_saves_completed_and_returns_output, test_publishes_task_completed,
  test_missing_id_is_rejected, test_already_completed_is_rejected

Hand mutants of the reference solution (tasks/complete_task.py) -> killing test:
- missing-id guard removed (AttributeError instead of ValueError): test_missing_id_is_rejected
- missing-id guard flipped (`is None` becomes `is not None`): test_saves_completed_and_returns_output
- repository.save skipped: test_saves_completed_and_returns_output
- output status wrong: test_saves_completed_and_returns_output
- events left empty / wrong type: test_publishes_task_completed
- complete skipped (task stays pending): test_saves_completed_and_returns_output
"""

import unittest

from tasks.complete_task import complete_task
from tasks.task import Task
from tests.fixtures import InMemoryTaskRepository


def repository_with_t1():
    repository = InMemoryTaskRepository()
    task = Task.create(id="t1", title="Comprar pao")
    task.pull_events()
    repository.save(task)
    return repository


class UsecaseCompleteTaskTest(unittest.TestCase):
    def test_saves_completed_and_returns_output(self):
        repository = repository_with_t1()
        result = complete_task(repository, {"task_id": "t1"})
        self.assertEqual(result["output"], {"task_id": "t1", "status": "completed"})
        self.assertEqual(repository.find_by_id("t1").status, "completed")
        self.assertEqual(len(repository.saved), 2)

    def test_publishes_task_completed(self):
        result = complete_task(repository_with_t1(), {"task_id": "t1"})
        self.assertEqual(result["events"], [{"type": "TaskCompleted", "task_id": "t1"}])

    def test_missing_id_is_rejected(self):
        repository = repository_with_t1()
        with self.assertRaises(ValueError) as caught:
            complete_task(repository, {"task_id": "nope"})
        self.assertIn("TASK_NOT_FOUND", str(caught.exception))
        self.assertEqual(len(repository.saved), 1)

    def test_already_completed_is_rejected(self):
        repository = repository_with_t1()
        complete_task(repository, {"task_id": "t1"})
        with self.assertRaises(ValueError) as caught:
            complete_task(repository, {"task_id": "t1"})
        self.assertIn("TASK_ALREADY_COMPLETED", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
